"use client";
import { Fragment, useState } from "react";
import { ChevronDown, FileText, Search } from "lucide-react";
import { type Data, type Row, dateLabel, money } from "@/lib/model";
import { type Viewer, access } from "@/lib/access";
import { dealHistory, historyFields } from "@/lib/production";
import { isActual } from "@/lib/hours";
import { Chip, Empty } from "./views";
import { Materials } from "./materials";
import type { Edit } from "./editor";

const fullDate = (v: string) =>
  v.length === 10
    ? dateLabel(v, { day: "numeric", month: "short", year: "numeric" })
    : new Date(v).toLocaleString("ru-RU", {
        timeZone: "Europe/Kyiv",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
const hours = (rows: Row[]) =>
  Number(rows.reduce((sum, l) => sum + Number(l.hours), 0).toFixed(2));
export function SalesArchive({
  db,
  me,
  open,
  demo = false,
}: {
  db: Data;
  me: Viewer;
  open: (edit: Edit) => void;
  demo?: boolean;
}) {
  const [search, setSearch] = useState(""),
    [source, setSource] = useState(""),
    [qualification, setQualification] = useState(""),
    [expanded, setExpanded] = useState("");
  const archived = db.deals.filter((d) => d.stage === "Архив");
  const clients = new Map(db.clients.map((c) => [c.id, c]));
  const people = new Map(db.people.map((p) => [p.id, p.name]));
  const q = search.trim().toLocaleLowerCase();
  const rows = archived
    .flatMap((deal) => {
      const client = clients.get(deal.client);
      if (
        !client ||
        (source && source !== deal.source) ||
        (qualification && qualification !== deal.qualification)
      )
        return [];
      const history = dealHistory(deal);
      const searchable = [
        deal.name,
        client.name,
        client.contactPerson,
        deal.contactPerson,
        deal.email,
        deal.phone,
        client.email,
        client.phone,
        deal.contract,
        people.get(deal.person),
        ...history.map((e) => e.changes.contract),
      ];
      if (q && !searchable.join(" ").toLocaleLowerCase().includes(q)) return [];
      return [
        {
          deal,
          client,
          at:
            [...history].reverse().find((e) => e.changes.stage === "Архив")
              ?.at || "",
        },
      ];
    })
    .sort(
      (a, b) =>
        b.at.localeCompare(a.at) ||
        a.deal.name.localeCompare(b.deal.name, "ru"),
    );
  return (
    <section className="panel archive-panel">
      <div className="toolbar archive-tools">
        <label className="insearch">
          <Search size={15} />
          <input
            aria-label="Поиск в архиве"
            placeholder="Клиент, сделка или договор"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label="Источник лида"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="">Все источники</option>
          {[...new Set(archived.map((d) => d.source).filter(Boolean))]
            .sort()
            .map((v) => (
              <option key={v}>{v}</option>
            ))}
        </select>
        <select
          aria-label="Квалификация лида"
          value={qualification}
          onChange={(e) => setQualification(e.target.value)}
        >
          <option value="">Любая квалификация</option>
          {[...new Set(archived.map((d) => d.qualification).filter(Boolean))]
            .sort()
            .map((v) => (
              <option key={v}>{v}</option>
            ))}
        </select>
        {(q || source || qualification) && (
          <button
            className="textlink"
            onClick={() => {
              setSearch("");
              setSource("");
              setQualification("");
            }}
          >
            Сбросить фильтры
          </button>
        )}
      </div>
      {rows.length ? (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {[
                  "Сделка",
                  "Клиент",
                  "Источник",
                  "Квалификация",
                  "Ответственный",
                  "Дата архива",
                  "История",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ deal, client, at }) => (
                <Fragment key={deal.id}>
                  <tr>
                    <td>
                      <button
                        className="textlink"
                        onClick={() => open({ kind: "deals", row: deal })}
                      >
                        {deal.name}
                      </button>
                    </td>
                    <td>{client.name}</td>
                    <td>{deal.source}</td>
                    <td>{deal.qualification || "—"}</td>
                    <td>{people.get(deal.person) || "—"}</td>
                    <td>{at ? fullDate(at) : "—"}</td>
                    <td>
                      <button
                        className="outline"
                        aria-expanded={expanded === deal.id}
                        aria-label={"История сделки " + deal.name}
                        onClick={() =>
                          setExpanded(expanded === deal.id ? "" : deal.id)
                        }
                      >
                        Подробнее <ChevronDown size={14} />
                      </button>
                    </td>
                  </tr>
                  {expanded === deal.id && (
                    <tr>
                      <td colSpan={7}>
                        <ClientArchive
                          client={client}
                          deals={[deal]}
                          db={db}
                          me={me}
                          open={open}
                          demo={demo}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          {archived.length
            ? "По этим условиям сделок не найдено."
            : "Архив пока пуст. В карточке заявки выберите этап «Архив» или нажмите «В архив»."}
        </Empty>
      )}
    </section>
  );
}
function ClientArchive({
  client,
  deals,
  db,
  me,
  open,
  demo,
}: {
  client: Row;
  deals: Row[];
  db: Data;
  me: Viewer;
  open: (edit: Edit) => void;
  demo: boolean;
}) {
  const p = access(me),
    projects = db.projects.filter((pr) => pr.client === client.id);
  const tasks = new Map(db.tasks.map((t) => [t.id, t]));
  const projectIds = new Set(projects.map((pr) => pr.id));
  const logs = db.logs.filter(
    (l) =>
      isActual(l) && projectIds.has(tasks.get(l.task)?.project || l.projectId),
  );
  const events: { at: string; label: string; detail: string }[] = [];
  for (const d of deals) {
    events.push({
      at: d.created,
      label: d.name,
      detail: "Лид создан · " + d.source,
    });
    for (const e of dealHistory(d)) {
      const changes = Object.entries(e.changes)
        .filter(([k, v]) => e.at || v)
        .map(([k, v]) => {
          const value =
            k === "person"
              ? (db.people.find((p) => p.id === v)?.name ??
                (v ? "Назначен" : "Не назначен"))
              : v;
          return (
            (historyFields[k as keyof typeof historyFields] || k) +
            " · " +
            (value ?? "—")
          );
        });
      events.push({
        at: e.at,
        label: d.name,
        detail: changes.join(" / ") + (e.by ? " · " + e.by : ""),
      });
    }
    for (const msg of db.incoming.filter((m) => m.deal === d.id))
      events.push({ at: msg.at, label: msg.source, detail: msg.body });
  }
  for (const pr of projects)
    events.push({ at: pr.created, label: pr.name, detail: "Создан проект" });
  for (const l of logs)
    if (l.day)
      events.push({
        at: l.day,
        label: tasks.get(l.task)?.name || l.taskName || "Работа по проекту",
        detail: [db.people.find((t) => t.id === l.person)?.name, l.hours + " ч"]
          .filter(Boolean)
          .join(" · "),
      });
  events.sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="archive-detail">
      <div className="archive-actions">
        {p.has("clients") && (
          <button
            className="outline"
            onClick={() => open({ kind: "clients", row: client })}
          >
            Карточка клиента
          </button>
        )}
        <strong>
          Фактически отработано по клиенту ·{" "}
          {client.archiveHours ?? hours(logs)} ч
        </strong>
      </div>
      {deals.map((d) => (
        <button
          className="archive-deal"
          key={d.id}
          onClick={() => open({ kind: "deals", row: d })}
        >
          <FileText size={16} />
          <span>
            <strong>{d.name}</strong>
            <small>
              {d.contract || "Договор не указан"} · {money(d.amount)}
            </small>
          </span>
          <Chip value={d.stage} />
        </button>
      ))}
      {projects.length > 0 && (
        <section>
          <h3>Проекты и часы</h3>
          {projects.map((pr) => (
            <div className="archive-project" key={pr.id}>
              {p.has("projects") ? (
                <button
                  className="textlink"
                  onClick={() => open({ kind: "projects", row: pr })}
                >
                  {pr.name}
                </button>
              ) : (
                <span>{pr.name}</span>
              )}
              <span>
                {hours(
                  logs.filter(
                    (l) =>
                      (tasks.get(l.task)?.project || l.projectId) === pr.id,
                  ),
                )}{" "}
                ч
              </span>
            </div>
          ))}
        </section>
      )}
      <Materials
        key={client.id}
        client={client.id}
        demo={demo}
        disabled
        archive
      />
      {events.length > 0 && (
        <section>
          <h3>Хронология</h3>
          {events.map((e, i) => (
            <div className="archive-event" key={i}>
              <small>{e.at ? fullDate(e.at) : "Состояние до обновления"}</small>
              <strong>{e.label}</strong>
              <p>{e.detail}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
