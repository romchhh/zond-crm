"use client";
import { useEffect, useState } from "react";
import { PreferenceForm, type SavePreferences } from "./preference-form";
import {
  X,
  KeyRound,
  Plug,
  UserRound,
  Palette,
  Building2,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { access, pages, type Viewer } from "@/lib/access";
import {
  channelNames,
  channelPaths,
  channelHelp,
  type Channel,
  type SettingsData,
  type ChannelRow,
} from "@/lib/channel-settings";
const stamp = (s?: string | null) =>
  s
    ? new Date(s).toLocaleString("ru-RU", {
        timeZone: "Europe/Kyiv",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
async function api(): Promise<SettingsData>;
async function api(payload: object): Promise<{ token?: string }>;
async function api(payload?: object) {
  const res = await fetch("/api/settings", {
    cache: "no-store",
    ...(payload
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      : {}),
  });
  const body = (await res.json()) as SettingsData & {
    error?: string;
    token?: string;
  };
  if (!res.ok) throw Error(body.error || "Не удалось загрузить настройки.");
  return body;
}
export function SettingsPanel({
  me,
  close,
  team,
  onPreferences,
}: {
  onPreferences: SavePreferences;
  me: Viewer;
  close: () => void;
  team: () => void;
}) {
  const admin = access(me).admin && !me.preview;
  const [tab, setTab] = useState("Профиль"),
    [source, setSource] = useState<Channel>("Сайт");
  const [data, setData] = useState<SettingsData | null>(null),
    [err, setErr] = useState(""),
    [reload, setReload] = useState(0);
  useEffect(() => {
    if (!admin) return;
    let active = true;
    api()
      .then((v) => {
        if (active) {
          setData(v);
          setErr("");
        }
      })
      .catch((e) => {
        if (active) setErr(e.message);
      });
    return () => {
      active = false;
    };
  }, [admin, reload]);
  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="drawer settings-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Настройки CRM"
      >
        <div className="drawerhead">
          <h2>Настройки</h2>
          <button
            autoFocus
            aria-label="Закрыть настройки"
            className="square"
            onClick={close}
          >
            <X />
          </button>
        </div>
        <div className="settings-tabs">
          {[
            ["Профиль", UserRound],
            ["Оформление", Palette],
            ...(admin
              ? [
                  ["Компания", Building2],
                  ["Интеграции", Plug],
                  ["API-ключи", KeyRound],
                ]
              : []),
          ].map(([label, Icon]: any) => (
            <button
              key={label}
              aria-pressed={tab === label}
              onClick={() => setTab(label)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
        <div className="drawerbody">
          {tab === "Профиль" ? (
            <>
              <dl className="identity-card">
                <div>
                  <dt>Аккаунт входа</dt>
                  <dd>{me.signedIn?.email || me.email || "—"}</dd>
                </div>
                <div>
                  <dt>Рабочий профиль</dt>
                  <dd>
                    {me.name}
                    {me.preview && <small>{me.email}</small>}
                  </dd>
                </div>
                <div>
                  <dt>Роль</dt>
                  <dd>
                    {me.role}
                    {me.superAdmin && !me.owner ? " · Суперадмин" : ""}
                  </dd>
                </div>
              </dl>
              {me.preview && (
                <p className="note">
                  Вы вошли как {me.signedIn?.name}. Записанные в этом режиме
                  часы относятся к сотруднику {me.name}.
                </p>
              )}
              <div className="setting-box">
                <h3>Доступные разделы</h3>
                <p>{me.tabs.map((t) => pages[t]).join(" · ")}</p>
                {admin && (
                  <button className="outline" onClick={team}>
                    Управление командой и доступом
                  </button>
                )}
              </div>
              <div className="setting-box">
                <h3>Рабочий календарь</h3>
                <p>Киев · 08:00–20:00 · часовые блоки от 1 до 8 часов</p>
              </div>
            </>
          ) : tab === "Оформление" || tab === "Компания" ? (
            <PreferenceForm
              key={tab}
              scope={tab === "Компания" ? "company" : "personal"}
              me={me}
              save={onPreferences}
            />
          ) : (
            <>
              <section className="setting-box intake-docs">
                <h3>
                  <BookOpen size={16} aria-hidden /> Документация Intake API
                </h3>
                <p>
                  Как передавать лиды с сайта, Telegram-бота, Instagram, почты и
                  АТС: поля запроса, ключи каналов, примеры{" "}
                  <code>curl</code>, Node.js и PHP.
                </p>
                <p className="intake-docs-actions">
                  <a
                    className="lightbtn"
                    href="/docs/intake.html"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Открыть документацию <ExternalLink size={14} aria-hidden />
                  </a>
                  <a
                    className="textlink"
                    href="https://github.com/romchhh/zond-crm/blob/main/docs/INTAKE-API.md"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Исходник на GitHub
                  </a>
                </p>
              </section>
              <label className="field">
                Канал
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as Channel)}
                >
                  {channelNames.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {err && (
                <p className="error" role="alert">
                  {err}{" "}
                  <button
                    className="textlink"
                    onClick={() => setReload((n) => n + 1)}
                  >
                    Повторить
                  </button>
                </p>
              )}
              {data ? (
                <ChannelForm
                  key={source + tab}
                  data={data}
                  source={source}
                  tab={tab}
                  refresh={async () => setData(await api())}
                />
              ) : (
                !err && <p role="status">Загрузка настроек…</p>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
function ChannelForm({
  data,
  source,
  tab,
  refresh,
}: {
  data: SettingsData;
  source: Channel;
  tab: string;
  refresh: () => Promise<void>;
}) {
  const saved = data.channels.find((c) => c.source === source);
  const [form, setForm] = useState<ChannelRow>(
    () => saved || { source, account: "", relay: "", enabled: 1, rev: 0 },
  );
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [error, setError] = useState(""),
    [name, setName] = useState(""),
    [secret, setSecret] = useState(""),
    [confirm, setConfirm] = useState("");
  const keys = data.keys.filter((k) => k.source === source),
    activity = data.activity.find((a) => a.source === source);
  const active = keys.filter((k) => !k.revoked);
  const endpoint = window.location.origin + "/api/intake",
    route = channelPaths[source];
  async function submit(v: object, text: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const result = await api(v);
      if (result.token) {
        setSecret(result.token);
        setName("");
      }
      setConfirm("");
      setMsg(text);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const state = !(saved?.enabled ?? 1)
    ? "Приём выключен"
    : activity
      ? "Есть обращения"
      : active.length || data.legacy
        ? "Ожидает первого обращения"
        : "Ключ не настроен";
  return (
    <>
      <div className="setting-status">
        <strong>{state}</strong>
        <span>
          {activity?.total || 0} обращений · последнее{" "}
          {stamp(activity?.lastEvent)}
        </span>
      </div>
      {tab === "Интеграции" ? (
        <>
          <form
            className="setting-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(
                { ...form, rev: saved?.rev ?? 0, action: "channel" },
                "Настройки канала сохранены.",
              );
            }}
          >
            <label className="checkline">
              <input
                type="checkbox"
                checked={!!form.enabled}
                onChange={(e) =>
                  setForm({ ...form, enabled: Number(e.target.checked) })
                }
              />
              Разрешить приём заявок
            </label>
            <label className="field">
              Название подключения
              <input
                value={form.account}
                maxLength={160}
                placeholder={
                  source === "Telegram"
                    ? "Например, бот заявок ZOND"
                    : "Например, основной канал ZOND"
                }
                onChange={(e) => setForm({ ...form, account: e.target.value })}
              />
            </label>
            <label className="field">
              Базовый HTTPS-адрес вашего приёмника
              <input
                type="url"
                maxLength={2048}
                placeholder="https://…"
                value={form.relay}
                onChange={(e) => setForm({ ...form, relay: e.target.value })}
              />
            </label>
            <button className="primary" disabled={busy}>
              Сохранить канал
            </button>
          </form>
          <section className="setting-box">
            <h3>Подключение {source}</h3>
            <p>{channelHelp[source]}</p>
            {saved?.relay && (
              <p>
                Адрес для провайдера{" "}
                <code>{saved.relay.replace(/\/+$/, "") + "/" + route}</code>
              </p>
            )}
            <p>
              В настройках вашего серверного приёмника укажите{" "}
              <code>CRM_URL</code> и ключ{" "}
              <code>CRM_KEY_{route.toUpperCase()}</code> из вкладки «API-ключи».{" "}
              {data.privateSite
                ? "Для закрытой CRM приёмнику также нужен SITE_SERVICE_TOKEN."
                : ""}
            </p>
          </section>
        </>
      ) : (
        <>
          <form
            className="setting-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit({ action: "issue", source, name }, "Ключ создан.");
            }}
          >
            <label className="field">
              Название нового ключа
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например, сервер формы ZOND"
              />
            </label>
            <p>Право ключа — передавать входящие заявки канала «{source}».</p>
            <button className="primary" disabled={busy}>
              Выпустить ключ
            </button>
          </form>
          {secret && (
            <section className="setting-box">
              <h3>Скопируйте ключ сейчас</h3>
              <p>После закрытия отображается только название.</p>
              <input
                aria-label="Новый API-ключ"
                readOnly
                value={secret}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="lightbtn"
                onClick={() => {
                  void navigator.clipboard.writeText(secret).then(
                    () => setMsg("Ключ скопирован."),
                    () => setMsg("Выделите и скопируйте ключ из поля."),
                  );
                }}
              >
                Скопировать
              </button>{" "}
              <button className="lightbtn" onClick={() => setSecret("")}>
                Скрыть
              </button>
            </section>
          )}
          {keys.map((k) => (
            <section key={k.id} className="setting-box">
              <h3>{k.name}</h3>
              <p>
                {k.revoked ? "Отозван " + stamp(k.revoked) : "Действует"} ·
                выпущен {stamp(k.created)}
                <br />
                Последнее использование · {stamp(k.used)}
              </p>
              {!k.revoked &&
                (confirm === k.id ? (
                  <>
                    <button
                      className="outline"
                      disabled={busy}
                      onClick={() => {
                        setSecret("");
                        void submit(
                          { action: "revoke", source, id: k.id },
                          "Ключ отозван.",
                        );
                      }}
                    >
                      Подтвердить отзыв
                    </button>{" "}
                    <button className="lightbtn" onClick={() => setConfirm("")}>
                      Отмена
                    </button>
                  </>
                ) : (
                  <button
                    className="lightbtn"
                    disabled={busy}
                    onClick={() => setConfirm(k.id)}
                  >
                    Отозвать
                  </button>
                ))}
            </section>
          ))}
          <details className="setting-box">
            <summary>Параметры API и проверка ключа</summary>
            <p>
              POST <code>{endpoint}</code>
              <br />
              Заголовки <code>Authorization: Bearer &lt;ключ&gt;</code> и{" "}
              <code>Content-Type: application/json</code>.
            </p>
            <pre>
              {JSON.stringify(
                {
                  source,
                  event_id: "unique-event-id",
                  client: "Имя или компания",
                  name: "Запрос",
                  contact: "Контакт заявителя",
                },
                null,
                2,
              )}
            </pre>
            <p>
              Для проверки без создания лида отправьте POST на{" "}
              <code>{endpoint}?check=1</code> с теми же заголовками и телом{" "}
              <code>{JSON.stringify({ source })}</code>.{" "}
              {data.privateSite
                ? "Закрытый сайт также требует заголовок OAI-Sites-Authorization с Bearer-токеном служебного доступа."
                : ""}
            </p>
            <p>
              Для замены выпустите новый ключ, обновите его на сервере и
              отзовите старый. Общий ключ сервера:{" "}
              {data.legacy ? "задан" : "не задан"}.
            </p>
          </details>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
