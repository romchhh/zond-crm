"use client";
import { useState } from "react";
import { BriefcaseBusiness, CheckCheck, Clock3 } from "lucide-react";
import { dateLabel, type Data } from "@/lib/model";
import { isActual } from "@/lib/hours";
import { Avatar, Empty } from "./views";

const formatHours = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 3});
type DayRow = { day: string; person: string; project: string; hours: number };
type StaffTotal = { hours: number; projects: Set<string>; completed: Set<string> };
const emptyTotal = (): StaffTotal => ({ hours: 0, projects: new Set(), completed: new Set() });

function monthBounds(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) return ["", ""];
  const last = new Date(month + "-01T12:00:00Z");
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return [month + "-01", last.toISOString().slice(0, 10)];
}

export function TimeReport({db, today}: {db: Data; today: string}) {
  const [mode, setMode] = useState<"month" | "range">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [range, setRange] = useState(() => monthBounds(month));
  const [person, setPerson] = useState("");
  const [project, setProject] = useState("");
  const [from,to] = mode === "month" ? monthBounds(month) : range;
  const valid = Boolean(from && to && from <= to);
  const inPeriod = (day: string) => valid && day >= from && day <= to;
  const roster = db.ganttCrew ? new Set(db.ganttCrew) : null;
  const people = db.people.filter(member => !roster || roster.has(member.id))
    .sort((a,b) => a.name.localeCompare(b.name,"ru"));
  const personNames = new Map(people.map(member => [member.id,member.name]));
  const logs = db.logs.filter(l => isActual(l) && !l.taskRemoved && (!roster || roster.has(l.person)));
  const completions = db.completions || [];
  const visibleProjects = new Set([...logs.map(l => l.projectId), ...completions.map(c => c.project),
    ...db.tasks.map(t => t.project)]);
  const projects = db.projects.filter(pr => !roster || visibleProjects.has(pr.id))
    .sort((a,b) => a.name.localeCompare(b.name,"ru"));
  const projectNames = new Map(projects.map(pr => [pr.id,pr.name]));
  const byPerson = new Map(people.filter(m => !person || m.id === person).map(m => [m.id,emptyTotal()]));
  const team = emptyTotal();
  const entries = new Map<string,DayRow>();
  for (const log of logs) {
    if (!inPeriod(log.day) || (person && log.person !== person) || (project && log.projectId !== project)) continue;
    const staff = byPerson.get(log.person);
    if (!staff) continue;
    team.hours += log.hours;
    staff.hours += log.hours;
    team.projects.add(log.projectId);
    staff.projects.add(log.projectId);
    const key = JSON.stringify([log.day,log.person,log.projectId]);
    const row = entries.get(key);
    if (row) row.hours += log.hours;
    else entries.set(key,{day:log.day, person:log.person, project:log.projectId, hours:log.hours});
  }
  for (const c of completions) {
    if (!inPeriod(c.day) || (person && c.person !== person) || (project && c.project !== project)) continue;
    team.completed.add(c.project);
    if (c.person) byPerson.get(c.person)?.completed.add(c.project);
  }
  const details = [...entries.values()].sort((a,b) => b.day.localeCompare(a.day) ||
    (projectNames.get(a.project) || "").localeCompare(projectNames.get(b.project) || "","ru") ||
    (personNames.get(a.person) || "").localeCompare(personNames.get(b.person) || "","ru"));

  return <div className="time-report">
    <section className="panel time-filters" aria-label="Фильтры учёта времени">
      <div className="time-period">
        <div className="gantt-mode" role="group" aria-label="Вид периода">
          <button aria-pressed={mode === "month"} onClick={() => setMode("month")}>Месяц</button>
          <button aria-pressed={mode === "range"} onClick={() => {
            if (mode === "month" && month) setRange(monthBounds(month));
            setMode("range");
          }}>Период</button>
        </div>
        {mode === "month" ? <label>Месяц отчёта<input type="month" value={month}
          onChange={e => setMonth(e.target.value)}/></label> : <>
          <label>С даты<input type="date" value={range[0]} max={range[1] || undefined}
            onChange={e => setRange([e.target.value,range[1]])}/></label>
          <label>По дату<input type="date" value={range[1]} min={range[0] || undefined}
            onChange={e => setRange([range[0],e.target.value])}/></label>
        </>}
      </div>
      <label>Сотрудник<select value={person} onChange={e => setPerson(e.target.value)}>
        <option value="">Все доступные</option>
        {people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <label>Проект<select value={project} onChange={e => setProject(e.target.value)}>
        <option value="">Все проекты</option>
        {projects.map(pr => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
      </select></label>
    </section>
    {!valid ? <div role="status" className="error">{from && to ? "Дата начала позже даты окончания." : "Выберите даты отчёта."}</div> : <>
      <div className="time-kpis" aria-live="polite">
        <div className="panel"><span><Clock3 size={18}/>Отработано</span><strong>{formatHours.format(team.hours)} ч</strong></div>
        <div className="panel"><span><BriefcaseBusiness size={18}/>Проектов с часами</span><strong>{team.projects.size}</strong></div>
        <div className="panel"><span><CheckCheck size={18}/>Завершено проектов</span><strong>{team.completed.size}</strong></div>
      </div>
      <section className="panel">
        <h2>По сотрудникам</h2>
        <div className="tablewrap"><table aria-label="Итоги по сотрудникам">
          <thead><tr><th>Сотрудник</th><th>Отработано</th><th>Проектов с часами</th><th>Завершено проектов</th></tr></thead>
          <tbody>{[...byPerson].sort((a,b) => b[1].hours-a[1].hours).map(([id,total],i) =>
            <tr key={id}><td><span className="time-person"><Avatar name={personNames.get(id)} color={i}/>{personNames.get(id)}</span></td>
              <td>{formatHours.format(total.hours)} ч</td><td>{total.projects.size}</td><td>{total.completed.size}</td></tr>)}</tbody>
        </table></div>
        {!byPerson.size && <Empty>Нет доступных сотрудников.</Empty>}
        <p className="time-caption">Проект завершён, когда все его задачи отмечены «Готово». Совместный проект учитывается один раз в итоге команды.</p>
      </section>
      <section className="panel"><h2>Часы по датам и проектам</h2>
        {details.length ? <div className="tablewrap"><table aria-label="Часы по датам и проектам">
          <thead><tr><th>Дата</th><th>Проект</th><th>Сотрудник</th><th>Отработано</th></tr></thead>
          <tbody>{details.map(row => <tr key={JSON.stringify([row.day,row.project,row.person])}>
            <td>{dateLabel(row.day,{day:"numeric",month:"short",year:"numeric"})}</td>
            <td>{projectNames.get(row.project) || "—"}</td><td>{personNames.get(row.person)}</td>
            <td>{formatHours.format(row.hours)} ч</td></tr>)}</tbody>
        </table></div> : <Empty>За выбранный период по этим фильтрам часов нет.</Empty>}
      </section>
    </>}
  </div>;
}
