/**
 * ZOND CRM — лише НОВІ листи з Gmail → ліди (джерело «Почта»).
 *
 * Налаштування (один раз):
 * 1. Відкрийте https://script.google.com під акаунтом zond.agency@gmail.com
 * 2. New project → вставте цей код → збережіть як «ZOND Gmail → CRM»
 * 3. Project Settings → Script properties → Add:
 *      CRM_INTAKE_URL  = https://crm.zond.agency/api/intake
 *      CRM_KEY_EMAIL   = <ключ каналу «Почта» з CRM → Інтеграції або .env.intake>
 *      MAILBOX         = zond.agency@gmail.com   (необовʼязково)
 * 4. Run → armFromNow  ← важливо: фіксує «з цієї миті», старі листи НЕ імпортуються
 * 5. Дозвольте доступ до Gmail і зовнішніх запитів
 * 6. Triggers → Add trigger:
 *      Function: syncInbox
 *      Event source: Time-driven
 *      Every minute (або кожні 5 хв)
 *
 * Старі листи в Inbox ігноруються. У CRM потрапляють лише повідомлення новіші
 * за мітку часу після armFromNow (або після першого запуску syncInbox).
 */

var LABEL_NAME = "ZOND-CRM";
var MAX_PER_RUN = 20;
var PROP_SINCE = "SYNC_SINCE_MS";

function armFromNow() {
  var props = PropertiesService.getScriptProperties();
  var now = Date.now();
  props.setProperty(PROP_SINCE, String(now));
  Logger.log(
    "Синхронізація з " +
      new Date(now).toISOString() +
      ". Старі листи в CRM не підуть.",
  );
}

function syncInbox() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty("CRM_INTAKE_URL") || "").trim();
  var key = String(props.getProperty("CRM_KEY_EMAIL") || "").trim();
  var mailbox = String(
    props.getProperty("MAILBOX") || Session.getActiveUser().getEmail() || "",
  )
    .trim()
    .toLowerCase();

  if (!url || !key) {
    throw new Error(
      "Задайте Script properties: CRM_INTAKE_URL і CRM_KEY_EMAIL",
    );
  }

  var sinceMs = Number(props.getProperty(PROP_SINCE) || 0);
  if (!sinceMs) {
    // Перший запуск без armFromNow — ставимо «зараз» і нічого не імпортуємо.
    armFromNow();
    Logger.log("Перший запуск: watermark встановлено, чекаємо нові листи.");
    return;
  }

  var label = ensureLabel_(LABEL_NAME);
  var threads = GmailApp.search(
    "in:inbox is:unread -label:" + LABEL_NAME,
    0,
    MAX_PER_RUN,
  );

  threads.forEach(function (thread) {
    var messages = thread.getMessages();
    var touched = false;
    messages.forEach(function (msg) {
      if (msg.isInTrash() || !msg.isUnread()) return;
      var when = msg.getDate().getTime();
      if (when <= sinceMs) {
        // Старе непрочитане — не лід, лише прибираємо з черги.
        msg.markRead();
        touched = true;
        return;
      }
      if (shouldSkip_(msg, mailbox)) {
        msg.markRead();
        touched = true;
        return;
      }
      postLead_(url, key, msg);
      msg.markRead();
      touched = true;
    });
    if (touched) thread.addLabel(label);
  });
}

/** Ручний тест одного останнього непрочитаного (без відправки в CRM). */
function dryRunLast() {
  var threads = GmailApp.search("in:inbox is:unread", 0, 1);
  if (!threads.length) {
    Logger.log("Немає непрочитаних у Inbox");
    return;
  }
  var msg = threads[0].getMessages().pop();
  var sinceMs = Number(
    PropertiesService.getScriptProperties().getProperty(PROP_SINCE) || 0,
  );
  Logger.log(
    JSON.stringify(
      {
        from: msg.getFrom(),
        subject: msg.getSubject(),
        id: messageId_(msg),
        date: msg.getDate().toISOString(),
        wouldImport: sinceMs ? msg.getDate().getTime() > sinceMs : false,
        preview: String(msg.getPlainBody() || "").slice(0, 200),
      },
      null,
      2,
    ),
  );
}

function ensureLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function shouldSkip_(msg, mailbox) {
  var from = String(msg.getFrom() || "");
  var email = extractEmail_(from).toLowerCase();
  var subject = String(msg.getSubject() || "");

  if (mailbox && email === mailbox) return true;
  if (/no[-]?reply|mailer-daemon|postmaster@/i.test(email)) return true;
  if (/код\s+входа|one[- ]?time|verification code|otp/i.test(subject))
    return true;
  return false;
}

function postLead_(url, key, msg) {
  var from = String(msg.getFrom() || "");
  var email = extractEmail_(from);
  var name = extractName_(from) || email || "Email";
  var subject = String(msg.getSubject() || "Входящее письмо").slice(0, 160);
  var body = String(msg.getPlainBody() || msg.getBody() || subject)
    .replace(/\r/g, "")
    .slice(0, 16000);
  var eventId = messageId_(msg);
  var at = Utilities.formatDate(
    msg.getDate(),
    "GMT",
    "yyyy-MM-dd'T'HH:mm:ss'Z'",
  );

  var payload = {
    source: "Почта",
    event_id: eventId,
    thread_id: "email:" + email.toLowerCase(),
    client: name.slice(0, 160),
    contact: email.slice(0, 500),
    name: subject,
    body: body,
    at: at,
  };

  var res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + key },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    followRedirects: true,
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(
      "CRM intake " + code + ": " + res.getContentText().slice(0, 500),
    );
  }
  Logger.log("OK " + code + " " + eventId + " → " + res.getContentText());
}

function messageId_(msg) {
  var raw = "";
  try {
    raw = String(
      msg.getHeader("Message-ID") || msg.getHeader("Message-Id") || "",
    );
  } catch (e) {
    raw = "";
  }
  raw = raw.replace(/[<>\s]/g, "");
  if (raw) return raw.slice(0, 240);
  return (
    "gmail-" +
    String(msg.getId() || "") +
    "-" +
    String(msg.getDate().getTime())
  ).slice(0, 240);
}

function extractEmail_(from) {
  var m = String(from).match(/<([^>]+)>/);
  if (m) return m[1].trim();
  m = String(from).match(/[^\s<>]+@[^\s<>]+/);
  return m ? m[0].trim() : String(from).trim();
}

function extractName_(from) {
  var s = String(from).trim();
  if (s.indexOf("<") === -1) return "";
  return s
    .replace(/<[^>]+>/, "")
    .replace(/^["']|["']$/g, "")
    .trim();
}
