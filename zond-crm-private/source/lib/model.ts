export const stages = [
  "Новый лид",
  "Переговоры",
  "Предложение",
  "Договор",
  "В работе",
  "Закрыта",
  "Архив",
] as const;
export const statuses = [
  "Запланирована",
  "В работе",
  "На проверке",
  "Готово",
] as const;
export const roles = [
  "Владелец",
  "Сейлз-менеджер",
  "Арт-директор",
  "Дизайнер",
] as const;
export const sources = [
  "Вручную",
  "Сайт",
  "Telegram",
  "Рекомендация",
  "Google Ads",
  "Instagram",
  "Почта",
  "Телефон",
] as const;
export const qualifications = [
  "Не разобран",
  "Квалифицирован",
  "Неквалифицирован",
] as const;
export const colors = ["orange", "violet", "teal", "blue", "pink", "olive"];
export type Kind =
  | "people"
  | "clients"
  | "deals"
  | "projects"
  | "tasks"
  | "logs";
export type Row = {
  id: string;
  rev: number;
  created: string;
  [key: string]: any;
};
export type Data = Record<Kind, Row[]> & {
  projectWork?: {id:string;name:string;project:string;status:string}[];
  completions?: { project: string; day: string; person: string | null }[];
  ganttCrew?: string[];
  taskRecipients?: string[];
  workChoices?: {
    projects: { id: string; name: string; company?: string; ganttHidden?: number; lastActivity?: string }[];
    deals: { id: string; name: string; client: string }[];
  };
  overview?: {
    projects: number;
    pipeline: number;
    deals: number;
    active: number;
    open: number;
    hours: Record<number, number>;
  };
  channelCounts?: Record<string, number>;
  incoming: {
    id: string;
    deal: string;
    source: string;
    body: string;
    at: string;
  }[];
};
export const blank = (): Data => ({
  people: [],
  clients: [],
  deals: [],
  projects: [],
  tasks: [],
  logs: [],
  incoming: [],
});
export function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function offset(day: string, n: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
export function monday(day: string) {
  return offset(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
}
export function days(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}
export function dateLabel(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) {
  return day
    ? new Date(day + "T12:00:00Z")
        .toLocaleDateString("ru-RU", options)
        .replace(/\.$/, "")
    : "—";
}
/** Format lead timestamp (ISO) or date-only `YYYY-MM-DD` in Kyiv time. */
export function dateTimeLabel(value?: string | null) {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return dateLabel(value, { day: "numeric", month: "short", year: "numeric" });
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d
    .toLocaleString("ru-RU", {
      timeZone: "Europe/Kyiv",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(/\.$/, "");
}
/** First inbound event time for a deal, otherwise its created date. */
export function leadMoment(deal: Row, incoming: Data["incoming"] = []) {
  if (deal.receivedAt) return String(deal.receivedAt);
  const times = incoming
    .filter((e) => e.deal === deal.id && e.at)
    .map((e) => e.at)
    .sort();
  return times[0] || deal.created || "";
}
export const money = (value: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value) +
  " ₴";
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
}
