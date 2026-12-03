import { today, type Data, type Row } from "./model";

export const workStage = "В работе";
export type DealEvent = {
  at: string;
  by: string;
  changes: Record<string, string | number | null>;
};
export const historyFields = {
  stage: "Этап",
  contract: "Договор",
  name: "Название",
  qualification: "Квалификация",
  amount: "Бюджет",
  person: "Ответственный",
  next: "Следующий шаг",
  follow: "Дата контакта",
  reason: "Причина отказа",
  source: "Источник",
};
export function dealHistory(row: Record<string, any>): DealEvent[] {
  if (Array.isArray(row.history)) return row.history;
  return JSON.parse(row.history || "[]");
}
export function trackDeal(
  old: Record<string, any> | null,
  values: Record<string, any>,
  by: string,
) {
  const history = old ? [...dealHistory(old)] : [];
  const changes: DealEvent["changes"] = {};
  for (const key of Object.keys(historyFields)) {
    if (old ? old[key] !== values[key] : Boolean(values[key]))
      changes[key] = values[key];
  }
  if (Object.keys(changes).length)
    history.push({ at: new Date().toISOString(), by, changes });
  return {
    converted: Number(Boolean(old?.converted || values.stage === workStage)),
    history: JSON.stringify(history),
  };
}
export function customers(db: Data) {
  const ids = new Set(
    db.deals
      .filter((d) => d.converted || d.stage === workStage)
      .map((d) => d.client),
  );
  return db.clients.filter((c) => c.isCustomer || ids.has(c.id));
}
export function production(db: Data): Data {
  const projects = db.projects.filter((p) => !p.ganttHidden);
  const ids = new Set(projects.map((p) => p.id));
  const tasks = db.tasks.filter((t) => ids.has(t.project));
  const taskIds = new Set(tasks.map((t) => t.id));
  return {
    ...db,
    projects,
    tasks,
    logs: db.logs.filter((l) => taskIds.has(l.task) || ids.has(l.projectId)),
  };
}
export function ensureSampleProjects(db: Data) {
  for (const d of db.deals) {
    if (
      !db.projects.some((p) => p.deal === d.id && p.client === d.client)
    )
      db.projects.push({
        id: crypto.randomUUID(),
        created: today(),
        rev: 1,
        deal: d.id,
        client: d.client,
        name: d.name,
        color: 0,
        assignees: [],
      });
  }
}
export function migrateSample(db: Data) {
  const firstDeal = new Map<string, string>(),
    previous = new Set<string>();
  for (const d of db.deals) {
    if (!firstDeal.has(d.client) || d.created < firstDeal.get(d.client)!)
      firstDeal.set(d.client, d.created);
    if (d.stage === "Выиграна") d.stage = workStage;
    if (d.stage === workStage) d.converted = 1;
    if (d.history == null)
      d.history = JSON.stringify([
        {
          at: "",
          by: "",
          changes: {
            stage: d.stage,
            ...(d.contract ? { contract: d.contract } : {}),
          },
        },
      ]);
    if (dealHistory(d)[0]?.at === "") previous.add(d.client);
  }
  for (const c of db.clients) {
    const first = firstDeal.get(c.id);
    if (c.isCustomer == null)
      c.isCustomer = Number(!first || c.created < first || previous.has(c.id));
  }
  ensureSampleProjects(db);
  return db;
}
