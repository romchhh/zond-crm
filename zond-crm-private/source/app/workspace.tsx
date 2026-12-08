"use client";
import { Settings as SettingsIcon } from "lucide-react";
import { assigneeIds } from "@/lib/assignment";
import {
  defaults,
  accentInk,
  sidebarColors,
  type Preferences,
} from "@/lib/preferences";
import { SettingsPanel } from "./settings-panel";
import { TimeReport } from "./time-report";
import { SalesArchive } from "./sales-archive";
import { matchingProjects } from "./project-picker";
import { customers, production } from "@/lib/production";
import { clientContacts, phoneHref, telegramHandle } from "@/lib/clients";
import { pathFor, routeFromPath, syncRoute } from "@/lib/routes";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  LayoutDashboard,
  Users,
  Inbox,
  Columns3,
  FolderOpen,
  ListChecks,
  Clock3,
  ChartNoAxesGantt,
  Plug,
  UsersRound,
  ChevronRight,
  ChevronDown,
  Search,
  Plus,
  X,
  Check,
  Bell,
  Menu,
  ArrowUpRight,
  CalendarDays,
  LayoutGrid,
  Box,
  PanelLeft,
  ArrowRight,
  Table2,
  SlidersHorizontal,
  Mail,
  Phone,
  Globe,
  Send,
  Camera as Instagram,
  Workflow,
  Database,
  ChevronsUpDown,
  BriefcaseBusiness,
  Command,
  Settings2,
  Filter,
} from "lucide-react";
import {
  blank,
  type Data,
  type Kind,
  type Row,
  today,
  offset,
  dateLabel,
  dateTimeLabel,
  leadMoment,
  money,
  initials,
  stages,
  statuses,
  sources,
  qualifications,
  roles,
  colors,
} from "@/lib/model";
import { validators } from "@/lib/validate";
import { Editor, type Edit, type Save, singular } from "./editor";
import {
  Stats,
  Gantt,
  TeamLoad,
  DealTable,
  Avatar,
  Chip,
  ProjectLabel,
  Empty,
  SectionTitle,
  SymbolBox,
  TelegramContact,
  PhoneContact,
  find,
} from "./views";
import {
  pages,
  pageIds,
  access,
  assignedTabs,
  type Viewer,
  type Page,
} from "@/lib/access";
import { overlapping, isActual } from "@/lib/hours";
import { DayGantt } from "./day-gantt";
const icons = {
  overview: LayoutDashboard,
  inbox: Inbox,
  deals: Columns3,
  clients: Users,
  projects: FolderOpen,
  tasks: ChartNoAxesGantt,
  time: Clock3,
  team: UsersRound,
  channels: Plug,
};
const channels = [
  ["Сайт", Globe, "Заявки из формы zond.agency"],
  ["Telegram", Send, "Входящие сообщения и заявки"],
  ["Instagram", Instagram, "Обращения из Direct"],
  ["Почта", Mail, "Письма на адрес для заявок"],
  ["Телефон", Phone, "События входящих звонков"],
] as const;
export type SessionData = { me: Viewer; data: Data };
type WorkspaceProps = {
  initial: SessionData;
  onLogout: () => void;
  onExpired: () => void;
};
export default function Workspace(props: WorkspaceProps) {
  return <WorkspaceBody {...props} />;
}
function WorkspaceBody({
  initial,
  onLogout,
  onExpired,
}: WorkspaceProps) {
  const bootRoute = routeFromPath(window.location.pathname);
  const [records, setDb] = useState(initial.data),
    [me, setMe] = useState(initial.me),
    [requestedPage, setPage] = useState<Page>(() => {
      if (bootRoute && (initial.me.owner || initial.me.superAdmin || initial.me.tabs.includes(bootRoute.page)))
        return bootRoute.page;
      return (
        initial.me.tabs.find(
          (t) => t === initial.me.preferences?.personal.home,
        ) ||
        initial.me.tabs[0] ||
        "overview"
      );
    }),
    [offline, setOffline] = useState(""),
    [period, setPeriod] = useState(7);
  const [edit, setEdit] = useState<Edit | null>(null),
    [pop, setPop] = useState(""),
    [side, setSide] = useState(false),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [qual, setQual] = useState(""),
    [needle, setNeedle] = useState(""),
    [settings, setSettings] = useState(false),
    [dealView, setDealView] = useState("Канбан"),
    [toast, setToast] = useState(""),
    [channel, setChannel] = useState("");
  const generation = useRef(0),
    lock = useRef(false);
  const [archive, setArchive] = useState(() => !!bootRoute?.archive),
    [funnelExpanded, setFunnelExpanded] = useState(() => !!bootRoute && bootRoute.page === "deals");
  const [dropLane, setDropLane] = useState("");
  const [exporting, setExporting] = useState(false);
  const p = access(me),
    page = p.has(requestedPage) ? requestedPage : me.tabs[0] || "overview",
    db = { ...records, logs: records.logs.filter(isActual) },
    now = today(),
    changed = (t: string) => setToast(t);
  const editOpen =
    !!edit &&
    p.canOpen(edit.kind) &&
    (!edit.row || records[edit.kind].some((r) => r.id === edit.row?.id));
  useBodyScrollLock(!!(side || search || channel || settings || editOpen || pop));
  const prefs = me.preferences ?? defaults,
    accent = prefs.personal.accent || prefs.company.accent;
  const active = production(records),
    clientList = customers(db);
  const workDb = p.fullTaskView
    ? db
    : { ...db, people: db.people.filter((m) => m.id === me.id) };
  const go = (x: Page, opts: { archive?: boolean; replace?: boolean } = {}) => {
    const nextArchive = x === "deals" ? !!opts.archive : false;
    setPage(x);
    setArchive(nextArchive);
    if (x === "deals") setFunnelExpanded(true);
    setSide(false);
    setPop("");
    setFilter("");
    setQual("");
    setNeedle("");
    setChannel("");
    setSearch(false);
    setEdit(null);
    syncRoute(x, nextArchive, opts.replace);
  };
  useEffect(() => {
    const allowed =
      me.owner || me.superAdmin || me.tabs.includes(page) ? page : me.tabs[0] || "overview";
    const nextArchive = allowed === "deals" ? archive : false;
    syncRoute(allowed, nextArchive, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- sync URL once after first paint
  useEffect(() => {
    const onPop = () => {
      const route = routeFromPath(window.location.pathname);
      if (!route) return;
      if (!(me.owner || me.superAdmin || me.tabs.includes(route.page))) return;
      setPage(route.page);
      setArchive(route.archive);
      if (route.page === "deals") setFunnelExpanded(true);
      setEdit(null);
      setSearch(false);
      setPop("");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [me.owner, me.superAdmin, me.tabs]);
  const open = (e: Edit) => {
    if (!e.row && !p.canCreate(e.kind)) return;
    if (!p.canOpen(e.kind) || (e.kind === "clients" && !e.row)) return;
    setEdit(e);
    setPop("");
    setSearch(false);
    setSide(false);
  };
  const read = async (): Promise<{ data: Data; me: Viewer }> => {
    const r = await fetch("/api/workspace", { cache: "no-store" });
    if (!r.ok) {
      if (r.status === 401) onExpired();
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      throw Object.assign(
        Error(j.error || "Рабочая база временно недоступна."),
        { status: r.status },
      );
    }
    return (await r.json()) as { data: Data; me: Viewer };
  };
  useEffect(() => {
    let live = true;
    const reload = async () => {
      if (document.hidden || lock.current) return;
      const tick = generation.current;
      try {
        const v = await read();
        if (live && tick === generation.current && !lock.current) {
          setDb(v.data);
          setMe(v.me);
          setOffline("");
        }
      } catch (e) {
        if (live && e instanceof Error && "status" in e && e.status === 403) {
          setDb(blank());
          setMe({ id: "", name: "", role: "", owner: false, tabs: [] });
          setEdit(null);
          setPop("");
        }
        if (live)
          setOffline(
            e instanceof Error ? e.message : "Не удалось обновить базу.",
          );
      }
    };
    const id = setInterval(reload, 15000);
    document.addEventListener("visibilitychange", reload);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [onExpired]);
  useEffect(() => {
    const cb = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPop("");
        setSearch((s) => !s);
      }
      if (e.key === "Escape") {
        setSearch(false);
        setEdit(null);
        setPop("");
        setSide(false);
        setChannel("");
        setSettings(false);
      }
    };
    window.addEventListener("keydown", cb);
    return () => window.removeEventListener("keydown", cb);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const save: Save = async (k, id, rev, values, newClient, clientCard) => {
    const check = validators[k].safeParse(values);
    if (!check.success)
      throw Error("Проверьте обязательные поля, сроки и значения.");
    const vals = check.data;
    if (!(rev ? (k === "projects" ? p.canEditProject(records.projects.find(pr => pr.id === id)?.createdBy) : p.canWrite(k)) : p.canCreate(k))) throw Error("Недостаточно прав для изменения.");
    if (
      k === "logs" &&
      ((!rev && values.startHour == null) ||
        overlapping(records.logs, id, values))
    )
      throw Error(
        values.startHour == null
          ? "Укажите начало блока."
          : "Это время исполнителя уже занято.",
      );
    lock.current = true;
    generation.current++;
    try {
      const res = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: k, id, rev, values: vals, newClient, clientCard }),
      });
      if (!res.ok) {
        if (res.status === 401) onExpired();
        const out = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw Error(out.error || "Не удалось сохранить запись.");
      }
      const synced = await read();
      setDb(synced.data);
      setMe(synced.me);
    } finally {
      lock.current = false;
    }
    changed("Сохранено");
  };
  async function removeTask(task: Row) {
    if (lock.current) throw Error("Дождитесь сохранения.");
    lock.current = true; generation.current++;
    try {
      const response = await fetch("/api/workspace",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind:"tasks",action:"delete",id:task.id,rev:task.rev}),
      });
      if (!response.ok) throw Error(((await response.json()) as {error?:string}).error || "Не удалось удалить задачу.");
      const fresh=await read(); setDb(fresh.data); setMe(fresh.me); changed("Задача удалена");
    } finally {lock.current=false;}
  }
  async function removeDeal(deal: Row) {
    if (lock.current) throw Error("Дождитесь сохранения.");
    lock.current = true;
    generation.current++;
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "deals",
          action: "delete",
          id: deal.id,
          rev: deal.rev,
        }),
      });
      if (!response.ok)
        throw Error(
          ((await response.json()) as { error?: string }).error ||
            "Не удалось удалить заявку.",
        );
      const fresh = await read();
      setDb(fresh.data);
      setMe(fresh.me);
      changed("Заявка удалена");
    } finally {
      lock.current = false;
    }
  }
  async function removeProject(project: Row) {
    if (lock.current) throw Error("Дождитесь сохранения.");
    lock.current = true;
    generation.current++;
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "projects",
          action: "delete",
          id: project.id,
          rev: project.rev,
        }),
      });
      if (!response.ok)
        throw Error(
          ((await response.json()) as { error?: string }).error ||
            "Не удалось удалить проект.",
        );
      const fresh = await read();
      setDb(fresh.data);
      setMe(fresh.me);
      changed("Проект удалён");
    } finally {
      lock.current = false;
    }
  }
  async function removePerson(person: Row) {
    if (lock.current) throw Error("Дождитесь сохранения.");
    lock.current = true;
    generation.current++;
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "people",
          action: "delete",
          id: person.id,
          rev: person.rev,
        }),
      });
      if (!response.ok)
        throw Error(
          ((await response.json()) as { error?: string }).error ||
            "Не удалось удалить участника.",
        );
      const fresh = await read();
      setDb(fresh.data);
      setMe(fresh.me);
      changed("Участник удалён");
    } finally {
      lock.current = false;
    }
  }
  async function exportClients() {
    if (exporting || !p.has("clients")) return;
    setExporting(true);
    try {
      let clients: Row[];
      const live = await read();
      if (!access(live.me).has("clients"))
        throw Error("Нет доступа к разделу «Клиенты».");
      clients = customers(live.data);
      const { clientWorkbook } = await import("@/lib/export-clients");
      const url = URL.createObjectURL(await clientWorkbook(clients));
      const link = document.createElement("a");
      link.href = url;
      link.download = "ZOND-Клиенты-" + today() + ".xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) {
      changed(
        err instanceof Error ? err.message : "Не удалось выгрузить клиентов.",
      );
    } finally {
      setExporting(false);
    }
  }
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [projectOrder, setProjectOrder] = useState<{key:"company"|"name"|"count"|"hours";asc:boolean} | null>(null);
  const totals = new Map<string,{count:number;done:number}>();
  for (const t of db.projectWork || []) {
    const entry = totals.get(t.project) || {count:0,done:0};
    entry.count++; if(t.status === "Готово") entry.done++; totals.set(t.project,entry);
  }
  const byId = new Map(db.projects.map(pr => [pr.id,pr]));
  const displayProjects = (db.workChoices?.projects || db.projects)
    .map(choice => byId.get(choice.id)).filter((pr): pr is Row => Boolean(pr))
    .map((pr): Row => ({...pr,company:pr.card?.company ?? pr.clientName}));
  const matchesProjects = matchingProjects(displayProjects,needle);
  const visibleProjects = (needle.trim() || showAllProjects || projectOrder ? matchesProjects : matchesProjects.slice(0,10)).map(pr => ({
    ...pr, name:String(pr.name || ""), company:String(pr.company ?? ""), count:totals.get(pr.id)?.count || 0,
    done:totals.get(pr.id)?.done || 0, hours:Number(pr.loggedHours || 0),
  }));
  if (projectOrder) {
    const {key,asc}=projectOrder;
    visibleProjects.sort((a,b) => (asc ? 1 : -1) * (key === "count" || key === "hours" ? a[key]-b[key] : a[key].localeCompare(b[key],"ru",{numeric:true})));
  }
  const recent = db.deals
      .filter((d) => d.stage !== "Архив")
      .sort((a, b) =>
        leadMoment(b, db.incoming).localeCompare(leadMoment(a, db.incoming)),
      ),
    pending = recent.filter((d) => d.qualification === qualifications[0]),
    due = db.deals.filter(
      (d) => d.follow && d.follow <= now && !stages.slice(4).includes(d.stage),
    );
  const nav = (key: Page, badge?: number) => {
    if (!p.has(key)) return null;
    const I = icons[key];
    const activeNav = page === key && !(key === "deals" && archive);
    return (
      <a
        key={key}
        href={pathFor(key)}
        className={"navitem " + (activeNav ? "active" : "")}
        onClick={(e) => {
          e.preventDefault();
          go(key);
        }}
      >
        <I size={17} />
        <span>{key === "overview" ? "Обзор" : pages[key]}</span>
        {!!badge && <b>{badge}</b>}
      </a>
    );
  };
  const navHead = (s: string) => <div className="navhead">{s}</div>;
  const openKind = (kind: Kind, row: Row) => open({ kind, row });
  const projectOpen = (r: Row) => openKind("projects", r),
    taskOpen = (r: Row) => openKind("tasks", r),
    dealOpen = (r: Row) => openKind("deals", r),
    clientOpen = (r: Row) => openKind("clients", r);
  const toggle = (s: string) => setPop(pop === s ? "" : s);
  const match = (s: string) =>
    s.toLocaleLowerCase().includes(needle.trim().toLocaleLowerCase());
  const filteredDeals = recent.filter(
    (d) =>
      (!filter || d.source === filter) &&
      (!qual || d.qualification === qual) &&
      match(d.name + " " + (find(db.clients, d.client)?.name || "")),
  );
  const sourceCounts = [
    ...new Set([
      ...channels.map(([name]) => name),
      ...db.deals.map((d) => d.source),
    ]),
  ].map((source) => {
    const leads = db.deals.filter((d) => d.source === source);
    return {
      source,
      count: leads.length,
      qualified: leads.filter((d) => d.qualification === qualifications[1])
        .length,
      rejected: leads.filter((d) => d.qualification === qualifications[2])
        .length,
      pending: leads.filter((d) => d.qualification === qualifications[0])
        .length,
    };
  });
  const createList = (["deals", "projects", "tasks", "logs"] as Kind[]).filter(
    p.canCreate,
  );
  const searchKinds = (
    ["clients", "deals", "projects", "tasks"] as Kind[]
  ).filter(p.canOpen);
  const fieldSearch = (placeholder = "Поиск") => (
    <label className="insearch">
      <Search size={15} />
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        value={needle}
        onChange={(e) => setNeedle(e.target.value)}
      />
    </label>
  );
  const table = (
    head: string[],
    rows: React.ReactNode[],
    empty = "Записей пока нет.",
  ) => (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {head.map((v, i) => (
              <th key={i}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
      {!rows.length && <Empty>{empty}</Empty>}
    </div>
  );

  const group =
    page === "overview"
      ? "Рабочее пространство"
      : (["inbox", "deals", "clients"] as Page[]).includes(page)
        ? "CRM"
        : (["projects", "tasks", "time"] as Page[]).includes(page)
          ? ""
          : "Управление";
  if (!me.tabs.length && !me.owner)
    return (
      <main className="noaccess">
        <img src="/brand/zond.svg" width="115" alt="ZOND" />
        <h1>Нет доступных вкладок</h1>
        <p>Доступ к разделам назначает владелец в разделе «Команда».</p>
        <button className="primary" onClick={onLogout}>
          Выйти
        </button>
      </main>
    );
  return (
    <div
      className="app"
      data-density={prefs.personal.density}
      style={
        {
          "--orange": accent,
          "--accent-ink": accentInk(accent),
          "--menu-color": sidebarColors[prefs.company.sidebar],
        } as React.CSSProperties
      }
    >
      {side && (
        <button
          className="mobveil"
          aria-label="Закрыть меню"
          onClick={() => setSide(false)}
        />
      )}
      <aside className={"sidebar " + (side ? "shown" : "")}>
        <a
          className="brand"
          href={pathFor("overview")}
          onClick={(e) => {
            e.preventDefault();
            if (p.has("overview")) go("overview");
          }}
        >
          <img className="zond-wordmark" src="/brand/zond.svg" alt="ZOND" />
          <span className="brand-sub">WORKSPACE</span>
        </a>
        <div className="sidecontent">
          {nav("overview")}
          {(p.crm || p.has("clients")) && (
            <>
              {navHead("CRM")}
              {nav("inbox", pending.length)}
              {p.has("deals") && (
                <>
                  <div className="funnel-nav">
                    <a
                      href={pathFor("deals")}
                      className={
                        "navitem " +
                        (page === "deals" && !archive ? "active" : "")
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        if (page === "deals" && !archive)
                          setFunnelExpanded(!funnelExpanded);
                        else go("deals");
                      }}
                    >
                      <Columns3 size={17} />
                      <span>Воронка продаж</span>
                    </a>
                    <button
                      aria-label="Разделы воронки продаж"
                      aria-expanded={funnelExpanded}
                      className="funnel-toggle"
                      onClick={() => setFunnelExpanded(!funnelExpanded)}
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                  {funnelExpanded && (
                    <a
                      href={pathFor("deals", true)}
                      className={
                        "navitem archive-nav " +
                        (page === "deals" && archive ? "active" : "")
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        go("deals", { archive: true });
                      }}
                    >
                      <FolderOpen size={15} />
                      Архив
                    </a>
                  )}
                </>
              )}
              {nav("clients")}
            </>
          )}
          {p.work && (
            <>
              {nav("projects")}
              {nav("tasks")}
              {nav("time")}
            </>
          )}
          {(p.has("team") || p.has("channels")) && (
            <>
              {navHead("Управление")}
              {nav("team")}
              {nav("channels")}
            </>
          )}
        </div>
        <div className="sidefoot">
            <button className="modebtn" onClick={onLogout}>
            Выйти из CRM
          </button>
          <button
            className="profile settings-profile"
            aria-label="Открыть настройки"
            onClick={() => {
              setSettings(true);
              setSide(false);
            }}
          >
            <span className="myavatar">{initials(me.name)}</span>
            <div>
              <strong>{me.name}</strong>
              <small>{me.preview ? "Рабочий режим сотрудника" : me.role}</small>
            </div>
            <SettingsIcon size={16} />
          </button>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="crumb">
            <button
              className="mobilemenu"
              aria-label="Меню"
              onClick={() => setSide(true)}
            >
              <Menu size={20} />
            </button>
            <PanelLeft size={16} />
            <i />
            {group && <>{group}<ChevronRight size={13} /></>}
            <b>
              {page === "overview"
                ? "Обзор"
                : page === "deals" && archive
                  ? "Архив"
                  : pages[page]}
            </b>
          </div>
          <div className="topactions">
            <button
              className="searchbtn"
              onClick={() => {
                setQuery("");
                setSearch(true);
              }}
            >
              <Search size={15} />
              <span>Поиск</span>
              <kbd>⌘ K</kbd>
            </button>
            {p.crm && (
              <div className="relative">
                <button
                  className="bell"
                  aria-label="Напоминания"
                  onClick={() => toggle("bell")}
                >
                  <Bell size={18} />
                  {due.length > 0 && <i />}
                </button>
                {pop === "bell" && (
                  <div className="popup popwide">
                    <h3>Контакты на сегодня и ранее</h3>
                    {due.length ? (
                      due.map((d) => (
                        <button key={d.id} onClick={() => dealOpen(d)}>
                          <span>
                            {d.name}
                            <small>
                              {d.next || "Связаться с клиентом"} ·{" "}
                              {dateLabel(d.follow)}
                            </small>
                          </span>
                        </button>
                      ))
                    ) : (
                      <p>Запланированных контактов нет.</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>
        <div className="content">
          {offline && <div className="error">{offline}</div>}
          <div className="pagehead">
            <div>
              {group && <div className="eyeline"><i />{group}</div>}
              <h1>
                {page === "deals" && archive
                  ? "Архив воронки продаж"
                  : pages[page]}
              </h1>
              {page === "overview" && (
                <p className="date">
                  {dateLabel(now, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              )}
            </div>
            <div className="headactions">
              {page === "overview" && (
                <label className="period">
                  <CalendarDays size={15} />
                  <select
                    aria-label="Отчётный период"
                    value={period}
                    onChange={(e) => setPeriod(+e.target.value)}
                  >
                    <option value={7}>За 7 дней</option>
                    <option value={14}>За 14 дней</option>
                    <option value={30}>За 30 дней</option>
                  </select>
                  <ChevronDown size={13} />
                </label>
              )}
              {page !== "channels" &&
                page !== "tasks" && page !== "time" &&
                !(page === "deals" && archive) &&
                (page !== "clients" || p.crm) &&
                (page === "team" ? p.admin : page === "projects" ? p.canCreate("projects") || p.canCreate("tasks") : createList.length > 0) && (
                  <div className="relative">
                    <button
                      className="primary"
                      onClick={() => {
                        const defaultKind: Partial<Record<Page, Kind>> = {
                          clients: "deals",
                          inbox: "deals",
                          deals: "deals",
                          tasks: "tasks",
                          projects: "projects",
                          team: "people",
                        };
                        const k = defaultKind[page];
                        if (page === "projects")
                          open(p.canCreate("projects") ? { kind: "projects", from: "projects" } : {kind:"tasks"});
                        else if (k) open({ kind: k });
                        else toggle("create");
                      }}
                    >
                      <Plus size={17} />
                      {
                        (
                          {
                            inbox: "Новый лид",
                            deals: "Новый лид",
                            clients: "Новый лид",
                            projects: "Создать",
                            tasks: "Задача",
                            team: "Участник",
                            overview: "Создать",
                          } as any
                        )[page]
                      }
                    </button>
                    {pop === "create" && (
                      <div className="popup createpop">
                        {createList.map((k) => (
                          <button key={k} onClick={() => open({ kind: k })}>
                            <Plus size={14} />
                            {singular[k]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
            </div>
          </div>
          {page === "overview" && (
            <>
              <Stats db={db} period={period} />
              <div className="dashboard-grid">
                {p.has("tasks") && (
                  <section className="panel timeline">
                    <SectionTitle title="График проектов">
                      <button
                        className="lightbtn"
                        onClick={() => {
                          go("tasks");
                        }}
                      >
                        Открыть Гант
                        <ArrowUpRight size={14} />
                      </button>
                    </SectionTitle>
                    <Gantt
                      compact
                      db={active}
                      openTask={taskOpen}
                      openProject={projectOpen}
                    />
                    <div className="chartfoot">
                      <span>
                        <i />
                        Сегодня
                      </span>
                      <span>{active.projects.length} проектов</span>
                    </div>
                  </section>
                )}
                {p.canOpen("logs") && (
                  <TeamLoad
                    db={workDb}
                    period={period}
                    openAll={() => go(p.has("time") ? "time" : "tasks")}
                  />
                )}
              </div>
              {p.crm && (
                <section className="panel">
                  <SectionTitle title="Последние сделки">
                    <button
                      className="lightbtn"
                      onClick={() => go(p.has("deals") ? "deals" : "inbox")}
                    >
                      Все сделки
                      <ArrowRight size={14} />
                    </button>
                  </SectionTitle>
                  <DealTable
                    db={db}
                    rows={recent.slice(0, 5)}
                    onEdit={dealOpen}
                    onClient={p.has("clients") ? clientOpen : undefined}
                  />
                </section>
              )}
            </>
          )}
          {page === "deals" && archive && (
            <SalesArchive db={records} me={me} open={open} />
          )}
          {((page === "deals" && !archive) || page === "inbox") && (
            <>
              {page === "inbox" && (
                <div className="qualstats">
                  {qualifications.map((q, i) => (
                    <button
                      key={q}
                      onClick={() => setQual(qual === q ? "" : q)}
                      className={qual === q ? "sel" : ""}
                    >
                      <span className={"qdot q" + i} />
                      {q}
                      <b>
                        {recent.filter((d) => d.qualification === q).length}
                      </b>
                    </button>
                  ))}
                </div>
              )}
              <section className="panel">
                <div className="toolbar">
                  {fieldSearch("Сделка или клиент")}
                  <select
                    aria-label="Источник"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Все источники</option>
                    {sources.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Квалификация"
                    value={qual}
                    onChange={(e) => setQual(e.target.value)}
                  >
                    <option value="">Все лиды</option>
                    {qualifications.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  {page === "deals" && (
                    <div className="segments">
                      {["Канбан", "Таблица"].map((t) => (
                        <button
                          key={t}
                          className={dealView === t ? "on" : ""}
                          onClick={() => setDealView(t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {page === "inbox" ? (
                  table(
                    [
                      "Обращение",
                      "Дата и время",
                      "Источник",
                      "Квалификация",
                      "Ответственный",
                      "Следующий шаг",
                    ],
                    filteredDeals.map((d) => {
                      const client = find(db.clients, d.client);
                      return (
                      <tr key={d.id}>
                        <td>
                          <button
                            className="textlink"
                            onClick={() => dealOpen(d)}
                          >
                            {d.name}
                          </button>
                          <small>{client?.name}</small>
                          {telegramHandle(client?.contact) && (
                            <TelegramContact value={client?.contact} />
                          )}
                          {!telegramHandle(client?.contact) &&
                            phoneHref(client?.phone || client?.contact) && (
                              <PhoneContact
                                value={client?.phone || client?.contact}
                              />
                            )}
                        </td>
                        <td>
                          <time dateTime={leadMoment(d, db.incoming)}>
                            {dateTimeLabel(leadMoment(d, db.incoming))}
                          </time>
                        </td>
                        <td>{d.source}</td>
                        <td>
                          <span
                            className={
                              "qual q" + qualifications.indexOf(d.qualification)
                            }
                          >
                            {d.qualification}
                          </span>
                        </td>
                        <td>
                          {find(db.people, d.person)?.name || "Не назначен"}
                        </td>
                        <td>
                          {d.next || "—"}
                          <small>{dateLabel(d.follow)}</small>
                        </td>
                      </tr>
                    );
                    }),
                  )
                ) : dealView === "Таблица" ? (
                  <DealTable
                    db={db}
                    rows={filteredDeals}
                    onEdit={dealOpen}
                    onClient={p.has("clients") ? clientOpen : undefined}
                  />
                ) : (
                  <div className="board">
                    {stages
                      .filter((s) => s !== "Архив")
                      .map((s) => (
                        <div
                          className={
                            "lane " + (dropLane === s ? "lane-target" : "")
                          }
                          key={s}
                          onDragOver={(e) => {
                            if (
                              e.dataTransfer.types.includes(
                                "application/x-zond-deal",
                              )
                            ) {
                              e.preventDefault();
                              setDropLane(s);
                            }
                          }}
                          onDrop={async (e) => {
                            e.preventDefault();
                            setDropLane("");
                            const deal = db.deals.find(
                              (d) =>
                                d.id ===
                                e.dataTransfer.getData(
                                  "application/x-zond-deal",
                                ),
                            );
                            if (deal && deal.stage !== s)
                              try {
                                await save("deals", deal.id, deal.rev, {
                                  ...deal,
                                  stage: s,
                                });
                              } catch (err) {
                                changed(
                                  err instanceof Error
                                    ? err.message
                                    : "Не удалось перенести сделку.",
                                );
                              }
                          }}
                        >
                          <div className="lanehead">
                            <Chip value={s} />
                            <b>
                              {
                                filteredDeals.filter((d) => d.stage === s)
                                  .length
                              }
                            </b>
                          </div>
                          {filteredDeals
                            .filter((d) => d.stage === s)
                            .map((d) => {
                              const client = find(db.clients, d.client);
                              return (
                              <button
                                className="dealcard"
                                draggable={p.crm}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData(
                                    "application/x-zond-deal",
                                    d.id,
                                  );
                                  e.dataTransfer.effectAllowed = "move";
                                }}
                                onDragEnd={() => setDropLane("")}
                                key={d.id}
                                onClick={() => dealOpen(d)}
                              >
                                <small>{client?.name}</small>
                                <strong>{d.name}</strong>
                                {telegramHandle(client?.contact) && (
                                  <TelegramContact value={client?.contact} />
                                )}
                                {!telegramHandle(client?.contact) &&
                                  phoneHref(client?.phone || client?.contact) && (
                                    <PhoneContact
                                      value={client?.phone || client?.contact}
                                    />
                                  )}
                                <time
                                  className="lead-time"
                                  dateTime={leadMoment(d, db.incoming)}
                                >
                                  {dateTimeLabel(leadMoment(d, db.incoming))}
                                </time>
                                <b>{money(d.amount)}</b>
                                <span>
                                  {d.source} <ChevronRight size={12} />
                                </span>
                              </button>
                            );
                            })}
                          {s === stages[0] && (
                            <button
                              className="addlane"
                              onClick={() =>
                                open({ kind: "deals", defaults: { stage: s } })
                              }
                            >
                              <Plus size={14} />
                              Лид
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </>
          )}
          {page === "inbox" && (
            <section className="panel source-summary">
              <SectionTitle title="Качество лидов по источникам" />
              {table(
                [
                  "Источник",
                  "Всего",
                  "Квалифицированы",
                  "Неквалифицированы",
                  "Не разобраны",
                  "Доля целевых",
                ],
                sourceCounts.map((c) => (
                  <tr key={c.source}>
                    <td>
                      <button
                        className="textlink"
                        onClick={() => setFilter(c.source)}
                      >
                        {c.source}
                      </button>
                    </td>
                    <td>{c.count}</td>
                    <td>{c.qualified}</td>
                    <td>{c.rejected}</td>
                    <td>{c.pending}</td>
                    <td>
                      {c.count
                        ? Math.round((100 * c.qualified) / c.count) + "%"
                        : "—"}
                    </td>
                  </tr>
                )),
              )}
            </section>
          )}
          {page === "clients" && (
            <section className="panel">
              <div className="toolbar">
                {fieldSearch("Найти клиента")}
                <button
                  className="outline"
                  onClick={exportClients}
                  disabled={exporting || !clientList.length}
                >
                  <Download size={16} />
                  {exporting
                    ? "Готовим таблицу…"
                    : "Скачать всех клиентов (.xlsx)"}
                </button>
              </div>
              {table(
                [
                  "Клиент",
                  "Контактное лицо",
                  "Telegram",
                  "Телефон",
                  "Email",
                  ...(p.crm ? ["Сделки", "Сумма сделок"] : []),
                  ...(p.has("projects") ? ["Проекты"] : []),
                ],
                clientList
                  .map((c): Row => ({ ...c, ...clientContacts(c) }))
                  .filter((c) =>
                    match(
                      [
                        c.name,
                        c.contactPerson,
                        c.phone,
                        c.email,
                        c.contact,
                      ].join(" "),
                    ),
                  )
                  .map((c, i) => (
                    <tr key={c.id}>
                      <td>
                        <button
                          className="entity textlink"
                          onClick={() => clientOpen(c)}
                        >
                          <SymbolBox index={i} />
                          {c.name}
                        </button>
                      </td>
                      <td>{c.contactPerson || "—"}</td>
                      <td>
                        {telegramHandle(c.contact) ? (
                          <TelegramContact value={c.contact} />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {c.phone ? <PhoneContact value={c.phone} /> : "—"}
                      </td>
                      <td>{c.email || "—"}</td>
                      {p.crm && (
                        <>
                          <td>
                            {db.deals.filter((d) => d.client === c.id).length}
                          </td>
                          <td>
                            {money(
                              db.deals
                                .filter((d) => d.client === c.id)
                                .reduce((a, d) => a + d.amount, 0),
                            )}
                          </td>
                        </>
                      )}
                      {p.has("projects") && (
                        <td>
                          {
                            db.projects.filter((pr) => pr.client === c.id)
                              .length
                          }
                        </td>
                      )}
                    </tr>
                  )),
              )}
            </section>
          )}
          {page === "projects" && (
            <section className="panel">
              <div className="toolbar">
                {fieldSearch("Найти проект или компанию")}
                {!needle && <span>{showAllProjects || projectOrder ? "Все проекты" : "Последние 10 проектов"}</span>}
                {!needle && displayProjects.length > 10 && <button className="lightbtn" onClick={() => {setShowAllProjects(!(showAllProjects || projectOrder));setProjectOrder(null);}}>{showAllProjects || projectOrder ? "Последние 10" : "Показать все"}</button>}
              </div>
              <div className="tablewrap"><table><thead><tr>
                {([["company","Клиент"],["name","Проект"],["count","Задачи"],["hours","Учтено часов"]] as const).map(([key,title]) =>
                  <th key={key} aria-sort={projectOrder?.key===key ? (projectOrder.asc ? "ascending":"descending") : "none"}>
                    <button className="plain" onClick={() => setProjectOrder({key,asc:projectOrder?.key===key ? !projectOrder.asc : key!=="hours" && key!=="count"})}>{title} {projectOrder?.key===key ? (projectOrder.asc ? "↑":"↓") : "↕"}</button>
                  </th>)}
              </tr></thead><tbody>{visibleProjects.map(pr => <tr key={pr.id}>
                <td>{pr.company || "—"}</td>
                <td><button className="textlink" onClick={() => projectOpen(pr)}>{pr.name}</button></td>
                <td>{pr.count}<small>Выполнено {pr.done}</small></td>
                <td>{pr.hours} ч</td>
              </tr>)}</tbody></table>{!visibleProjects.length && <Empty>Проекты не найдены.</Empty>}</div>
            </section>
          )}
          {page === "tasks" && (
            <section className="panel">
              <DayGantt
                db={p.fullTaskView ? active : {...active, projects: active.projects.filter(pr => pr.canLogTime !== false)}}
                me={me}
                open={open}
                hideProject={async (pr) => {
                  await save("projects", pr.id, pr.rev, {
                    ...pr,
                    assignees: assigneeIds(pr),
                    ganttHidden: 1,
                  });
                }}
              />
            </section>
          )}
          {page === "time" && <TimeReport key={me.id} db={db} today={now} />}
          {page === "team" && (
            <section className="panel">
              <div className="toolbar">{fieldSearch("Найти участника")}</div>
              {table(
                ["Участник", "Роль", "Доступ"],
                db.people
                  .filter((m) => match(m.name))
                  .map((m, i) => (
                    <tr key={m.id}>
                      <td>
                        <button
                          className="entity plain"
                          onClick={() => openKind("people", m)}
                        >
                          <Avatar name={m.name} color={i} />
                          <span>
                            <strong>{m.name}</strong>
                            <small>{m.email}</small>
                          </span>
                        </button>
                      </td>
                      <td>
                        {m.superAdmin ? m.role + " · Суперадмин" : m.role}
                      </td>
                      <td>
                        <span className="tabnames">
                          {(m.superAdmin
                            ? pageIds
                            : assignedTabs(m.role, m.tabs)
                          )
                            .map((id) =>
                              id === "tasks"
                                ? m.superAdmin || m.fullTaskView
                                  ? "Весь Task Manager"
                                  : "Только свой Task Manager"
                                : pages[id],
                            )
                            .join(" · ") || "Нет доступа"}
                        </span>
                      </td>
                    </tr>
                  )),
              )}
            </section>
          )}
          {page === "channels" && (
            <div className="channelgrid">
              {channels.map(([s, I, desc]) => {
                const received =
                  db.channelCounts?.[s] ??
                  db.incoming.filter((e) => e.source === s).length;
                return (
                  <section className="panel channelbox" key={s}>
                    <div className="channelhead">
                      <span className="channelicon">
                        <I size={21} />
                      </span>
                      <span className="chip gray">
                        {received ? "Есть обращения" : "Ожидает подключения"}
                      </span>
                    </div>
                    <h2>{s}</h2>
                    <p>{desc}</p>
                    <div className="channelbottom">
                      <span>{received} событий</span>
                      <button
                        className="lightbtn"
                        onClick={() =>
                          p.admin && !me.preview
                            ? setSettings(true)
                            : setChannel(s)
                        }
                      >
                        Подробнее
                        <ArrowUpRight size={14} />
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </main>
      {pop && (
        <button
          className="dismiss"
          aria-label="Закрыть меню"
          onClick={() => setPop("")}
        />
      )}
      {search && (
        <div
          className="scrim center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSearch(false);
          }}
        >
          <section className="searchmodal" role="dialog" aria-label="Поиск">
            <div className="searchbar">
              <Search size={18} />
              <input
                autoFocus
                placeholder="Клиент, сделка, проект или задача"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                aria-label="Закрыть"
                className="square"
                onClick={() => setSearch(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="results">
              {searchKinds
                .flatMap((k) =>
                  (k === "clients" ? clientList : db[k])
                    .filter((v) =>
                      v.name.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((r) => ({ k, r })),
                )
                .slice(0, 30)
                .map(({ k, r }) => (
                  <button key={k + r.id} onClick={() => openKind(k, r)}>
                    <span>{r.name}</span>
                    <small>{singular[k]}</small>
                  </button>
                ))}
              {!searchKinds.some((k) =>
                (k === "clients" ? clientList : db[k]).some((r) =>
                  r.name.toLowerCase().includes(query.toLowerCase()),
                ),
              ) && <Empty>Ничего не найдено.</Empty>}
            </div>
          </section>
        </div>
      )}
      {channel && (
        <div className="scrim center">
          <div className="infomodal" role="dialog" aria-label={channel}>
            <div className="sec-head">
              <h2>{channel}</h2>
              <button
                className="square"
                aria-label="Закрыть"
                onClick={() => setChannel("")}
              >
                <X size={18} />
              </button>
            </div>
            <p>
              {
                (
                  {
                    Сайт: "Серверный обработчик формы передаёт новую заявку сразу после отправки.",
                    Telegram:
                      "Бот или подключённый Telegram Business пересылает входящие сообщения через webhook.",
                    Instagram:
                      "Профессиональный аккаунт передаёт новые сообщения Direct через подписку Meta на messages.",
                    Почта:
                      "Письма на zond.agency@gmail.com забирает Google Apps Script и передаёт в CRM как лиды (см. docs/GMAIL-INTAKE.md).",
                    Телефон:
                      "Ringostat Webhooks 2.0 после звонка шлёт POST на /api/ringostat (Bearer ключ Телефон) — номер, статус, длительность и запись попадают в лид.",
                  } as any
                )[channel]
              }
            </p>
            <p>
              Для подключения нужен авторизованный серверный отправитель. CRM
              принимает события по адресу <code>/api/intake</code>.
            </p>
            {p.has("inbox") && (
              <button
                className="outline"
                onClick={() => {
                  const s = channel;
                  go("inbox");
                  setFilter(s);
                }}
              >
                Посмотреть лиды этого канала
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      )}
      {edit &&
        p.canOpen(edit.kind) &&
        (!edit.row ||
          records[edit.kind].some((r) => r.id === edit.row?.id)) && (
          <Editor
            key={
              edit.kind +
              (edit.row?.id || JSON.stringify(edit.defaults) || "new")
            }
            edit={edit}
            db={
              ["tasks", "logs"].includes(edit.kind) && !edit.row
                ? active
                : records
            }
            me={me}
            save={save}
            removeTask={removeTask}
            removeDeal={removeDeal}
            removeProject={removeProject}
            removePerson={removePerson}
            close={() => setEdit(null)}
            onOpen={open}
          />
        )}
      {settings && (
        <SettingsPanel
          me={me}
          onPreferences={async (scope, values) => {
            if (me.preview)
              throw Error("Настройки сохраняются в собственном профиле.");
            const r = await fetch("/api/preferences", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ scope, ...values }),
            });
            if (!r.ok) {
              const body = (await r.json()) as { error?: string };
              if (r.status === 409) {
                const synced = await read();
                setMe(synced.me);
              }
              throw Error(body.error || "Не удалось сохранить настройки.");
            }
            const saved = (await r.json()) as Preferences;
            generation.current++;
            setMe((old) => ({ ...old, preferences: saved }));
            return saved;
          }}
          close={() => setSettings(false)}
          team={() => {
            setSettings(false);
            go("team");
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}
