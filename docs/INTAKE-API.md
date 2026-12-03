# ZOND CRM — Intake API (ліди з сайту, бота, АТС)

Документація для підключення зовнішніх джерел заявок до **https://crm.zond.agency**.

---

## Швидкий старт

1. У CRM (суперадмін) → аватар → **Інтеграції / API-ключі** випустити ключ для каналу **Сайт** (або Telegram / …).  
   Локально ключі вже згенеровані в `zond-crm-private/.env.intake` (файл не в git).
2. З **сервера** (не з браузера клієнта) надіслати `POST` на:

```text
https://crm.zond.agency/api/intake
```

3. Заголовок:

```http
Authorization: Bearer <ВАШ_КЛЮЧ>
Content-Type: application/json
```

4. Тіло — JSON (приклад заявки з сайту):

```json
{
  "source": "Сайт",
  "event_id": "form-2026-12-03-001",
  "thread_id": "phone:+380501112233",
  "client": "ТОВ Приклад",
  "contact": "+380501112233",
  "name": "Заявка з лендінгу",
  "body": "Цікавить брендинг. Бюджет — обговоримо.",
  "at": "2026-12-03T10:15:00Z"
}
```

5. Відповіді:
- **201** `{ "id": "<deal_id>" }` — створено нову угоду «Новый лид»
- **200** `{ "id": "<deal_id>" }` — повтор того самого `event_id` (ідемпотентність)
- **401** — немає / невірний ключ або канал вимкнено
- **429** — rate limit

Перевірка ключа без створення ліда:

```bash
curl -sS -X POST 'https://crm.zond.agency/api/intake?check=1' \
  -H "Authorization: Bearer $ZOND_KEY_SITE" \
  -H 'Content-Type: application/json' \
  -d '{"source":"Сайт"}'
# → {"ok":true,"source":"Сайт"}
```

---

## Канали (`source`)

| `source` (точно так) | Призначення | Рекомендований ключ |
| --- | --- | --- |
| `Сайт` | Форми на сайті / лендінгу | per-channel «Сайт» або legacy |
| `Telegram` | Бот / Business / група лідів | ключ Telegram |
| `Instagram` | Direct (через Meta webhook → relay) | ключ Instagram |
| `Почта` | Gmail (`docs/GMAIL-INTAKE.md`) або Postmark inbound | ключ Почта |
| `Телефон` | Ringostat webhook (`docs/RINGOSTAT-INTAKE.md`) або АТС | ключ Телефон |

Ключ **прив’язаний до каналу**: ключ «Сайт» не прийме `source: "Telegram"`.  
Legacy `ZOND_INGEST_KEY` (≥32 символів у `.env`) працює для **усіх** увімкнених каналів — зручно для тестів, на проді краще окремі ключі.

---

## Поля запиту

| Поле | Обов’язкове | Опис |
| --- | --- | --- |
| `source` | так | Один із каналів вище |
| `event_id` | так | Унікальний ID події (до 240 символів). Повтор = та сама угода |
| `client` | так | Назва компанії / ім’я клієнта |
| `name` | так | Назва звернення / угоди |
| `thread_id` | ні | ID діалогу. Однакові thread склеюють повідомлення в одну відкриту угоду |
| `contact` | ні | Телефон, @username, email |
| `body` | ні | Текст заявки / повідомлення (до 16 000 символів) |
| `at` | ні | ISO 8601 час події (UTC), напр. `2026-12-03T10:15:00Z` |

### Поведінка CRM

- Новий `thread_id` → новий клієнт у воронці.
- Повторні події з тим самим `thread_id`, поки угода не в «В работе» / «Закрыта» / «Архив» → додаються в ту ж угоду.
- Після закриття угоди нове звернення з тим самим клієнтом/thread створює **нову** угоду.
- Для кожної нової угоди автоматично з’являється проєкт.

---

## Безпека

- Викликайте API **лише з бекенду** (сайт, Worker, бот-сервер). Не кладіть ключ у фронтенд / Telegram WebApp клієнта.
- Origin-перевірка для `/api/intake` **не потрібна** (машинні клієнти).
- Є rate limit по IP і по каналу.
- Ротація: випустіть новий ключ у CRM → перемкніть адаптер → відкличте старий.

