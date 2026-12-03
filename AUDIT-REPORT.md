# ZOND CRM — аудит безпеки, багів і доопрацювання

**Дата:** 2 грудня 2026  
**Об’єкт:** ZOND CRM · `https://crm.zond.agency`  
**Стек:** PHP 8 API + React UI + SQLite  
**Статус:** знахідки виправлені · регресійні тести **OK** · UI перезібрано

---

## Підсумок для замовника

Проведено повний технічний аудит бекенду, авторизації, файлів проєктів, інтеграцій і конфігурації деплою. Базова архітектура вже була сильною (prepared statements, Origin-check, `__Host-` cookie, CSP, закритий `zond-crm-private`). Виявлено **реальні ризики**: витік файлів проєктів (IDOR), поламаний OTP при лімітах, небезпечний `local_dev` на проді, відсутність rate limit на intake, крихкий `ORIGIN` з слешем, неповне відкликання сесій.

Усе критичне й високе **виправлено в коді**, покрито автотестами, фронтенд перезібрано. Домен продакшену — **https://crm.zond.agency**; коди входу йдуть через Gmail SMTP (потрібен App Password у `.env`).

| Рівень | Знайдено | Виправлено |
| --- | ---: | ---: |
| Critical / High | 5 | 5 |
| Medium | 7 | 7 |
| Low / hardening | 5 | 5 |

---

## Що перевіряли

- Автентифікація OTP і сесії
- Права на workspace і матеріали проєктів
- Intake / ключі каналів
- SQL-ін’єкції, XSS, CSRF, path traversal
- Секрети, `.env`, `local_dev`, нормалізація домену
- UX логіну (повторна відправка коду)

**Уже було в порядку:** SQL через плейсхолдери, allowlist таблиць, CSP / `X-Frame-Options`, приватна директорія `Require all denied`, безпечні upload-шляхи, React без `dangerouslySetInnerHTML`.

---

## Знахідки та виправлення

### Безпека доступу

| # | Проблема | Було | Стало |
| --- | --- | --- | --- |
| 1 | **IDOR файлів проєктів** (High) | Будь-хто з вкладкою «Проєкти» міг скачати чужі файли за ID | Лише owner / суперадмін / автор / учасник `work_project_members` |
| 2 | **Upload у preview** (Medium) | Режим «як співробітник» міг змінювати файли проєкту | Preview — лише читання |
| 3 | **objectKey без валідації** (Low) | Ключ файлу з БД без формату | Лише `^[0-9a-f]{48}$` перед `readfile` |
| 4 | **URL проєкту через materials** (Medium) | POST `?project=` міг бити не туди | Відхиляється; GET бере `projectUrl` з клієнта |

### Автентифікація та сесії

| # | Проблема | Було | Стало |
| --- | --- | --- | --- |
| 5 | **Фейковий OTP challenge** (High) | При ліміті листів — challenge не з БД, логін «тихо» ламався | Відповідь **429** |
| 6 | **Cooldownoldown без пояснення** (Medium) | Повтор «надіслати» нічого не казав | Прапорець `cooldown` + повідомлення в UI |
| 7 | **`local_dev` на проді** (High) | OTP у `last-otp.txt` | Дозволено лише localhost; інакше 503 |
| 8 | **Сесії після зміни прав** (Medium) | Revoke лише при зміні email | Також tabs / superAdmin / fullTaskView / createProjects / role / ganttRoles; OTP чистяться і за email |
| 9 | **Протухлі сесії в БД** (Low) | Чистились лише на `/auth/request` | Періодичне прибирання в `sessionViewer` |

### Інтеграції та конфіг

| # | Проблема | Було | Стало |
| --- | --- | --- | --- |
| 10 | **Intake без rate limit** (Medium) | Валідний ключ → необмежений flood | Ліміти IP + канал; check теж під лімітом |
| 11 | **ORIGIN зі слешем** (High) | `https://crm.zond.agency/` → 403 на весь API | `normalizeOrigin()` прибирає `/` і дефолтні порти |
| 12 | **Секрети в дереві** (Medium) | Немає `.gitignore` | `.env`, `data/`, `settings.local.php` ігноруються |
| 13 | **SMTP-заглушка** (Medium) | `local-dev` як пароль | `smtpReady()` відхиляє порожній / `local-dev` |
| 14 | **Повідомлення про SMTP** (Low) | Лише згадка `.env` | Підказка і для `settings.local.php` |
| 15 | **Кривий SMTP_PORT** (Low) | Тихо ігнорувався | Явна помилка 503 |
| 16 | **Парсер `.env`** (Low) | Без `export`, `#` у значеннях | Підтримка `export`, коментарів після значення |

---

## Продакшен-конфіг

- Домен: **https://crm.zond.agency**
- Секрети: `zond-crm-private/.env` (шаблон — `.env.example`)
- Пріоритет: `settings.defaults.php` → `.env` → `settings.local.php`
- Для реальної пошти: вставити Gmail **App Password** у `ZOND_SMTP_PASSWORD`
- `ZOND_LOCAL_DEV=false` на сервері обов’язково

---

## Перевірка якості

`php zond-crm-private/tests/check.php` — усі сценарії **OK**, зокрема:

- сторонній співробітник не бачить / не качає чужі файли;
- учасник проєкту бачить матеріали;
- preview не може upload;
- URL-оновлення через project materials відхиляється;
- mail rate limit → 429;
- cooldown OTP позначений;
- нормалізація origin (слеш / порт 443);
- зміна прав відкликає сесію;
- `smtpReady` відсікає порожній і `local-dev` пароль.

Фронтенд: `npm run build` → оновлено `crm/assets/app.js` / `app.css`.

---

## Цінність для бізнесу

1. **Конфіденційність клієнтських файлів** — закрито внутрішній витік матеріалів.  
2. **Стабільний вхід** — немає «тихої» поломки OTP і зрозумілий cooldown.  
3. **Захист від помилкового деплою** — `local_dev` і кривий ORIGIN більше не валять прод.  
4. **Стійкість інтеграцій** — intake не забиває базу спамом.  
5. **Чистий деплой** — секрети в `.env`, не в git.

---

## Рекомендації далі (не блокери)

1. Відмовитись від глобального `ingest_key` на користь per-channel ключів.  
2. IP allowlist / підпис тіла для webhook.  
3. CSRF-токен поверх Origin + SameSite.  
4. Квоти диска / allowlist розширень для upload.  
5. Після витоку архіву — ротувати `auth.key` і intake-ключі.

---

## Змінені файли (ключові)

| Файл | Зміна |
| --- | --- |
| `zond-crm-private/materials.php` | IDOR, preview, URL, objectKey |
| `zond-crm-private/auth.php` | OTP 429/cooldown, SMTP, purge сесій |
| `zond-crm-private/workspace.php` | повний revoke прав + OTP за email |
| `zond-crm-private/channel-settings.php` | rate limit intake |
| `zond-crm-private/env.php` | `.env` loader + `normalizeOrigin` |
| `crm/api.php` | origin, SMTP, intake, cooldown у відповіді |
| `zond-crm-private/source/app/client.tsx` | UX cooldown |
| `crm/assets/app.js` | перезбірка UI |
| `zond-crm-private/.env` / `.env.example` | прод-домен і ключі |
| `zond-crm-private/tests/check.php` | регресія безпеки |
| `.gitignore` | секрети / data |
| `AUDIT-REPORT.md` | цей звіт |

---

*Аудит: статичний аналіз + автоматичні регресійні тести. Після викладки: вставити App Password → перевірити OTP на email → скачати файл учасником проєкту → 403 для стороннього → intake з ключем каналу.*
