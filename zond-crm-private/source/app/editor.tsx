"use client";
import { useRef, useState, type FormEvent } from "react";
import { assigneeIds, canManageTask, isAssigned } from "@/lib/assignment";
import { ProjectPicker } from "./project-picker";
import { production } from "@/lib/production";
import { clientContacts, telegramHandle } from "@/lib/clients";
import { Materials, type MaterialEditor } from "./materials";
import { X, ChevronRight, Plus, Clock3 } from "lucide-react";
import {
  type Data,
  type Kind,
  type Row,
  stages,
  roles,
  statuses,
  sources,
  qualifications,
  today,
  colors,
  offset,
  dateLabel,
  dateTimeLabel,
  leadMoment,
  money,
} from "@/lib/model";
import {
  access,
  assignedTabs,
  roleTabs,
  pages,
  pageIds,
  type Viewer,
  type Page,
} from "@/lib/access";
import { isArtDirector, productionRole } from "@/lib/gantt-roles";
import { clock, slots, isActual, isTaskTime, firstHour, lastHour } from "@/lib/hours";
import { find, Chip, TelegramContact, PhoneContact } from "./views";
export const singular: Record<Kind, string> = {
  people: "участник",
  clients: "клиент",
  deals: "лид",
  projects: "проект",
  tasks: "задача",
  logs: "запись времени",
};
export type Edit = { kind: Kind; from?: "projects" | "hour"; row?: Row; defaults?: Record<string, any> };
export type Save = (
  kind: Kind,
  id: string,
  rev: number,
  values: any,
  newClient?: any,
  clientCard?: any,
) => Promise<void>;
export function Editor({
  db,
  edit,
  me,
  close,
  onOpen,
  save,
  removeTask,
  removeDeal,
  removeProject,
  removePerson,
  demoMode = false,
}: {
  db: Data;
  edit: Edit;
  me: Viewer;
  close: () => void;
  onOpen: (e: Edit) => void;
  save: Save;
  removeTask: (task: Row) => Promise<void>;
  removeDeal: (deal: Row) => Promise<void>;
  removeProject: (project: Row) => Promise<void>;
  removePerson: (person: Row) => Promise<void>;
  demoMode?: boolean;
}) {
  const { kind: k, row } = edit,
    p = access(me),
    meId = me.id;
  const newLead = k === "deals" && !row;
  const repeatClient =
    newLead && edit.defaults?.client
      ? find(db.clients, edit.defaults.client)
      : undefined;
  const materials = useRef<MaterialEditor>(null);
  const [recordId] = useState(() => row?.id || crypto.randomUUID());
  const [newClientId] = useState(() => crypto.randomUUID());
  const [savedRev, setSavedRev] = useState(row?.rev || 0);
  const available = production(db);
  const logProjects = row
    ? db.projects
    : (db.workChoices ? db.workChoices.projects.map(choice => available.projects.find(pr => pr.id === choice.id))
        .filter((pr): pr is Row => !!pr && pr.canLogTime !== false) : available.projects.filter(pr => pr.canLogTime !== false));
  const taskProjects = !row && db.workChoices
    ? db.workChoices.projects.filter(pr => !pr.ganttHidden)
    : (row ? db.projects : available.projects);
  const availableDeals = db.workChoices?.deals || db.deals;
  const currentProject =
    k === "projects"
      ? row?.id
      : k === "tasks"
        ? row?.project
        : find(db.tasks, row?.task)?.project || row?.projectId;
  const historic = Boolean(
    row &&
    ["projects", "tasks", "logs"].includes(k) &&
    !available.projects.some((p) => p.id === currentProject),
  );
  const manageTask = !!row && p.has("tasks") &&
    (p.admin || canManageTask(row, meId, p.canDelegateTasks ? db.taskRecipients : undefined));
  const writable =
    !(k === "logs" && row && isTaskTime(row)) &&
    (!historic || k === "projects") &&
    (row ? (k === "projects" ? p.canEditProject(row.createdBy) : p.canWrite(k)) : p.canCreate(k)) &&
    (!["logs", "tasks"].includes(k) ||
      p.admin ||
      !row ||
      (k === "tasks" ? manageTask : row.person === meId));
  const defaults: Record<Kind, any> = {
    people: { name: "", email: "", role: roles[3], tabs: roleTabs(roles[3]) },
    clients: {
      name: "",
      contact: "",
      contactPerson: "",
      phone: "",
      email: "",
      companyUrl: "",
      projectUrl: "",
      notes: "",
    },
    deals: {
      name: "",
      client: "new",
      stage: stages[0],
      amount: 0,
      source: sources[0],
      qualification: qualifications[0],
      reason: "",
      next: "",
      follow: "",
      contract: "",
      person: meId === "owner" ? null : meId,
      contactPerson: "",
      phone: "",
      email: "",
      telegram: "",
      notes: "",
    },
    projects: {
      name: "",
      client: "",
      deal: null, company:"", contactPerson:"", phone:"", email:"", companyUrl:"", projectUrl:"", notes:"",
      color: 0,
      assignees: p.admin ? [] : [meId],
    },
    tasks: {
      name: "",
      project: taskProjects[0]?.id || "",
      assignees: p.admin
        ? assigneeIds(
            find(available.projects, edit.defaults?.project) ||
              find(available.projects, taskProjects[0]?.id),
          )
        : [meId],
      person: p.admin ? null : meId,
      start: today(),
      end: offset(today(), 2),
      plan: 8,
      status: statuses[0],
    },
    logs: {
      task: logProjects[0] ? "~" + logProjects[0].id : "",
      person: p.admin
        ? db.people.find((m) => m.role !== roles[1])?.id || ""
        : meId,
      day: today(),
      hours: 1,
      startHour: firstHour,
      entryType: "actual",
    },
  };
  const [v, setV] = useState(() => {
      const dealClient =
        k === "deals" && row
          ? find(db.clients, row.client) || row
          : undefined;
      const contacts = dealClient
        ? clientContacts(dealClient)
        : k === "clients" && row
          ? clientContacts(row)
          : {};
      return {
      ...defaults[k],
      ...edit.defaults,
      ...row,
      ...(row && (k === "tasks" || k === "projects")
        ? { assignees: assigneeIds(row) }
        : {}),
      ...contacts,
      ...(dealClient?.contact && telegramHandle(dealClient.contact)
        ? { telegram: telegramHandle(dealClient.contact) || "" }
        : {}),
      ...(k === "projects" && row ? {company:row.clientName || "", ...clientContacts(row), ...row.card} : {}),
      ...(k === "people" && row
        ? { tabs: assignedTabs(row.role, row.tabs), ganttRoles: typeof row.ganttRoles === "string" ? JSON.parse(row.ganttRoles) : row.ganttRoles ?? null }
        : {}),
      ...(k === "logs" && row ? { startHour: row.startHour ?? null } : {}),
    };
    }),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const [confirmTaskDelete, setConfirmTaskDelete] = useState(false);
  const [confirmDealDelete, setConfirmDealDelete] = useState(false);
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);
  const [confirmPersonDelete, setConfirmPersonDelete] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const canDeleteProject = !!row && (p.admin || p.canEditProject(row.createdBy));
  const canDeletePerson = !!row && p.admin && row.id !== meId;
  const [tabsEdited, setTabsEdited] = useState(Boolean(row));
  const [viewEdited, setViewEdited] = useState(false);
  const rosterRoles: string[] = [...new Set<string>([...db.people.filter(m => !m.superAdmin && productionRole(m.role)).map(m => m.role), roles[3], ...(v.ganttRoles || [])])].sort((a,b) => a.localeCompare(b,"ru"));
  const timeTasks = db.tasks.filter(
    (t) =>
      p.admin || isAssigned(t, meId) || (k === "logs" && row?.task === t.id),
  );
  if (
    k === "logs" &&
    row?.taskName &&
    !row.task.startsWith("~") &&
    !timeTasks.some((t) => t.id === row.task)
  )
    timeTasks.push({
      id: row.task,
      name: row.taskName,
      project: row.projectId,
      rev: 0,
      created: "",
    });
  const logProject =
    v.project ||
    row?.projectId ||
    (v.task?.startsWith("~")
      ? v.task.slice(1)
      : find(timeTasks, v.task)?.project) ||
    logProjects[0]?.id ||
    "";
  const set = (key: string, val: any) =>
    setV((x: any) => ({
      ...x,
      [key]: val,
      ...(k === "tasks" &&
      key === "project" &&
      p.admin &&
      edit.defaults?.slot == null
        ? { assignees: assigneeIds(find(available.projects, val)) }
        : {}),
      ...(k === "projects" && key === "client" ? { deal: null } : {}),
    }));
  const linked = k === "deals" && row ? find(db.clients, v.client) : undefined;
  const leadContact = clientContacts(
    linked?.contact !== undefined
      ? linked
      : v.client === row?.client
        ? row || {}
        : {},
  );
  const field = (
    key: string,
    label: string,
    type = "text",
    required = false,
  ) => (
    <label className="field" key={key}>
      {label}
      <input
        type={type}
        value={v[key] ?? ""}
        required={required}
        readOnly={!writable}
        min={
          type === "number"
            ? key === "hours"
              ? 0.01
              : 0
            : key === "end"
              ? v.start
              : undefined
        }
        max={key === "hours" ? 24 : undefined}
        step={type === "number" ? ".01" : undefined}
        maxLength={
          {
            name: 160,
            contactPerson: 160,
            email: 254,
            phone: 64,
            companyUrl: 2048,
          }[key] ?? 2000
        }
        onChange={(e) =>
          set(
            key,
            type === "number"
              ? e.target.value === ""
                ? ""
                : +e.target.value
              : e.target.value,
          )
        }
      />
    </label>
  );
  const area = (key: string, label: string) => (
    <label className="field">
      {label}
      <textarea
        value={v[key] || ""}
        readOnly={!writable}
        maxLength={2000}
        rows={2}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  const select = (
    key: string,
    label: string,
    items: (string | [string, string])[],
    required = false,
  ) => (
    <label className="field">
      {label}
      <select
        disabled={
          !writable ||
          (Boolean(row) &&
            ((k === "tasks" && key === "project") ||
              (k === "logs" && key === "task"))) ||
          (["logs", "tasks"].includes(k) && key === "person" && !p.admin)
        }
        required={required}
        value={v[key] ?? ""}
        onChange={(e) => set(key, e.target.value || null)}
      >
        {items.map((item) => {
          const [value, text] = typeof item === "string" ? [item, item] : item;
          return (
            <option key={value} value={value}>
              {text}
            </option>
          );
        })}
      </select>
    </label>
  );
  const opts = (rs: Row[]) => rs.map((r) => [r.id, r.name] as [string, string]);
  const canChooseDesigners = k === "tasks" && !row && p.canDelegateTasks;
  const canChooseTeam = p.admin || canChooseDesigners;
  const teamFields = (k === "tasks" || k === "projects") && (
    <fieldset
      className="access-list team-assignment"
      disabled={!writable || !canChooseTeam}
    >
      <legend>Ответственные за {k === "tasks" ? "задачу" : "проект"}</legend>
      {db.people
        .filter(m => v.assignees.includes(m.id) || (writable && (p.admin ||
          (canChooseDesigners && db.taskRecipients?.includes(m.id)))))
        .map((m) => (
          <label key={m.id}>
            <input
              type="checkbox"
              checked={v.assignees.includes(m.id)}
              onChange={(e) =>
                set(
                  "assignees",
                  e.target.checked
                    ? [...v.assignees, m.id]
                    : v.assignees.filter((id: string) => id !== m.id),
                )
              }
            />
            {m.name}
          </label>
        ))}
      {(!db.people.length ||
        ((!writable || !canChooseTeam) && !v.assignees.length)) && (
        <small>
          {db.people.length
            ? "Никто не назначен"
            : "В команде пока нет участников"}
        </small>
      )}
    </fieldset>
  );
  const taskIDs = db.tasks
    .filter((t) =>
      k === "clients"
        ? db.projects.some((pr) => pr.id === t.project && pr.client === row?.id)
        : t.project === row?.id,
    )
    .map((t) => t.id);
  const related = (kind: Kind, rows: Row[]) =>
    p.canOpen(kind) &&
    rows.map((r) => (
      <button
        type="button"
        className="related"
        key={r.id}
        onClick={() => onOpen({ kind, row: r })}
      >
        <span>{r.name}</span>
        {r.stage ? (
          <Chip value={r.stage} />
        ) : r.status ? (
          <Chip value={r.status} />
        ) : null}
        <ChevronRight size={14} />
      </button>
    ));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !writable) return;
    setErr("");
    setBusy(true);
    try {
      const values = { ...v };
      if (k === "projects") {
        if (savedRev && !row) values.client = db.projects.find(pr => pr.id === recordId)?.client || values.client;
        values.deal = v.deal || null;
        values.card = Object.fromEntries(["company","contactPerson","phone","email","companyUrl","projectUrl","notes"].map(key => [key,v[key] || ""]));
      }
      if (k === "tasks" && !v.project) throw Error("Выберите проект.");
      if (k === "tasks" && v.plan > 0 && !v.assignees.length) throw Error("Выберите исполнителя для учёта часов.");
      if (k === "tasks") values.person = values.assignees[0] ?? null;
      let client;
      let clientCard;
      if (k === "clients") {
        values.projectUrl = (v.projectUrl || "").trim();
        if (!values.projectUrl && materials.current) {
          try {
            values.projectUrl = materials.current.getProjectUrl();
          } catch {
            /* project URL comes from the card fields */
          }
        }
        if (!values.companyUrl?.trim() || !values.projectUrl)
          throw Error("Укажите ссылки на компанию и на проект.");
      }
      if (newLead && !repeatClient) {
        const phone = (v.phone || "").trim(),
          email = (v.email || "").trim(),
          telegram = (v.telegram || "").trim();
        if (!phone && !email && !telegram)
          throw Error("Укажите телефон, email или Telegram.");
        values.client = newClientId;
        values.stage = stages[0];
        const handle = telegram.replace(/^@/, "");
        client = {
          name: v.name.trim(),
          contactPerson: (v.contactPerson || "").trim(),
          phone,
          email,
          contact: handle ? "@" + handle : "",
          notes: (v.notes || "").trim(),
        };
      }
      if (k === "deals" && row) {
        const phone = (v.phone || "").trim(),
          email = (v.email || "").trim(),
          telegram = (v.telegram || "").trim().replace(/^@/, "");
        if (!phone && !email && !telegram && !(v.contactPerson || "").trim())
          throw Error("Укажите хотя бы один контакт клиента.");
        clientCard = {
          contactPerson: (v.contactPerson || "").trim(),
          phone,
          email,
          contact: telegram
            ? "@" + telegram
            : linked?.contact && !telegramHandle(linked.contact)
              ? linked.contact
              : "",
          notes: (v.notes || "").trim() || linked?.notes || "",
        };
      }
      await save(
        k,
        recordId,
        savedRev,
        values,
        savedRev ? undefined : client,
        clientCard,
      );
      setSavedRev(savedRev + 1);
      if (materials.current)
        await materials.current.commit(
          k === "clients" || k === "projects" ? recordId : values.client,
        );
      close();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Не удалось сохранить запись.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <section
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={singular[k]}
      >
        <div className="drawerhead">
          <div>
            <span className="overline">
              {row ? "Карточка" : "Новая запись"}
            </span>
            <h2>
              {row
                ? row.name || "Запись времени"
                : {
                    deals: "Новый лид",
                    clients: "Новый клиент",
                    projects: "Новый проект",
                    tasks: "Новая задача",
                    logs: "Записать время",
                    people: "Добавить участника",
                  }[k]}
            </h2>
          </div>
          <button className="square" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="drawerbody">
            {edit.from === "projects" && p.canCreate("tasks") && (
              <div className="gantt-mode creation-mode" role="group" aria-label="Что создать">
                <button type="button" aria-pressed={k === "projects"} onClick={() => onOpen({ kind: "projects", from: "projects" })}>Проект</button>
                <button type="button" aria-pressed={k === "tasks"} onClick={() => onOpen({ kind: "tasks", from: "projects" })}>Задача</button>
              </div>
            )}
            {k !== "logs" &&
              field(
                "name",
                k === "people"
                  ? "Имя и фамилия"
                  : k === "clients"
                    ? "Клиент или компания"
                    : newLead
                      ? repeatClient
                        ? "Название сделки"
                        : "Имя или компания"
                      : "Название",
                "text",
                true,
              )}
            {k === "people" && (
              <>
                {field("email", "Email для входа", "email", true)}
                <label className="field">
                  Роль
                  <input
                    required
                    maxLength={80}
                    list="role-options"
                    value={v.role}
                    readOnly={!writable}
                    onChange={(e) => {
                      const role = e.target.value;
                      setV((x: any) => ({
                        ...x,
                        role,
                        ...(!viewEdited && isArtDirector(role) !== isArtDirector(x.role)
                          ? { fullTaskView: Number(isArtDirector(role)) } : {}),
                        ...(!tabsEdited && roleTabs(role).length
                          ? { tabs: roleTabs(role) }
                          : {}),
                      }));
                    }}
                    placeholder="Выберите или введите свою роль"
                  />
                </label>
                <datalist id="role-options">
                  {Array.from(
                    new Set([
                      ...roles.slice(1),
                      ...db.people.map((m) => m.role),
                    ]),
                  ).map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                <fieldset className="access-list" disabled={!writable}>
                  <legend>Уровень доступа</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={Boolean(v.superAdmin)}
                      onChange={(e) =>
                        set("superAdmin", e.target.checked ? 1 : 0)
                      }
                    />
                    Суперадмин
                  </label>
                  {Boolean(v.superAdmin) && (
                    <p className="note">
                      Все вкладки и сотрудники. Может назначать права команде.
                    </p>
                  )}
                </fieldset>
                <fieldset
                  className="access-list"
                  disabled={!writable || Boolean(v.superAdmin)}
                >
                  <legend>Доступ к вкладкам</legend>
                  {pageIds.map((page) => {
                    const tabCheckbox = (
                      <label key={page}>
                        <input
                          type="checkbox"
                          checked={
                            Boolean(v.superAdmin) || v.tabs.includes(page)
                          }
                          onChange={(e) => {
                            setTabsEdited(true);
                            set(
                              "tabs",
                              e.target.checked
                                ? [...v.tabs, page]
                                : v.tabs.filter((t: Page) => t !== page),
                            );
                          }}
                        />
                        {pages[page]}
                      </label>
                    );
                    if (page === "projects") return <div key={page} className="task-access">
                      {tabCheckbox}<label className="task-access-options"><input type="checkbox"
                        checked={Boolean(v.superAdmin || (v.tabs.includes("projects") && (v.createProjects ?? 1)))}
                        disabled={!v.tabs.includes("projects") || !writable || Boolean(v.superAdmin)}
                        onChange={e => set("createProjects", e.target.checked ? 1 : 0)}/>Создавать проекты</label>
                    </div>;
                    if (page !== "tasks") return tabCheckbox;
                    const full = Boolean(v.superAdmin || v.fullTaskView);
                    return (
                      <div className="task-access" key={page}>
                        {tabCheckbox}
                        <div
                          role="group"
                          aria-label="Просмотр таск-менеджера"
                          className="task-access-options"
                        >
                          <label>
                            <input
                              type="checkbox"
                              checked={!full}
                              disabled={!v.tabs.includes("tasks")} onChange={() => {setViewEdited(true);set("fullTaskView", 0);}}
                            />
                            Свой таск-менеджер
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={full}
                              disabled={!v.tabs.includes("tasks")} onChange={() => {setViewEdited(true);set("fullTaskView", 1);}}
                            />
                            Весь таск-менеджер
                          </label>
                        </div>
                        {full && v.tabs.includes("tasks") && !v.superAdmin && <fieldset className="gantt-role-scope">
                          <legend>Чьи графики видит сотрудник</legend>
                          <label><input type="checkbox" checked={v.ganttRoles == null}
                            onChange={e => set("ganttRoles", e.target.checked ? null : [])} />Все производственные роли</label>
                          {rosterRoles.map(role => <label key={role}><input type="checkbox"
                            checked={v.ganttRoles == null || v.ganttRoles.includes(role)}
                            onChange={e => {
                              const current: string[] = v.ganttRoles ?? rosterRoles;
                              set("ganttRoles", e.target.checked ? [...current,role] : current.filter(r => r !== role));
                            }} />{role}</label>)}
                        </fieldset>}
                      </div>
                    );
                  })}
                </fieldset>
                <p className="note">
                  На этот email участник получит одноразовый код для входа.
                </p>
              </>
            )}
            {k === "clients" && (
              <>
                {field("contactPerson", "Контактное лицо")}
                <div className="pair">
                  {field("phone", "Телефон", "tel")}
                  {field("email", "Email", "email")}
                </div>
                {v.contact &&
                  (telegramHandle(v.contact) ? (
                    <label className="field">
                      Telegram
                      <span className="field-static">
                        <TelegramContact value={v.contact} />
                      </span>
                    </label>
                  ) : (
                    <label className="field">
                      Исходный контакт
                      <input value={v.contact} readOnly />
                    </label>
                  ))}
                <div className="pair">
                  {field("companyUrl", "Ссылка на компанию", "url", true)}
                  {field("projectUrl", "Ссылка на проект", "url", true)}
                </div>
                {(row?.companyUrl || v.companyUrl) && (
                  <a
                    className="materials-link"
                    href={row?.companyUrl || v.companyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Открыть сайт компании
                  </a>
                )}
                {area("notes", "Заметки")}
              </>
            )}
            {repeatClient && (
              <p className="note">Повторный лид · клиент «{repeatClient.name}»</p>
            )}
            {k === "deals" && (
              <>
                {row && (
                  <p className="note lead-received">
                    Лид получен:{" "}
                    <strong>{dateTimeLabel(leadMoment(row, db.incoming))}</strong>
                  </p>
                )}
                {!newLead && (
                  <label className="field">
                    Клиент
                    <input readOnly value={linked?.name || row?.name || ""} />
                  </label>
                )}
                {!repeatClient && (
                  <>
                    {field("contactPerson", "Контактное лицо")}
                    <div className="pair">
                      {field(
                        "phone",
                        "Телефон",
                        "tel",
                        newLead && !v.email?.trim() && !v.telegram?.trim(),
                      )}
                      {field(
                        "email",
                        "Email",
                        "email",
                        newLead && !v.phone?.trim() && !v.telegram?.trim(),
                      )}
                    </div>
                    {field(
                      "telegram",
                      "Telegram",
                      "text",
                      newLead && !v.phone?.trim() && !v.email?.trim(),
                    )}
                    {(v.phone || leadContact.phone) && (
                      <p className="note">
                        Быстрый звонок:{" "}
                        <PhoneContact value={v.phone || leadContact.phone} />
                      </p>
                    )}
                    {(v.telegram ||
                      telegramHandle(linked?.contact) ||
                      telegramHandle(v.contact)) && (
                      <p className="note">
                        Написать:{" "}
                        <TelegramContact
                          value={
                            v.telegram ||
                            linked?.contact ||
                            v.contact ||
                            ""
                          }
                        />
                      </p>
                    )}
                    {area("notes", "Заметки по клиенту")}
                    {newLead && (
                      <p className="note">
                        Достаточно одного контакта: телефон, email или Telegram.
                      </p>
                    )}
                  </>
                )}
                {select("qualification", "Квалификация лида", [
                  ...qualifications,
                ])}
                {v.qualification === "Неквалифицирован" &&
                  area("reason", "Причина отказа")}
                {row
                  ? select("stage", "Этап сделки", [...stages])
                  : (
                    <label className="field">
                      Этап сделки
                      <input readOnly value={stages[0]} />
                    </label>
                  )}
                <div className="pair">
                  {field("amount", "Бюджет, ₴", "number", true)}
                  {select("source", "Источник", [...sources])}
                </div>
                {select("person", "Ответственный", [
                  ["", "Не назначен"],
                  ...opts(db.people),
                ])}
                {field("next", "Следующий шаг")}
                {field("follow", "Дата следующего контакта", "date")}
                {field("contract", "Номер, статус или ссылка на договор")}
                {row &&
                  db.incoming.filter((e) => e.deal === row.id).length > 0 && (
                    <div className="relblock">
                      <h3>История обращений</h3>
                      {db.incoming
                        .filter((e) => e.deal === row.id)
                        .map((e) => (
                          <div className="event" key={e.id}>
                            <small>
                              {e.source} ·{" "}
                              {new Date(e.at).toLocaleString("ru-RU", {
                                timeZone: "Europe/Kyiv",
                              })}
                            </small>
                            <p>{e.body}</p>
                          </div>
                        ))}
                    </div>
                  )}
                {row && p.admin && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() =>
                      onOpen({
                        kind: "projects",
                        row: db.projects.find((pr) => pr.deal === row.id),
                        defaults: {
                          client: row.client,
                          deal: row.id,
                          name: row.name,
                        },
                      })
                    }
                  >
                    <Plus size={15} />
                    {db.projects.some((pr) => pr.deal === row.id)
                      ? "Открыть проект"
                      : "Проект по сделке"}
                  </button>
                )}
              </>
            )}
            {(k === "clients" || (k === "deals" && row)) && (
              <Materials
                key={k === "clients" ? recordId : v.client}
                ref={materials}
                clientCard={k === "clients"}
                demo={demoMode}
                disabled={busy || !writable}
                client={
                  k === "clients"
                    ? row?.id
                    : v.client === "new"
                      ? undefined
                      : v.client
                }
              />
            )}
            {k === "projects" && (
              <>
                {teamFields}
                {row && p.canWrite("projects") && (
                  <div className="gantt-remove">
                    {confirmRemoval ? (
                      <>
                        <p>
                          Убрать «{row.name}» с диаграммы? История, файлы и часы
                          сохранятся. Вернуть проект можно в разделе «Проекты».
                        </p>
                        <button
                          type="button"
                          className="outline"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await save("projects", row.id, row.rev, {
                                ...row,
                                assignees: assigneeIds(row),
                                ganttHidden: 1,
                              });
                              close();
                            } catch (e) {
                              setErr((e as Error).message);
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          Подтвердить удаление
                        </button>{" "}
                        <button
                          type="button"
                          className="lightbtn"
                          onClick={() => setConfirmRemoval(false)}
                        >
                          Отмена
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={async () => {
                          if (!row.ganttHidden) {
                            setConfirmRemoval(true);
                            return;
                          }
                          setBusy(true);
                          try {
                            await save("projects", row.id, row.rev, {
                              ...row,
                              assignees: assigneeIds(row),
                              ganttHidden: 0,
                            });
                            close();
                          } catch (e) {
                            setErr((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {row.ganttHidden
                          ? "Вернуть в Гант"
                          : "Удалить из Ганта"}
                      </button>
                    )}
                  </div>
                )}
                {(p.admin || !row) && (
                  <>
                    <label className="field">
                      Сделка
                      <select
                        value={v.deal || ""}
                        disabled={!writable || !!row}
                        onChange={(e) => {
                          const deal = availableDeals.find(
                            (d) => d.id === e.target.value,
                          );
                          const base = deal && (db.clients.find(c => c.id === deal.client) || db.projects.find(pr => pr.deal === deal.id));
                          setV((old: any) => ({
                            ...old,
                            ...(base ? {
                              company: old.company || base.clientName || base.name,
                              contactPerson: old.contactPerson || clientContacts(base).contactPerson,
                              phone: old.phone || clientContacts(base).phone, email: old.email || clientContacts(base).email,
                              companyUrl: old.companyUrl || base.companyUrl || "", projectUrl: old.projectUrl || base.projectUrl || "",
                              notes:old.notes || base.notes || "",
                            }: {}),
                            deal: deal?.id || null,
                            client: deal?.client || "",
                            name: old.name || deal?.name || "",
                          }));
                        }}
                      >
                        <option value="">Без сделки</option>
                        {row?.deal &&
                          !availableDeals.some((d) => d.id === row.deal) && (
                            <option value={row.deal}>
                              {find(db.deals, row.deal)?.name || row.name}
                            </option>
                          )}
                        {availableDeals.map((deal) => (
                          <option key={deal.id} value={deal.id}>
                            {[find(db.clients, deal.client)?.name, deal.name].filter(Boolean).join(" · ")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="field">
                      Цвет проекта
                      <div className="swatches">
                        {colors.map((c, i) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={"Цвет " + (i + 1)}
                            aria-pressed={v.color === i}
                            className={c}
                            onClick={() => set("color", i)}
                          >
                            {v.color === i ? "✓" : ""}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
            {k === "projects" && <>
              {row?.dealName && <p className="note">{row.dealName} · {row.dealStage}</p>}
              {field("company","Клиент или компания")}
              {field("contactPerson","Контактное лицо")}
              <div className="pair">{field("phone","Телефон","tel")}{field("email","Email","email")}</div>
              {v.contact &&
                (telegramHandle(v.contact) ? (
                  <label className="field">
                    Telegram
                    <span className="field-static">
                      <TelegramContact value={v.contact} />
                    </span>
                  </label>
                ) : (
                  <label className="field">
                    Исходный контакт
                    <input readOnly value={v.contact} />
                  </label>
                ))}
              {field("companyUrl","Ссылка на компанию","url")}
              {field("projectUrl","Ссылка на проект","url")}
              {row?.card?.projectUrl || row?.projectUrl ? <a className="materials-link" target="_blank" rel="noopener noreferrer" href={row.card?.projectUrl ?? row.projectUrl}>Открыть проект</a> : null}
              {area("notes","Заметки")}
              <Materials ref={materials} client={row?.id} projectFiles viewAs={me.preview ? me.id : undefined} demo={false} disabled={!writable || busy}/>
            </>}
            {k === "tasks" && (
              <>
                <div className="field">Проект<ProjectPicker projects={taskProjects} value={v.project || ""} onChange={id => set("project",id)} disabled={!writable || !!row}/></div>
                {!taskProjects.length && <p className="note">Нет доступных проектов.</p>}
                {teamFields}
                <div className="pair">
                  {field("start", "Начало", "date", true)}
                  {field("end", "Дедлайн", "date", true)}
                </div>
                {select("status", "Статус", [...statuses])}
                <label className="field">
                  Время начала в день старта
                  <select
                    disabled={!writable}
                    value={v.slot ?? ""}
                    onChange={(e) =>
                      setV((x: any) => ({
                        ...x,
                        slot:
                          e.target.value === "" ? null : Number(e.target.value),
                        ...(e.target.value !== ""
                          ? {
                              plan: Math.max(
                                1,
                                Math.min(
                                  8,
                                  x.plan,
                                  lastHour - Number(e.target.value),
                                ),
                              ),
                            }
                          : {}),
                      }))
                    }
                  >
                    <option value="">Без привязки к часу</option>
                    {slots.map((h) => (
                      <option key={h} value={h}>
                        {clock(h)}
                      </option>
                    ))}
                  </select>
                </label>
                {field("plan", "Часы на исполнителя", "number", true)}
                {row && (
                  <div className="relblock">
                    <h3>
                      Учтено{" "}
                      {db.logs
                        .filter((l) => isActual(l) && l.task === row.id)
                        .reduce((s, l) => s + l.hours, 0)}{" "}
                      ч
                    </h3>
                  </div>
                )}
              </>
            )}
            {k === "logs" && (
              <>
                {!row && !edit.from && p.admin && p.canWrite("tasks") && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() =>
                      onOpen({
                        kind: "tasks",
                        defaults: {
                          project: logProject,
                          assignees: v.person ? [v.person] : [],
                          start: v.day,
                          end: v.day,
                          slot: v.startHour,
                          plan: Math.min(8, lastHour - v.startHour),
                        },
                      })
                    }
                  >
                    Назначить задачу с дедлайном
                  </button>
                )}
                <div className="field">Проект<ProjectPicker projects={logProjects} value={logProject}
                  disabled={!writable || !!row} onChange={project => setV((x:any) => ({...x,project,task:project ? "~"+project : ""}))}/></div>
                {select(
                  "task",
                  "Задача",
                  [
                    ...(logProject
                      ? [
                          ["~" + logProject, "Время по проекту"] as [
                            string,
                            string,
                          ],
                        ]
                      : []),
                    ...opts(timeTasks.filter((t) => t.project === logProject && (!t.timeChange || row?.task === t.id))),
                  ],
                  true,
                )}

                {select("person", "Исполнитель", opts(db.people), true)}
                {me.preview && (
                  <p className="note">
                    Часы сохранятся в строке {me.name}. Вход выполнен как{" "}
                    {me.signedIn?.email}.
                  </p>
                )}
                {field("day", "Дата по Киеву", "date", true)}
                <div className="pair">
                  <label className="field">
                    Начало
                    <select
                      disabled={!writable}
                      value={v.startHour ?? ""}
                      onChange={(e) => {
                        const startHour =
                          e.target.value === "" ? null : Number(e.target.value);
                        setV((x: any) => ({
                          ...x,
                          startHour,
                          ...(startHour != null &&
                          Number.isInteger(x.hours) &&
                          x.hours > Math.min(8, lastHour - startHour)
                            ? { hours: Math.min(8, lastHour - startHour) }
                            : {}),
                        }));
                      }}
                    >
                      {row && row.startHour == null && (
                        <option value="">Без времени начала</option>
                      )}
                      {slots.map((h) => (
                        <option key={h} value={h}>
                          {clock(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {v.startHour === null ? (
                    field("hours", "Фактически, часов", "number", true)
                  ) : (
                    <label className="field">
                      Длительность
                      <select
                        required
                        disabled={!writable}
                        value={
                          Number.isInteger(v.hours) &&
                          v.hours <= Math.min(8, lastHour - v.startHour)
                            ? v.hours
                            : ""
                        }
                        onChange={(e) => set("hours", Number(e.target.value))}
                      >
                        <option value="" disabled>
                          Выберите часы
                        </option>
                        {Array.from(
                          { length: Math.min(8, lastHour - v.startHour) },
                          (_, i) => i + 1,
                        ).map((h) => (
                          <option key={h} value={h}>
                            {h} ч
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {v.startHour !== null && (
                  <>
                    {select(
                      "entryType",
                      "Тип блока",
                      [
                        ["actual", "Фактически отработано"],
                        ...(p.admin || v.entryType === "plan"
                          ? [["plan", "Запланировано"] as [string, string]]
                          : []),
                      ],
                      true,
                    )}
                    {Number.isInteger(v.hours) && (
                      <p className="interval-summary">
                        {clock(v.startHour)} — {clock(v.startHour + v.hours)} ·{" "}
                        {v.hours} ч
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {row && (k === "clients" || k === "projects") && (
              <section className="relblock">
                {k === "clients" && (p.crm || p.has("projects")) && (
                  <>
                    {p.crm && (
                      <>
                        <h3>
                          Сделки ·{" "}
                          {money(
                            db.deals
                              .filter((d) => d.client === row.id)
                              .reduce((s, d) => s + d.amount, 0),
                          )}
                        </h3>
                        <button
                          type="button"
                          className="outline"
                          onClick={() =>
                            onOpen({
                              kind: "deals",
                              defaults: { client: row.id },
                            })
                          }
                        >
                          <Plus size={14} />
                          Новая сделка
                        </button>
                        {related(
                          "deals",
                          db.deals.filter((d) => d.client === row.id),
                        )}
                      </>
                    )}
                    {p.has("projects") && (
                      <>
                        <h3>Проекты</h3>
                        {related(
                          "projects",
                          db.projects.filter((pr) => pr.client === row.id),
                        )}
                      </>
                    )}
                  </>
                )}
                {k === "projects" && <section className="project-report">
                  <h3>Работа по проекту</h3>
                  <p>{db.projectWork?.filter(t => t.project===row.id).length ?? 0} задач · Учтено {row.loggedHours || 0} ч</p>
                  {db.projectWork?.filter(t => t.project===row.id).map(t => {
                    const task = db.tasks.find(a => a.id===t.id);
                    return task && p.has("tasks") ? <button type="button" key={t.id} className="related" onClick={() => onOpen({kind:"tasks",row:task})}><span>{t.name}</span><Chip value={t.status}/></button>
                    : <div className="related" key={t.id}><span>{t.name}</span><Chip value={t.status}/></div>;
                  })}
                  {!historic && p.canCreate("tasks") && <button type="button" className="outline" onClick={() => onOpen({kind:"tasks",defaults:{project:row.id}})}><Plus size={15}/>Добавить задачу</button>}
                </section>}
                {p.work && k === "clients" && (
                  <>
                    <h3>
                      Учтено {db.logs.filter(l => isActual(l) && (taskIDs.includes(l.task) || db.projects.some(pr => pr.id===l.projectId && pr.client===row.id)))
                        .reduce((a, l) => a + l.hours, 0)}{" "}
                      ч
                    </h3>
                  </>
                )}
              </section>
            )}
            {confirmTaskDelete && row && <p role="status">
              {assigneeIds(row).length > 1 ? "Задача исчезнет из Ганта всех исполнителей." : "Задача исчезнет из Ганта."} Её часы будут удалены из учёта времени и итогов по проекту.
            </p>}
            {confirmDealDelete && row && (
              <p role="status">
                Заявка «{row.name}» будет удалена вместе с историей обращений.
                Пустой проект по сделке тоже удалится; проекты с задачами, часами
                или файлами останутся без привязки к заявке.
              </p>
            )}
            {confirmProjectDelete && row && (
              <p role="status">
                Проект «{row.name}» будет удалён навсегда вместе с задачами,
                файлами и учётом часов. Сделка, если есть, останется.
              </p>
            )}
            {confirmPersonDelete && row && (
              <p role="status">
                Участник «{row.name}» будет удалён из команды. Его часы исчезнут,
                а назначение с задач и проектов снимется.
              </p>
            )}
            {err && (
              <p className="error" role="alert">
                {err}
              </p>
            )}
          </div>
          <footer className="drawerfoot">
            {k === "tasks" && row && manageTask && (
              <button type="button" className="outline delete-task" disabled={busy}
                onClick={async () => {
                  if (!confirmTaskDelete) {setConfirmTaskDelete(true); return;}
                  setBusy(true);
                  try {await removeTask(row); close();} catch (e) {setErr((e as Error).message);} finally {setBusy(false);}
                }}>{confirmTaskDelete ? "Подтвердить удаление" : "Удалить задачу"}</button>)}
            {k === "projects" && row && canDeleteProject && (
              <button
                type="button"
                className="outline delete-task"
                disabled={busy}
                onClick={async () => {
                  if (!confirmProjectDelete) {
                    setConfirmProjectDelete(true);
                    setConfirmRemoval(false);
                    return;
                  }
                  setBusy(true);
                  setErr("");
                  try {
                    await removeProject({ ...row, rev: savedRev || row.rev });
                    close();
                  } catch (e) {
                    setErr((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {confirmProjectDelete ? "Подтвердить удаление" : "Удалить проект"}
              </button>
            )}
            {k === "people" && row && canDeletePerson && (
              <button
                type="button"
                className="outline delete-task"
                disabled={busy}
                onClick={async () => {
                  if (!confirmPersonDelete) {
                    setConfirmPersonDelete(true);
                    return;
                  }
                  setBusy(true);
                  setErr("");
                  try {
                    await removePerson({ ...row, rev: savedRev || row.rev });
                    close();
                  } catch (e) {
                    setErr((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {confirmPersonDelete ? "Подтвердить удаление" : "Удалить участника"}
              </button>
            )}
            {k === "deals" && row && p.canWrite("deals") && !confirmDealDelete && v.stage !== "Архив" && (
              <button
                type="button"
                className="outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setErr("");
                  try {
                    await save("deals", row.id, savedRev || row.rev, {
                      ...v,
                      stage: "Архив",
                    });
                    close();
                  } catch (e) {
                    setErr((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                В архив
              </button>
            )}
            {k === "deals" && row && p.canWrite("deals") && (
              <button
                type="button"
                className="outline delete-task"
                disabled={busy}
                onClick={async () => {
                  if (!confirmDealDelete) {
                    setConfirmDealDelete(true);
                    return;
                  }
                  setBusy(true);
                  setErr("");
                  try {
                    await removeDeal({ ...row, rev: savedRev || row.rev });
                    close();
                  } catch (e) {
                    setErr((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {confirmDealDelete ? "Подтвердить удаление" : "Удалить заявку"}
              </button>
            )}
            {(confirmTaskDelete || confirmDealDelete || confirmProjectDelete || confirmPersonDelete) && (
              <button
                type="button"
                className="lightbtn"
                disabled={busy}
                onClick={() => {
                  setConfirmTaskDelete(false);
                  setConfirmDealDelete(false);
                  setConfirmProjectDelete(false);
                  setConfirmPersonDelete(false);
                }}
              >
                Отмена
              </button>
            )}

            <button type="button" className="outline" onClick={close}>
              Закрыть
            </button>
            {writable && (
              <button className="primary" disabled={busy}>
                {busy ? "Сохранение…" : "Сохранить"}
              </button>
            )}
          </footer>
        </form>
      </section>
    </div>
  );
}
