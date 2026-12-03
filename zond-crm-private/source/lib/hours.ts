import { type Row } from "./model";
export const firstHour = 8,
  lastHour = 20;
export const slots = Array.from(
  { length: lastHour - firstHour },
  (_, i) => firstHour + i,
);
export const clock = (h: number) => String(h).padStart(2, "0") + ":00";
export const isTaskTime = (r: Row) => r.id.startsWith("tasklog:");
export const isActual = (r: Row) => r.entryType !== "plan";
export function overlapping(rows: Row[], id: string, v: Record<string, any>) {
  return (
    v.startHour != null &&
    rows.some(
      (r) =>
        r.id !== id &&
        r.person === v.person &&
        r.day === v.day &&
        r.startHour != null &&
        r.startHour < v.startHour + v.hours &&
        v.startHour < r.startHour + r.hours,
    )
  );
}
