/**
 * Minimal Node handler: receive a website form POST and forward to ZOND Intake.
 *
 *   CRM_INTAKE_URL=https://crm.zond.agency/api/intake \
 *   ZOND_KEY_SITE=zond_… \
 *   node docs/examples/site-form-server.mjs
 *
 * Then: curl -X POST http://127.0.0.1:8787/lead -H 'content-type: application/json' \
 *   -d '{"name":"Іван","company":"Studio","phone":"+38050…","message":"Потрібен бренд"}'
 */
import http from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.PORT || 8787);
const URL = process.env.CRM_INTAKE_URL || "https://crm.zond.agency/api/intake";
const KEY = process.env.ZOND_KEY_SITE || process.env.ZOND_INGEST_KEY;

if (!KEY) {
  console.error("Set ZOND_KEY_SITE or ZOND_INGEST_KEY");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    });
    return res.end();
  }
  if (req.method !== "POST" || req.url !== "/lead") {
    res.writeHead(404);
    return res.end("Not found");
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    res.writeHead(400);
    return res.end("Expected JSON");
  }
  const eventId = body.event_id || randomUUID();
  const payload = {
    source: "Сайт",
    event_id: String(eventId).slice(0, 240),
    thread_id: body.email || body.phone || eventId,
    client: (body.company || body.name || "Заявка с сайта").toString().slice(0, 160),
    contact: [body.phone, body.email].filter(Boolean).join(" / ").slice(0, 500),
    name: (body.subject || "Заявка с сайта").toString().slice(0, 160),
    body: (body.message || "").toString().slice(0, 16000),
    at: new Date().toISOString(),
  };
  const r = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  res.writeHead(r.status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(text);
});

server.listen(PORT, () => {
  console.log(`Form bridge on http://127.0.0.1:${PORT}/lead → ${URL}`);
});
