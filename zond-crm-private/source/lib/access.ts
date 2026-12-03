import { isArtDirector } from "./gantt-roles";
import { roles, type Kind } from "./model";
export const pages = {
  overview: "Обзор агентства",
  inbox: "Входящие лиды",
  deals: "Воронка продаж",
  clients: "Клиенты",
  projects: "Проекты",
  tasks: "Таск-менеджер",
  time: "Учёт времени",
  team: "Команда",
  channels: "Интеграции",
} as const;
export type Page = keyof typeof pages;
export const pageIds = Object.keys(pages) as Page[];
export type Viewer = {
  id: string;
  name: string;
  role: string;
  tabs: Page[];
  owner: boolean;
  superAdmin?: boolean;
  fullTaskView?: boolean;
  createProjects?: boolean | number;
  preview?: boolean;
  email?: string;
  signedIn?: { id: string; name: string; email: string };
  preferences?: import("./preferences").Preferences;
};
export function roleTabs(role: string): Page[] {
  if (role === roles[1]) return ["inbox", "deals", "clients"];
  if (isArtDirector(role) || role === roles[3])
    return ["projects", "tasks", "time"];
  return [];
}
export function assignedTabs(role: string, raw: unknown): Page[] {
  if (raw === null || raw === undefined) return roleTabs(role);
  let values = raw;
  if (typeof values === "string") {
    try {
      values = JSON.parse(values);
    } catch {
      return [];
    }
  }
  return Array.isArray(values) ? pageIds.filter((x) => values.includes(x)) : [];
}
export function access(me: Viewer) {
  const admin = me.owner || me.superAdmin === true;
  const has = (tab: Page) => admin || me.tabs.includes(tab);
  const deals = has("inbox") || has("deals");
  const canOpen = (kind: Kind) =>
    ({
      people: has("team"),
      clients: has("clients"),
      deals,
      projects: has("projects"),
      tasks: has("tasks"),
      logs: has("time") || has("tasks"),
    })[kind];
  const canWrite = (kind: Kind) =>
    (!me.preview || kind === "logs" || kind === "tasks") &&
    (kind === "people" || kind === "projects" ? admin : canOpen(kind));
  return {
    has,
    canOpen,
    canWrite,
    canCreate: (kind: Kind) =>
      kind === "projects" ? has("projects") && (admin || Boolean(me.createProjects ?? true))
        : kind === "tasks" ? canOpen(kind) : canWrite(kind),
    canEditProject: (createdBy?: string | null) =>
      admin || (has("projects") && Boolean(me.createProjects ?? true) && createdBy === me.id),
    admin,
    fullTaskView: admin || me.fullTaskView === true,
    canDelegateTasks: has("tasks") && me.fullTaskView === true && isArtDirector(me.role),
    crm: deals,
    work: has("tasks") || has("projects") || has("time"),
  };
}