---

## Приклади

### cURL — сайт

```bash
# підставте ключ з .env.intake або з CRM → API-ключі
export KEY='zond_…'
export URL='https://crm.zond.agency/api/intake'

curl -sS -X POST "$URL" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "source": "Сайт",
    "event_id": "web-'$(date +%s)'",
    "thread_id": "email:client@example.com",
    "client": "Example Studio",
    "contact": "client@example.com / +380501112233",
    "name": "Заявка з форми «Контакти»",
    "body": "Потрібен сайт і айдентика"
  }'
```

### Node.js (сервер форми)

```js
export async function sendLeadToZond(lead) {
  const res = await fetch(process.env.CRM_INTAKE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.ZOND_KEY_SITE}`,
    },
    body: JSON.stringify({
      source: "Сайт",
      event_id: lead.id,
      thread_id: lead.email || lead.phone,
      client: lead.company || lead.name,
      contact: [lead.phone, lead.email].filter(Boolean).join(" / "),
      name: lead.subject || "Заявка с сайта",
      body: lead.message || "",
      at: new Date().toISOString(),
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json(); // { id }
}
```

### PHP

```php
function zond_send_lead(array $lead): array {
    $payload = json_encode([
        'source' => 'Сайт',
        'event_id' => $lead['id'],
        'thread_id' => $lead['email'] ?? $lead['phone'] ?? $lead['id'],
        'client' => $lead['company'] ?? $lead['name'],
        'contact' => trim(($lead['phone'] ?? '').' / '.($lead['email'] ?? ''), ' /'),
        'name' => $lead['subject'] ?? 'Заявка с сайта',
        'body' => $lead['message'] ?? '',
        'at' => gmdate('Y-m-d\TH:i:s\Z'),
    ], JSON_UNESCAPED_UNICODE);
    $ch = curl_init(getenv('CRM_INTAKE_URL'));
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Authorization: Bearer '.getenv('ZOND_KEY_SITE'),
        ],
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
    ]);
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($code < 200 || $code >= 300) throw new RuntimeException("ZOND intake $code: $raw");
    return json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
}
```

### Telegram-бот (мінімум)

На сервері бота після `message`:

```js
await fetch(process.env.CRM_INTAKE_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.ZOND_KEY_TELEGRAM}`,
  },
  body: JSON.stringify({
    source: "Telegram",
    event_id: String(update.update_id),
    thread_id: String(msg.chat.id),
    client: [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ") || "Telegram",
    contact: msg.from.username ? `@${msg.from.username}` : String(msg.from.id),
    name: "Запрос в Telegram",
    body: msg.text || "Вложение",
    at: new Date(msg.date * 1000).toISOString(),
  }),
});
```

Готовий Cloudflare Worker-адаптер для Telegram / Instagram / Email / Site / Phone:  
`zond-crm-private/integrations/relay.mjs` (див. також `integrations/README.md`).

---

## Локальні ключі в цьому репозиторії

| Файл | Зміст |
| --- | --- |
| `zond-crm-private/.env` | `ZOND_INGEST_KEY` (legacy, усі канали) |
| `zond-crm-private/.env.intake` | per-channel Bearer-токени (**не комітити**) |
| `docs/examples/` | готові скрипти для перевірки |

На хостингу після деплою:

1. Скопіювати `.env` з `ZOND_INGEST_KEY` **або** випустити ключі в UI.  
2. Якщо використовуєте UI-ключі — вставити їх у Worker / сайт як `CRM_KEY_SITE` тощо.  
3. Увімкнути канали в **Інтеграціях** (локально вже `enabled=1`).

---

## Діагностика

| Симптом | Що перевірити |
| --- | --- |
| 401 | Ключ, `source`, канал увімкнено, Bearer без зайвих пробілів |
| 400 | `event_id` / `client` / `name` / формат `at` |
| 429 | Занадто багато запитів — зменшити частоту |
| 201, але немає в UI | Увійдіть з правами inbox/deals; оновіть воронку |
| Лист/бот не доходить до CRM | Логи адаптера (`relay.mjs`) і відповідь `/api/intake` |
