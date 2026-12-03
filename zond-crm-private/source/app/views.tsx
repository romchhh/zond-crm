"use client";
import { isAssigned } from "@/lib/assignment";
import { phoneHref, telegramHandle, telegramUrl } from "@/lib/clients";
import { useState, type ReactNode, type MouseEvent } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Layers3,
  Clock3,
  ListChecks,
  SlidersHorizontal,
  ChartNoAxesGantt,
  CalendarDays,
  Users,
  Target,
  BriefcaseBusiness,
} from "lucide-react";
import {
  type Data,
  type Row,
  colors,
  days,
  offset,
  today,
  monday,
  dateLabel,
  dateTimeLabel,
  leadMoment,
  money,
  initials,
  stages,
  statuses,
} from "@/lib/model";
export const find = (rows: Row[], id: string) => rows.find((x) => x.id === id);

/** Clickable Telegram @username → t.me/… */
export function TelegramContact({
  value,
  className = "tg-link",
}: {
  value?: string | null;
  className?: string;
}) {
  const handle = telegramHandle(value);
  if (!handle) return value ? <span>{value}</span> : null;
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <a
      className={className}
      href={telegramUrl(handle)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={stop}
      onMouseDown={stop}
    >
      @{handle}
    </a>
  );
}

/** Clickable phone → tel:… */
export function PhoneContact({
  value,
  className = "phone-link",
}: {
  value?: string | null;
  className?: string;
}) {
  if (!value) return null;
  const href = phoneHref(value);
  if (!href) return <span>{value}</span>;
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <a className={className} href={href} onClick={stop} onMouseDown={stop}>
      {value}
    </a>
  );
}
export function SymbolBox({
  index = 0,
  size = "",
}: {
  index?: number;
  size?: string;
}) {
  const marks = [
    <path key="0" d="m4 18 8-15 8 15h-5l-3-6-3 6z" />,
    <path key="1" d="M4 4h5l6 9V4h5v16h-5L9 11v9H4z" />,
    <g key="2">
      <circle
        cx="10"
        cy="12"
        r="7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <circle
        cx="15"
        cy="12"
        r="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
    </g>,
    <path key="3" d="m3 18 3-13 6 7 6-7 3 13h-5l-1-5-3 4-3-4-1 5z" />,
    <path
      key="4"
      d="m12 2 2.3 6.6L20 5l-3.7 5.7L23 13l-7 1 3 6-5.7-3.9L12 23l-2-7-6 4 3.5-6L1 12l7-2-4-5 6 3z"
    />,
    <path key="5" d="M4 6h4v12H4zm6-3h4v15h-4zm6 6h4v9h-4z" />,
  ];
  return (
    <span className={"symbol " + colors[index % 6] + " " + size}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        {marks[index % 6]}
      </svg>
    </span>
  );
}
export function Avatar({ name, color = 0 }: { name: string; color?: number }) {
  return (
    <span className={"avatar " + colors[color % 6]}>
      {initials(name) || "—"}
    </span>
  );
}
export function Chip({ value }: { value: string }) {
  const color: Record<string, string> = {
    "Новый лид": "blue",
    Переговоры: "violet",
    Предложение: "orange",
    Договор: "teal",
    "В работе": "blue",
    "На проверке": "violet",
    Готово: "green",
  };
  return (
    <span className={"chip " + (color[value] || "gray")}>
      <i />
      {value}
    </span>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function SectionTitle({
  title,
  children,
  icon,
}: {
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="sec-head">
      <h2>
        {icon}
        {title}
      </h2>
      {children}
    </div>
  );
}
export function ProjectLabel({
  db,
  p,
  compact = false,
}: {
  db: Data;
  p: Row;
  compact?: boolean;
}) {
  const client = find(db.clients, p.client)?.name || p.clientName || "Проект";
  return (
    <span className="entity">
      <SymbolBox index={p.color} />
      <span>
        <strong>{client}</strong>
        {!compact && <small>{p.name}</small>}
      </span>
    </span>
  );
}
export function Gantt({
  db,
  compact = false,
  openTask,
  openProject,
}: {
  db: Data;
  compact?: boolean;
  openTask: (r: Row) => void;
  openProject: (r: Row) => void;
}) {
  const now = today(),
    [start, setStart] = useState(offset(monday(now), -2)),
    [zoom, setZoom] = useState(14),
    [person, setPerson] = useState(""),
    [selected, setSelected] = useState(""),
    [hourMode, setHourMode] = useState(false);
  const n = compact ? 14 : zoom,
    range = Array.from({ length: n }, (_, i) => offset(start, i)),
    end = range[n - 1];
  const projects = db.projects.filter((p) => !selected || p.id === selected);
  const bar = (
    a: string,
    b: string,
    label: string,
    color: string,
    click: () => void,
  ) => {
    if (!a || !b || a > end || b < start) return null;
    const left = Math.max(0, days(start, a)),
      right = Math.min(n - 1, days(start, b));
    return (
      <button
        className={"bar " + color}
        style={{
          left: `calc(${(left / n) * 100}% + 2px)`,
          width: `calc(${((right - left + 1) / n) * 100}% - 4px)`,
        }}
        onClick={click}
        title={label + " · " + dateLabel(a) + " — " + dateLabel(b)}
      >
        {label}
      </button>
    );
  };
  const bg = () =>
    range.map((d) => (
      <span
        key={d}
        className={
          d === now
            ? "now"
            : new Date(d + "T12:00Z").getUTCDay() % 6 === 0
              ? "weekend"
              : ""
        }
      />
    ));
  return (
    <>
      {!compact && (
        <div className="gtools">
          <div className="segments">
            <button
              className={!hourMode ? "on" : ""}
              onClick={() => setHourMode(false)}
            >
              Сроки задач
            </button>
            <button
              className={hourMode ? "on" : ""}
              onClick={() => setHourMode(true)}
            >
              Часы по дням
            </button>
          </div>
          <select
            aria-label="Проект"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Все проекты</option>
            {db.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.clientName || find(db.clients, p.client)?.name} · {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Исполнитель"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          >
            <option value="">Все исполнители</option>
            {db.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Масштаб"
            value={zoom}
            onChange={(e) => setZoom(+e.target.value)}
          >
            <option value={7}>Неделя</option>
            <option value={14}>2 недели</option>
            <option value={28}>4 недели</option>
          </select>
        </div>
      )}
      <div className="charttools">
        <span className="calendar-period">
          <CalendarDays size={14} />
          {dateLabel(start)} — {dateLabel(end)}
        </span>
        <span className="navdates">
          <button
            aria-label="Предыдущий период"
            onClick={() => setStart(offset(start, -n))}
          >
            <ChevronLeft />
          </button>
          <button onClick={() => setStart(offset(monday(now), -2))}>
            Сегодня
          </button>
          <button
            aria-label="Следующий период"
            onClick={() => setStart(offset(start, n))}
          >
            <ChevronRight />
          </button>
        </span>
      </div>
      <div className={"gscroll " + (compact ? "mini" : "full")}>
        <div
          className="gantt"
          style={
            {
              "--days": n,
              minWidth: compact ? 540 : Math.max(730, n * 31 + 210),
            } as any
          }
        >
          <div className="grow ghead">
            <div className="gname">
              <span>{compact ? "Проект" : "Проект / задача"}</span>
            </div>
            <div className="gdays">
              {range.map((d) => (
                <div key={d} className={d === now ? "now" : ""}>
                  <small>{dateLabel(d, { weekday: "short" })}</small>
                  <b>{+d.slice(-2)}</b>
                </div>
              ))}
            </div>
          </div>
          {projects.map((p) => {
            const tasks = db.tasks.filter(
                (t) => t.project === p.id && (!person || isAssigned(t, person)),
              ),
              loggedTasks = db.tasks.filter(
                (t) =>
                  t.project === p.id &&
                  (!person ||
                    db.logs.some(
                      (l) => l.task === t.id && l.person === person,
                    )),
              );
            if (!compact && person && !(hourMode ? loggedTasks : tasks).length)
              return null;
            const a = tasks.map((t) => t.start).sort()[0],
              b = tasks
                .map((t) => t.end)
                .sort()
                .at(-1);
            return (
              <div key={p.id}>
                <div className="grow">
                  <button className="gname" onClick={() => openProject(p)}>
                    <ProjectLabel db={db} p={p} compact />
                  </button>
                  <div className="gtrack">
                    {bg()}
                    {hourMode && !compact ? (
                      <div className="hoursgrid">
                        {range.map((d) => {
                          const h = db.logs
                            .filter(
                              (l) =>
                                l.day === d &&
                                (l.projectId === p.id ||
                                  loggedTasks.some((t) => t.id === l.task)) &&
                                (!person || l.person === person),
                            )
                            .reduce((s, l) => s + l.hours, 0);
                          return <b key={d}>{h || "·"}</b>;
                        })}
                      </div>
                    ) : (
                      bar(a, b, p.name, colors[p.color], () => openProject(p))
                    )}
                  </div>
                </div>
                {!compact &&
                  (hourMode ? loggedTasks : tasks).map((t) => (
                    <div className="grow subrow" key={t.id}>
                      <button
                        className="gname"
                        title={t.name}
                        onClick={() => openTask(t)}
                      >
                        {t.name}
                      </button>
                      <div className="gtrack">
                        {bg()}
                        {hourMode ? (
                          <div className="hoursgrid">
                            {range.map((d) => {
                              const h = db.logs
                                .filter(
                                  (l) =>
                                    l.task === t.id &&
                                    l.day === d &&
                                    (!person || l.person === person),
                                )
                                .reduce((s, l) => s + l.hours, 0);
                              return <span key={d}>{h || "·"}</span>;
                            })}
                          </div>
                        ) : (
                          bar(t.start, t.end, t.name, colors[p.color], () =>
                            openTask(t),
                          )
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            );
          })}
          {!projects.length && (
            <Empty>Добавьте проект и задачу со сроками.</Empty>
          )}
        </div>
      </div>
    </>
  );
}
export function TeamLoad({
  db,
  period,
  openAll,
}: {
  db: Data;
  period: number;
  openAll: () => void;
}) {
  const now = today(),
    from = offset(now, 1 - period),
    staff = db.people.filter(
      (p) =>
        p.role === "Дизайнер" ||
        p.role === "Арт-директор" ||
        db.logs.some((l) => l.person === p.id),
    );
  const load = staff
    .map((p, i) => ({
      p,
      i,
      h: db.logs
        .filter((l) => l.person === p.id && l.day >= from && l.day <= now)
        .reduce((a, l) => a + l.hours, 0),
    }))
    .sort((a, b) => b.h - a.h);
  const total = load.reduce((s, l) => s + l.h, 0);
  return (
    <section className="panel workload">
      <SectionTitle title="Загрузка команды">
        <button
          className="square"
          onClick={openAll}
          aria-label="Открыть учёт времени"
        >
          <ArrowUpRight size={17} />
        </button>
      </SectionTitle>
      <div className="loadtop">
        <b>
          {new Intl.NumberFormat("ru-RU").format(total)} <em>ч</em>
        </b>
        <small>за {period} дней</small>
      </div>
      <div className="loadstack">
        {load.map(({ p, i, h }) => (
          <span
            key={p.id}
            className={colors[i % 6]}
            style={{ flex: h || 0 }}
            title={p.name + " · " + h + " ч"}
          />
        ))}
      </div>
      <div className="stafflist">
        {load.slice(0, 5).map(({ p, i, h }) => (
          <div className="staff" key={p.id}>
            <Avatar name={p.name} color={i} />
            <div>
              <strong>{p.name}</strong>
              <small>{p.role}</small>
            </div>
            <b>
              {new Intl.NumberFormat("ru-RU").format(h)} <em>ч</em>
            </b>
          </div>
        ))}
        {!load.length && <Empty>Здесь появятся часы исполнителей.</Empty>}
      </div>
    </section>
  );
}
export function Stats({ db, period }: { db: Data; period: number }) {
  const t = today();
  const activeP = db.projects.filter((p) =>
    db.tasks.some((a) => a.project === p.id && a.status !== statuses[3]),
  );
  const pipeline = db.deals.filter((d) => !stages.slice(4).includes(d.stage));
  const open = db.tasks.filter((a) => a.status !== statuses[3]);
  const hours = db.logs
    .filter((l) => l.day >= offset(t, 1 - period) && l.day <= t)
    .reduce((s, l) => s + l.hours, 0);
  const data = [
    {
      title: "Активные проекты",
      value: String(db.overview?.projects ?? activeP.length),
      hint: "С открытыми задачами",
      icon: FolderOpen,
      theme: "orange",
      points: (d: string) => activeP.filter((p) => p.created <= d).length,
    },
    {
      title: "Сумма воронки",
      value: money(
        db.overview?.pipeline ?? pipeline.reduce((s, d) => s + d.amount, 0),
      ),
      hint: (db.overview?.deals ?? pipeline.length) + " открытых сделок",
      icon: BriefcaseBusiness,
      theme: "violet",
      points: (d: string) =>
        pipeline
          .filter((p) => p.created <= d)
          .reduce((s, p) => s + p.amount, 0),
    },
    {
      title: "Задачи в работе",
      value: String(
        db.overview?.active ??
          open.filter((a) => a.status === "В работе").length,
      ),
      hint: (db.overview?.open ?? open.length) + " незавершённых всего",
      icon: ListChecks,
      theme: "blue",
      points: (d: string) =>
        open.filter((p) => p.status === "В работе" && p.created <= d).length,
    },
    {
      title: "Часы команды",
      value:
        (db.overview?.hours[period] ?? hours).toLocaleString("ru-RU") + " ч",
      hint: "Записано за " + period + " дней",
      icon: Clock3,
      theme: "teal",
      points: (d: string) =>
        db.logs.filter((p) => p.day === d).reduce((s, p) => s + p.hours, 0),
    },
  ];
  return (
    <div className="stats">
      {data.map(({ title, value, hint, icon: I, theme, points }) => {
        const vals = Array.from({ length: 14 }, (_, i) =>
            points(offset(t, i - 13)),
          ),
          max = Math.max(...vals, 1),
          min = Math.min(...vals),
          pts = vals.map((v, i) => [
            i * 6,
            31 - ((v - min) / (max - min || 1)) * 24,
          ]);
        const path = pts
          .map(([x, y], i) => (i ? "L" : "M") + x + " " + y)
          .join(" ");
        return (
          <div className={"metric " + theme} key={title}>
            <div className="metric-label">
              <span className="metric-icon">
                <I size={16} />
              </span>
              {title}
            </div>
            <strong>{value}</strong>
            <div className="metric-foot">{hint}</div>
            {!db.overview && (
              <svg className="spark" viewBox="0 0 80 38" aria-hidden="true">
                <path
                  d={path + " L78 38 L0 38 Z"}
                  fill="currentColor"
                  opacity=".09"
                />
                <path
                  d={path}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
export function DealTable({
  db,
  rows,
  onEdit,
  onClient,
}: {
  db: Data;
  rows: Row[];
  onEdit: (r: Row) => void;
  onClient?: (r: Row) => void;
}) {
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Сделка / клиент</th>
            <th>Дата и время</th>
            <th>Этап</th>
            <th>Сумма</th>
            <th>Источник</th>
            <th>Следующий контакт</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => {
            const c = find(db.clients, d.client),
              idx = Math.max(
                0,
                db.clients.findIndex((c) => c.id === d.client),
              ),
              when = leadMoment(d, db.incoming),
              tg = telegramHandle(c?.contact);
            return (
              <tr key={d.id}>
                <td>
                  <div className="entity">
                    <SymbolBox index={idx} />
                    <div>
                      <button className="textlink" onClick={() => onEdit(d)}>
                        {d.name}
                      </button>
                      {onClient ? (
                        <button
                          className="smalllink"
                          onClick={() => c && onClient(c)}
                        >
                          {c?.name || "—"}
                        </button>
                      ) : (
                        <small>{c?.name || "—"}</small>
                      )}
                      {tg && (
                        <TelegramContact value={c?.contact} className="tg-link" />
                      )}
                      {!tg && phoneHref(c?.phone || c?.contact) && (
                        <PhoneContact value={c?.phone || c?.contact} />
                      )}
                    </div>
                  </div>
                </td>
                <td>
                  <time dateTime={when}>{dateTimeLabel(when)}</time>
                </td>
                <td>
                  <Chip value={d.stage} />
                </td>
                <td className="num">{money(d.amount)}</td>
                <td>{d.source}</td>
                <td>{dateLabel(d.follow)}</td>
                <td>
                  <button
                    className="rowopen"
                    onClick={() => onEdit(d)}
                    aria-label={"Открыть " + d.name}
                  >
                    <ArrowUpRight size={16} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <Empty>Сделок пока нет.</Empty>}
    </div>
  );
}
