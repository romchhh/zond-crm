"use client";
import { useState } from "react";
import { pages, type Page, type Viewer } from "@/lib/access";
import {
  defaults,
  type Preferences,
  type CompanyPreferences,
  type PersonalPreferences,
} from "@/lib/preferences";
export type SavePreferences = (
  scope: keyof Preferences,
  values: CompanyPreferences | PersonalPreferences,
) => Promise<Preferences>;
const palette = [
  ["Оранжевый ZOND", "#fb713e"],
  ["Синий", "#4476ba"],
  ["Бирюзовый", "#208878"],
  ["Фиолетовый", "#845aba"],
  ["Графит", "#424956"],
];
function ColorPicker({
  value,
  set,
}: {
  value: string;
  set: (v: string) => void;
}) {
  return (
    <fieldset className="pref-colors">
      <legend>Акцентный цвет</legend>
      <div>
        {palette.map(([name, hex]) => (
          <button
            type="button"
            key={name}
            title={name}
            aria-label={name}
            aria-pressed={hex.toLowerCase() === value.toLowerCase()}
            style={{ background: hex }}
            onClick={() => set(hex)}
          >
            {hex.toLowerCase() === value.toLowerCase() ? "✓" : ""}
          </button>
        ))}
        <label>
          Свой цвет{" "}
          <input
            type="color"
            aria-label="Свой акцентный цвет"
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      </div>
      <small>{value.toUpperCase()}</small>
    </fieldset>
  );
}
export function PreferenceForm({
  scope,
  me,
  save,
}: {
  scope: keyof Preferences;
  me: Viewer;
  save: SavePreferences;
}) {
  const prefs = me.preferences ?? defaults,
    company = scope === "company";
  const [pers, setPers] = useState({ ...prefs.personal }),
    [org, setOrg] = useState({ ...prefs.company }),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  return (
    <form
      className="pref-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || me.preview) return;
        setBusy(true);
        setError("");
        setMessage("");
        try {
          const next = await save(scope, company ? org : pers);
          setPers(next.personal);
          setOrg(next.company);
          setMessage("Настройки сохранены.");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>
        {company
          ? "Эти настройки применяются ко всему рабочему пространству."
          : me.preview
            ? "Параметры рабочего профиля сотрудника. Изменить их можно при входе в его собственный аккаунт."
            : "Эти параметры сохраняются для вашего аккаунта и действуют на всех устройствах."}
      </p>
      <fieldset className="pref-fields" disabled={busy || me.preview}>
        {company ? (
          <>
            <label className="field">
              Название рабочего пространства
              <input
                required
                maxLength={100}
                value={org.name}
                onChange={(e) => setOrg({ ...org, name: e.target.value })}
              />
            </label>
            <ColorPicker
              value={org.accent}
              set={(accent) => setOrg({ ...org, accent })}
            />
            <label className="field">
              Цвет бокового меню
              <select
                value={org.sidebar}
                onChange={(e) =>
                  setOrg({
                    ...org,
                    sidebar: e.target.value as CompanyPreferences["sidebar"],
                  })
                }
              >
                <option value="graphite">Графитовый</option>
                <option value="navy">Тёмно-синий</option>
                <option value="forest">Тёмно-зелёный</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <label className="checkline">
              <input
                type="checkbox"
                checked={!pers.accent}
                onChange={(e) =>
                  setPers({
                    ...pers,
                    accent: e.target.checked ? "" : prefs.company.accent,
                  })
                }
              />
              Использовать цвет компании
            </label>
            {pers.accent && (
              <ColorPicker
                value={pers.accent}
                set={(accent) => setPers({ ...pers, accent })}
              />
            )}
            <label className="field">
              Плотность интерфейса
              <select
                value={pers.density}
                onChange={(e) =>
                  setPers({
                    ...pers,
                    density: e.target.value as PersonalPreferences["density"],
                  })
                }
              >
                <option value="comfortable">Обычная</option>
                <option value="compact">Компактная</option>
              </select>
            </label>
            <label className="field">
              Стартовая вкладка
              <select
                value={pers.home}
                onChange={(e) =>
                  setPers({ ...pers, home: e.target.value as Page | "" })
                }
              >
                <option value="">Первая доступная</option>
                {me.tabs.map((t) => (
                  <option key={t} value={t}>
                    {pages[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Начальный вид Ганта
              <select
                value={pers.gantt}
                onChange={(e) =>
                  setPers({
                    ...pers,
                    gantt: e.target.value as PersonalPreferences["gantt"],
                  })
                }
              >
                <option value="day">День</option>
                <option value="month">Месяц</option>
              </select>
            </label>
          </>
        )}
      </fieldset>
      {!me.preview && (
        <button className="primary" disabled={busy}>
          {busy ? "Сохранение…" : "Сохранить настройки"}
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
