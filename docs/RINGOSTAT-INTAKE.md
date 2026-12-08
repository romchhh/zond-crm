# Ringostat → ZOND CRM

На сайті **zond.agency** уже стоїть скрипт Ringostat (call tracking + pageviews). Це лише аналітика в браузері.

Щоб **дзвінки** ставали лідами в CRM, у кабінеті Ringostat потрібен **Webhook 2.0** на CRM.

## Що вже є

- Канал CRM: **Телефон** (`ZOND_KEY_PHONE` / API-ключ «Телефон»)
- Endpoint: `POST https://crm.zond.agency/api/ringostat`
- Авторизація: заголовок `Authorization: Bearer <ключ Телефон>`
- Мапить поля Ringostat → лід з джерелом «Телефон» (номер, статус, тривалість, запис)

Скрипт на сайті (`RINGOSTAT_SCRIPT_SRC` у zond-next) змінювати не треба — він і далі дає підміну номерів і pageview.

## Налаштування в Ringostat (Webhooks 2.0)

1. Ringostat → **Налаштування → Інтеграція → Webhooks 2.0** → додати подію
2. Назва: наприклад `інтеграція з срм`
3. Подія: **Після дзвінка** (After call)
4. Активна: увімкнено
5. HTTP метод: **POST**, формат: **json**, формат дати: **Стандартна дата (2023-01-20 15:00:00)**
6. Напрямок (URL). У Webhooks 2.0 протокол уже вибраний окремо (`https://`) — у поле вставляйте **лише** хост і шлях, без `https://`:

```text
crm.zond.agency/api/ringostat
```

Якщо вставити повний URL (`https://crm.zond.agency/...`), Ringostat склеїть два `https://` і покаже **Invalid destination URL**.

Не додавайте `?token=…` у це поле — авторизація лише через заголовок нижче.

7. Заголовки:

| Заголовок | Значення |
| --- | --- |
| `Content-Type` | `application/json` |
| `Authorization` | `Bearer <ключ каналу Телефон з CRM>` |

Ключ видається в CRM → Інтеграції → API-ключі → **Телефон** (рядок `zond_…`). Не комітьте його в git.

Важливо: у тілі для кожного поля оберіть **змінну Ringostat зі списку**, а не вписуйте підпис («ID дзвінка») як звичайний текст — інакше CRM отримає підписи замість даних і відхилить запит.

### Тіло запиту (мінімум, як у проді)

| Поле JSON | Змінна Ringostat |
| --- | --- |
| `call_id` | ID дзвінка |
| `caller` | Номер того хто дзвонить |
| `type` | Тип дзвінка (`in` / `out`) |
| `status` | Статус дзвінка |
| `date` | Дата дзвінка |
| `billsec` | Тривалість розмови |
| `record_link` | Запис розмови |

### Опційно (повніша картка ліда)

`destination`, `waiting`, `replace_type`, `source` / `medium` / `campaign` / `content` / `term` (UTM), `landing`, `last_page`, `referrer`, `employee_fio`, `department`, `scheme`, `call_card`, `full_num`.

8. Збережіть і натисніть **Execute and show sample** — у CRM з’явиться лід у **Входящие / Воронка**, джерело **Телефон**.

## Що потрапляє в картку ліда

- Клієнт / контакт = номер абонента (`tel:` клікабельний)
- Назва: «Входящий звонок» / «Пропущенный звонок» / Callback
- Тіло: статус, тривалість (`billsec`), посилання на запис, UTM (якщо передали)
- Повтор того самого `call_id` не створює дубль

Вихідні (`type=out`) ігноруються. Для вихідних потрібна окрема подія «Після вихідного дзвінка» — CRM їх навмисно не створює як ліди.

## Перевірка без дзвінка

```bash
curl -sS -X POST "https://crm.zond.agency/api/ringostat" \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $ZOND_KEY_PHONE" \
  -d '{
    "call_id": "test-ringostat-1",
    "caller": "380501112233",
    "type": "in",
    "status": "PROPER",
    "date": "2026-12-08 12:00:00",
    "billsec": "42",
    "record_link": "https://example.test/rec.wav"
  }'
```

Перевірка ключа без створення ліда: `POST /api/ringostat?check=1` з тим самим `Authorization`.

## Синхронізація ключа локально

Якщо в Ringostat уже стоїть Bearer-ключ, а локальна БД його ще не знає:

1. Запишіть ключ у `zond-crm-private/.env.intake` як `ZOND_KEY_PHONE=…`
2. `php zond-crm-private/scripts/setup-intake.php --ensure`

## Альтернатива: Cloudflare Worker

Якщо webhook має йти на Worker: шлях `/ringostat` у `integrations/relay.mjs` (секрети `RINGOSTAT_SECRET` або `PHONE_SECRET` + `CRM_KEY_PHONE`). Для продакшену достатньо прямого URL CRM вище.
