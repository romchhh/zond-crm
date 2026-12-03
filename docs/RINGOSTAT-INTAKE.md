# Ringostat → ZOND CRM

На сайті **zond.agency** уже стоїть скрипт Ringostat (call tracking + pageviews). Це лише аналітика в браузері.

Щоб **дзвінки** ставали лідами в CRM, у кабінеті Ringostat потрібен **Webhook** на CRM.

## Що вже є

- Канал CRM: **Телефон** (`ZOND_KEY_PHONE` / API-ключ «Телефон»)
- Endpoint: `POST https://crm.zond.agency/api/ringostat`
- Мапить поля Ringostat → лід з джерелом «Телефон» (номер, статус, UTM, лендинг, запис розмови)

Скрипт на сайті (`RINGOSTAT_SCRIPT_SRC` у zond-next) змінювати не треба — він і далі дає підміну номерів і pageview.

## Налаштування в Ringostat (≈5 хв)

1. Ringostat → **Integrations → Webhooks → Add event**
2. Подія: **Incoming call → After the call** (після дзвінка — повні дані)
3. Method: **POST**, format: **JSON**
4. Destination:

```text
https://crm.zond.agency/api/ringostat?token=ВАШ_ZOND_KEY_PHONE
```

Або Destination без query, а в **Headers**:

```http
Authorization: Bearer ВАШ_ZOND_KEY_PHONE
Content-Type: application/json
```

5. Параметри webhook (імена полів латиницею, значення — змінні Ringostat):

| Поле JSON | Змінна Ringostat (орієнтир) |
| --- | --- |
| `call_id` | Call ID |
| `caller` / `full_num` | Caller / Full number |
| `destination` | Destination / Callee |
| `status` | Status |
| `dialog` / `call_duration` | Dialog / Call duration |
| `waiting` | Waiting |
| `type` | Type (`in`) |
| `replace_type` | Insertion / replace type |
| `source`, `medium`, `campaign`, `content`, `term` | UTM |
| `landing` | Landing |
| `last_page` | Last page |
| `referrer` | Referrer |
| `recording_wav` / `record_link` | Recording |
| `employee_fio` | Employee |
| `department` | Department |
| `scheme` / `pool_name` | Scheme / pool |
| `date` | Date |
| `call_card` | Call card URL |

6. **Execute and show sample** — у CRM з’явиться лід у **Входящие / Воронка**, джерело **Телефон**.

## Що потрапляє в картку ліда

- Клієнт / контакт = номер абонента (`tel:` клікабельний)
- Назва: «Входящий звонок» / «Пропущенный звонок» / Callback
- Тіло: статус, тривалість, UTM, лендинг, остання сторінка, посилання на запис
- Повтор того самого `call_id` не створює дубль

Вихідні (`type=out`) ігноруються.

## Перевірка без дзвінка

```bash
curl -sS -X POST "https://crm.zond.agency/api/ringostat?token=$ZOND_KEY_PHONE" \
  -H 'Content-Type: application/json' \
  -d '{
    "call_id": "test-ringostat-1",
    "caller": "380501112233",
    "full_num": "+380501112233",
    "type": "in",
    "status": "PROPER",
    "dialog": 42,
    "waiting": 5,
    "source": "google",
    "medium": "cpc",
    "campaign": "brand",
    "landing": "https://zond.agency/",
    "last_page": "https://zond.agency/contacts",
    "date": "2026-12-03 16:00:00"
  }'
```

## Альтернатива: Cloudflare Worker

Якщо webhook має йти на Worker: шлях `/ringostat` у `integrations/relay.mjs` (секрети `RINGOSTAT_SECRET` або `PHONE_SECRET` + `CRM_KEY_PHONE`). Для продакшену достатньо прямого URL CRM вище.
