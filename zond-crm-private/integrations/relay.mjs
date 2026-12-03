// Verify provider events and normalize them for the CRM intake API.
const providers = { site: "Сайт", phone: "Телефон" };
const clip = (v, n) =>
  String(v ?? "")
    .trim()
    .slice(0, n);
const answer = (status, text) => new Response(text, { status });
async function verifiedHmac(raw, signature, secret) {
  if (!secret || !/^sha256=[0-9a-f]{64}$/.test(signature || "")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(signature.slice(7).match(/../g), (p) => parseInt(p, 16)),
    raw,
  );
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      path = url.pathname.slice(1);
    if (path === "instagram" && req.method === "GET") {
      const p = url.searchParams;
      return env.META_VERIFY_TOKEN &&
        p.get("hub.mode") === "subscribe" &&
        p.get("hub.verify_token") === env.META_VERIFY_TOKEN
        ? answer(200, p.get("hub.challenge"))
        : answer(403, "Forbidden");
    }
    if (req.method !== "POST") return answer(405, "POST required");
    if (
      !["telegram", "instagram", "email", "phone", "site", "ringostat"].includes(
        path,
      )
    )
      return answer(404, "Unknown channel");
    const routeKey =
      env[
        "CRM_KEY_" + (path === "ringostat" ? "PHONE" : path.toUpperCase())
      ] || env.CRM_INGEST_KEY;
    if (!env.CRM_URL || !routeKey)
      return answer(503, "CRM routing is not configured");
    if (
      path === "telegram" &&
      (!env.TELEGRAM_SECRET ||
        req.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
          env.TELEGRAM_SECRET)
    )
      return answer(403, "Forbidden");
    if (
      path === "email" &&
      (!env.EMAIL_SECRET ||
        req.headers.get("Authorization") !==
          "Basic " + btoa("inbound:" + env.EMAIL_SECRET))
    )
      return answer(403, "Forbidden");
    if (path === "ringostat") {
      const secret = env.RINGOSTAT_SECRET || env.PHONE_SECRET;
      const auth = req.headers.get("Authorization") || "";
      const token = url.searchParams.get("token") || url.searchParams.get("key");
      const ok =
        (secret && auth === "Bearer " + secret) ||
        (secret && token === secret) ||
        (token && token === routeKey);
      if (!secret && !token) return answer(503, "Ringostat secret missing");
      if (!ok) return answer(403, "Forbidden");
    } else if (
      providers[path] &&
      (!env[path.toUpperCase() + "_SECRET"] ||
        req.headers.get("Authorization") !==
          "Bearer " + env[path.toUpperCase() + "_SECRET"])
    )
      return answer(403, "Forbidden");
    const raw = await req.arrayBuffer();
    if (raw.byteLength > 4 * 1024 * 1024) return answer(413, "Too large");
    if (
      path === "instagram" &&
      !(await verifiedHmac(
        raw,
        req.headers.get("X-Hub-Signature-256"),
        env.META_APP_SECRET,
      ))
    )
      return answer(403, "Forbidden");
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return answer(400, "Expected JSON");
    }
    const events = [];
    if (path === "telegram") {
      const m = body.business_message || body.message;
      if (
        !m ||
        m.from?.is_bot ||
        m.sender_business_bot ||
        (!m.business_connection_id &&
          m.chat?.type !== "private" &&
          String(m.chat?.id) !== env.TELEGRAM_LEADS_GROUP)
      )
        return answer(200, "Ignored");
      if (
        m.business_connection_id &&
        (!env.TELEGRAM_BUSINESS_USER_ID ||
          String(m.from?.id) === env.TELEGRAM_BUSINESS_USER_ID)
      )
        return answer(200, "Ignored");
      const from = m.from || {},
        contact = from.username
          ? "@" + from.username
          : String(from.id || m.chat.id),
        privateChat = m.chat.type === "private";
      events.push({
        source: "Telegram",
        event_id: String(body.update_id),
        thread_id: [
          m.business_connection_id || "bot",
          m.chat.id,
          privateChat ? "" : from.id,
        ].join("/"),
        client:
          [from.first_name, from.last_name].filter(Boolean).join(" ") ||
          contact,
        contact,
        name: "Запрос в Telegram",
        body: m.text || m.caption || "Вложение в Telegram",
        at: new Date(m.date * 1000).toISOString(),
      });
    } else if (path === "instagram") {
      if (!env.INSTAGRAM_ACCOUNT_ID)
        return answer(503, "Account not configured");
      for (const entry of body.entry || []) {
        if (String(entry.id) !== env.INSTAGRAM_ACCOUNT_ID) continue;
        for (const m of entry.messaging || []) {
          if (
            !m.message?.mid ||
            m.message.is_echo ||
            String(m.sender?.id) === env.INSTAGRAM_ACCOUNT_ID ||
            String(m.recipient?.id) !== env.INSTAGRAM_ACCOUNT_ID
          )
            continue;
          events.push({
            source: "Instagram",
            event_id: m.message.mid,
            thread_id: m.sender.id,
            client: "Instagram · " + m.sender.id,
            contact: String(m.sender.id),
            name: "Обращение из Direct",
            body: m.message.text || "Вложение в Direct",
            at: m.timestamp ? new Date(m.timestamp).toISOString() : undefined,
          });
        }
      }
    } else if (path === "email") {
      if (!body.MessageID || !body.FromFull?.Email)
        return answer(400, "Expected inbound mail");
      events.push({
        source: "Почта",
        event_id: body.MessageID,
        thread_id: body.FromFull.Email.toLowerCase(),
        client: body.FromFull.Name || body.FromFull.Email,
        contact: body.FromFull.Email,
        name: body.Subject || "Входящее письмо",
        body: body.StrippedTextReply || body.TextBody || body.Subject,
      });
    } else if (path === "ringostat") {
      // Forward Ringostat JSON as-is; CRM /api/ringostat maps fields.
      const r = await fetch(new URL("/api/ringostat", env.CRM_URL), {
        method: "POST",
        redirect: "manual",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + routeKey,
        },
        body: JSON.stringify(body),
      });
      if (!r.ok) return answer(502, "CRM did not accept the event");
      return answer(200, "OK");
    } else {
      if (!body.event_id || !body.client)
        return answer(400, "event_id and client required");
      events.push({
        ...body,
        source: providers[path],
        name:
          body.name ||
          (path === "phone" ? "Входящий звонок" : "Заявка с сайта"),
      });
    }
    for (const e of events) {
      const r = await fetch(new URL("/api/intake", env.CRM_URL), {
        method: "POST",
        redirect: "manual",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + routeKey,
        },
        body: JSON.stringify({
          ...e,
          client: clip(e.client, 160),
          name: clip(e.name, 160),
          contact: clip(e.contact, 500),
          body: clip(e.body, 16000),
        }),
      });
      if (!r.ok) return answer(502, "CRM did not accept the event");
    }
    return answer(200, "OK");
  },
};
