# Приём заявок ZOND

Полная спецификация API: **[docs/INTAKE-API.md](../../docs/INTAKE-API.md)**.

Приватная CRM принимает нормализованное событие методом `POST` на `/api/intake`.  
Авторизация: `Authorization: Bearer <ключ>`. Ключ выпускается в CRM → Интеграции → API-ключи (отдельно для Сайт / Telegram / Instagram / Почта / Телефон) или задаётся как legacy `ZOND_INGEST_KEY` в `.env`.

Повторная доставка одного `event_id` возвращает существующую сделку. Сообщения с одним `thread_id` прикрепляются к открытой сделке. После закрытия новое обращение создаёт следующую сделку того же клиента.

## Быстрая проверка

```bash
# ключи локально: zond-crm-private/.env.intake
chmod +x docs/examples/send-site-lead.sh
./docs/examples/send-site-lead.sh
```

## Публичный приёмник (`relay.mjs`)

`relay.mjs` — Cloudflare Worker с путями `/telegram`, `/instagram`, `/email`, `/site`, `/phone`, `/ringostat`.  
Секреты окружения:

| Secret | Назначение |
| --- | --- |
| `CRM_URL` | `https://crm.zond.agency` |
| `CRM_INGEST_KEY` или `CRM_KEY_SITE` / `CRM_KEY_TELEGRAM` / … | Bearer для `/api/intake` |
| `TELEGRAM_SECRET` | `secret_token` webhook бота |
| `META_APP_SECRET`, `META_VERIFY_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | Instagram |
| `EMAIL_SECRET` | Basic Auth Postmark inbound |
| `SITE_SECRET` / `PHONE_SECRET` | Bearer для `/site` и `/phone` |
| `RINGOSTAT_SECRET` | Опційно для `/ringostat` (інакше `PHONE_SECRET`) |

### Каналы

- **Telegram** — webhook на `/telegram`, `secret_token` = `TELEGRAM_SECRET`. Личный чат бота; для business — `TELEGRAM_BUSINESS_USER_ID`; группа лидов — `TELEGRAM_LEADS_GROUP`.
- **Instagram** — `/instagram` как Meta callback, подпись `X-Hub-Signature-256`, событие `messages`.
- **Почта** — для Gmail (`zond.agency@gmail.com`): [Google Apps Script](../../docs/GMAIL-INTAKE.md) → `/api/intake`. Альтернатива: Postmark inbound на `/email` (Basic `inbound:EMAIL_SECRET`).
- **Сайт** — JSON на `/site` с Bearer `SITE_SECRET` (или сразу на CRM `/api/intake` с ключом канала «Сайт»).
- **Телефон** — Ringostat Webhooks 2.0 (Після дзвінка) → CRM `POST /api/ringostat` з `Authorization: Bearer <ключ Телефон>` ([docs/RINGOSTAT-INTAKE.md](../../docs/RINGOSTAT-INTAKE.md)); або Worker `/ringostat` / `/phone` з `PHONE_SECRET`.

Каждый источник проверяйте тестовым обращением. Подключение аккаунтов и ответы из CRM настраиваются отдельно.
