# Вхідна пошта Gmail → ZOND CRM

Листи на **zond.agency@gmail.com** можна автоматично перетворювати на ліди з джерелом **«Почта»**.

Gmail не вміє слати webhook напряму в CRM. Найпростіший варіант для цього ящика — **Google Apps Script** (без Postmark і без зміни MX).

## Що вже є в CRM

- Канал **Почта** увімкнений.
- Endpoint: `POST https://crm.zond.agency/api/intake`
- Ключ: канал «Почта» у CRM → Інтеграції / API-ключі, або `ZOND_KEY_EMAIL` у `zond-crm-private/.env.intake`, або legacy `ZOND_INGEST_KEY` з `.env`.

## Підключення (≈5 хв)

1. Увійдіть у [script.google.com](https://script.google.com) як **zond.agency@gmail.com**.
2. **New project** → вставте код з [`docs/examples/gmail-to-crm.gs`](examples/gmail-to-crm.gs).
3. **Project Settings → Script properties**:

| Property | Значення |
| --- | --- |
| `CRM_INTAKE_URL` | `https://crm.zond.agency/api/intake` |
| `CRM_KEY_EMAIL` | Bearer-ключ каналу «Почта» |
| `MAILBOX` | `zond.agency@gmail.com` (опційно) |

4. Запустіть **`armFromNow`** один раз — фіксує «з цієї миті»; **старі листи в CRM не потраплять**.
5. Дозвольте доступ до Gmail + зовнішніх URL.
6. **Triggers** → time-driven → `syncInbox` кожну 1–5 хв.

## Як це працює

- Імпортуються **лише листи новіші** за час `armFromNow` (або першого `syncInbox`).
- Береться `in:inbox is:unread` без мітки `ZOND-CRM`; старі непрочитані лише позначаються, без ліда.
- У CRM іде: відправник → клієнт/контакт, тема → назва ліда, текст листа → тіло.
- Після успіху лист позначається прочитаним і отримує мітку **ZOND-CRM**.
- Повтор того самого листа не дублює угоду (`event_id` = Message-ID).
- Листи з того ж ящика, noreply і теми з кодом входу пропускаються.

## Перевірка

1. Надішліть тестовий лист на `zond.agency@gmail.com` з іншої пошти.
2. Зачекайте тригер (або Run → `syncInbox`).
3. У CRM → **Входящие лиды** / воронка з’явиться лід з джерелом **Почта**; email відправника клікабельний як контакт.

Швидка перевірка API без Gmail:

```bash
curl -sS -X POST 'https://crm.zond.agency/api/intake' \
  -H "Authorization: Bearer $ZOND_KEY_EMAIL" \
  -H 'Content-Type: application/json' \
  -d '{
    "source": "Почта",
    "event_id": "mail-test-1",
    "thread_id": "email:client@example.com",
    "client": "Test Client",
    "contact": "client@example.com",
    "name": "Тестове звернення на пошту",
    "body": "Привіт, цікавить співпраця"
  }'
```

## Альтернатива: Postmark

Якщо згодом буде окремий inbound-домен — можна використати Postmark → Cloudflare Worker `relay.mjs` шлях `/email` (див. `zond-crm-private/integrations/README.md`). Для поточного Gmail-ящика Apps Script достатньо.
