/**
 * ZOND CRM — нові листи з Gmail → ліди (джерело «Почта»).
 *
 * Налаштування (один раз):
 * 1. https://script.google.com під zond.agency@gmail.com
 * 2. New project → вставте цей код → «ZOND Gmail → CRM»
 * 3. Project Settings → Script properties:
 *      CRM_INTAKE_URL  = https://crm.zond.agency/api/intake
 *      CRM_KEY_EMAIL   = <ключ каналу «Почта»>
 *      MAILBOX         = zond.agency@gmail.com   (необовʼязково)
 * 4. Run → syncInbox → дозвольте Gmail + зовнішні запити
 * 5. Triggers → syncInbox → Time-driven → Every minute
 *
 * У CRM потрапляють лише листи молодші за 10 хвилин (не реклама / social / forums).
 * Мітка ZOND-CRM = уже оброблено. Відкритий лист теж імпортується, якщо ще свіжий.
 */

var LABEL_NAME = "ZOND-CRM";
var MAX_AGE_MIN = 10;
var MAX_PER_RUN = 20;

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

  var label = ensureLabel_(LABEL_NAME);
  var query =
    "in:inbox newer_than:" +
    MAX_AGE_MIN +
    "m -label:" +
    LABEL_NAME +
    " -category:promotions -category:social -category:forums -category:updates";
  var threads = GmailApp.search(query, 0, MAX_PER_RUN);
  var cutoff = Date.now() - MAX_AGE_MIN * 60 * 1000;

  threads.forEach(function (thread) {
    var imported = false;
    thread.getMessages().forEach(function (msg) {
      if (msg.isInTrash()) return;
      if (msg.getDate().getTime() < cutoff) return;
      if (shouldSkip_(msg, mailbox)) return;
      postLead_(url, key, msg);
      imported = true;
    });
    if (imported) thread.addLabel(label);
  });
}

/** Перевірка без відправки в CRM. */
function dryRunLast() {
  var query =
    "in:inbox newer_than:" +
    MAX_AGE_MIN +
    "m -label:" +
    LABEL_NAME +
    " -category:promotions -category:social -category:forums -category:updates";
  var threads = GmailApp.search(query, 0, 1);
  if (!threads.length) {
    Logger.log("Немає свіжих листів за " + MAX_AGE_MIN + " хв (без реклами)");
    return;
  }
  var msg = threads[0].getMessages().pop();
  Logger.log(
    JSON.stringify(
      {
        from: msg.getFrom(),
        subject: msg.getSubject(),
        id: messageId_(msg),
        date: msg.getDate().toISOString(),
        ageSec: Math.round((Date.now() - msg.getDate().getTime()) / 1000),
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
  var raw = "";

  try {
    raw = String(msg.getRawContent() || "").slice(0, 8000);
  } catch (e) {
    raw = "";
  }

  if (mailbox && email === mailbox) return true;
  if (/no[-]?reply|mailer-daemon|postmaster@|bounce@/i.test(email)) return true;
  if (/код\s+входа|one[- ]?time|verification code|\botp\b/i.test(subject))
    return true;
  // Реклама / розсилки
  if (/^\[?(unsubscribe|advertisement|promo|newsletter|рассылк)/i.test(subject))
    return true;
  if (/List-Unsubscribe:/i.test(raw)) return true;
  if (/Precedence:\s*(bulk|list|junk)/i.test(raw)) return true;
  if (/X-Campaign|X-Mailer-LITE|List-Id:/i.test(raw)) return true;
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
