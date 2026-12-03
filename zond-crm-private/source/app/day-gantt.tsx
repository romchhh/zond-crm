"use client";
import { isAssigned } from "@/lib/assignment";
import { useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  FolderPlus,
  Trash2,
  Clock3,
} from "lucide-react";
import {
  type Data,
  type Row,
  dateLabel,
  today,
  offset,
  colors,
} from "@/lib/model";
import { access, type Viewer } from "@/lib/access";
import { slots, firstHour, lastHour, clock, isTaskTime, isActual } from "@/lib/hours";
import { ProjectPicker } from "./project-picker";
import { Avatar, Empty, find } from "./views";
import { type Edit } from "./editor";

export function DayGantt({
  db,
  me,
  open,
  hideProject,
}: {
  hideProject: (project: Row) => Promise<void>;
  db: Data;
  me: Viewer;
  open: (e: Edit) => void;
}) {
  const [day, setDay] = useState(today),
    [selectedPerson, setPerson] = useState(""),
    [selectedProject, setProject] = useState("");
  const [mode, setMode] = useState<"day" | "month">(
    me.preferences?.personal.gantt ?? "day",
  );
  const [removing, setRemoving] = useState(false),
    [removeId, setRemoveId] = useState(""),
    [saving, setSaving] = useState(false),
    [removalError, setRemovalError] = useState("");
  const can = access(me);

  const choices = db.workChoices?.projects.filter(pr => !pr.ganttHidden) || db.projects;
  const project = choices.some((p) => p.id === selectedProject)
    ? selectedProject
    : "";
  const logs = db.logs.filter((l) => l.day === day);
  const taskById = new Map(db.tasks.map((t) => [t.id, t]));
  const projects = new Map(db.projects.map((p) => [p.id, p]));
  const matches = (l: Row) =>
    !project || (taskById.get(l.task)?.project || l.projectId) === project;
  const allowed = db.ganttCrew ? new Set(db.ganttCrew) : null;
  const staff = db.people.filter(member => can.admin ||
    (can.fullTaskView && allowed ? allowed.has(member.id) : member.id === me.id));
  const person = staff.some(m => m.id === selectedPerson) ? selectedPerson : "";
  const team = staff.filter(member => !person || member.id === person);
  const visible = logs.filter(
    (l) => (!person || l.person === person) && matches(l),
  );
  const scheduled = db.tasks.filter(
    (t) =>
      t.slot != null &&
      t.start === day &&
      (!project || t.project === project) &&
      (!person || isAssigned(t, person)),
  );
  const unscheduled = db.tasks.filter(t => t.slot == null && t.start <= day && t.end >= day &&
    (!project || t.project === project) && (!person || isAssigned(t,person)));
  const legacy = visible.filter((l) => l.startHour == null && !isTaskTime(l) && !l.taskRemoved);
  const actual = visible.filter(isActual).reduce((s, l) => s + l.hours, 0),
    planned =
      visible.filter((l) => !isActual(l)).reduce((s, l) => s + l.hours, 0) +
      scheduled.reduce((sum, t) => sum + t.plan, 0);
  function addTask(person: string, hour: number) {
    open({
      kind: "tasks",
      from: "hour",
      defaults: {
        person,
        assignees: [person],
        ...(project ? { project } : {}),
        start: day,
        end: day,
        slot: hour,
        plan: 1,
      },
    });
  }
  function logNames(log: Row) {
    const task = taskById.get(log.task);
    const project = projects.get(task?.project ?? log.projectId);
    return {
      taskName: task?.name || (!log.task.startsWith("~") && log.taskName) || undefined,
      projectName: project?.name || "Не указан",
      color: project?.color ?? 0,
    };
  }
  return (
    <div className="daily">
      <div className="daily-tools">
        <div className="gantt-mode" role="group" aria-label="Масштаб диаграммы">
          <button
            aria-pressed={mode === "month"}
            onClick={() => setMode("month")}
          >
            Месяц
          </button>
          <button aria-pressed={mode === "day"} onClick={() => setMode("day")}>
            День
          </button>
        </div>
        <div className="day-picker">
          <button
            aria-label="Предыдущий период"
            onClick={() =>
              setDay(mode === "day" ? offset(day, -1) : shiftMonth(day, -1))
            }
          >
            <ChevronLeft size={15} />
          </button>
          <label>
            <CalendarDays size={15} />
            <input
              aria-label="Период диаграммы"
              type={mode === "day" ? "date" : "month"}
              value={mode === "day" ? day : day.slice(0, 7)}
              onChange={(e) => {
                if (e.target.value)
                  setDay(e.target.value + (mode === "month" ? "-01" : ""));
              }}
            />
          </label>
          <button
            aria-label="Следующий период"
            onClick={() =>
              setDay(mode === "day" ? offset(day, 1) : shiftMonth(day, 1))
            }
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <button className="lightbtn" onClick={() => setDay(today())}>
          Сегодня
        </button>
        {can.fullTaskView && (
          <select
            aria-label="Фильтр по исполнителю"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          >
            <option value="">Все исполнители</option>
            {staff.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
        <ProjectPicker projects={choices} value={project} onChange={setProject} all label="Фильтр по проекту"/>
        {can.canWrite("projects") && (
          <>
            <button
              className="outline"
              onClick={() => open({ kind: "projects" })}
            >
              <FolderPlus size={15} />
              Создать проект
            </button>
            <button
              className="outline gantt-delete"
              disabled={!db.projects.length}
              onClick={() => {
                setRemoveId(
                  project ||
                    (db.projects.length === 1 ? db.projects[0].id : ""),
                );
                setRemovalError("");
                setRemoving(true);
              }}
            >
              <Trash2 size={15} />
              Удалить проект
            </button>
            {project && (
              <button
                className="outline"
                onClick={() =>
                  open({ kind: "projects", row: projects.get(project) })
                }
              >
                <Pencil size={14} />
                Управление проектом
              </button>
            )}
          </>
        )}
      </div>
      {removing && can.canWrite("projects") && (
        <section
          className="removal-confirm"
          aria-label="Удаление проекта из Ганта"
        >
          <label className="field">
            Какой проект убрать с диаграммы?
            <select
              aria-label="Проект для удаления"
              disabled={saving}
              value={removeId}
              onChange={(e) => setRemoveId(e.target.value)}
            >
              <option value="">Выберите проект</option>
              {db.projects.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.clientName ? pr.clientName + " · " : ""}
                  {pr.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            Карточка клиента, сделка и записанные часы сохранятся. Вернуть
            проект можно в разделе «Проекты».
          </p>
          <button
            className="outline gantt-delete"
            disabled={saving || !projects.has(removeId)}
            onClick={async () => {
              const target = projects.get(removeId);
              if (!target || saving) return;
              setSaving(true);
              setRemovalError("");
              try {
                await hideProject(target);
                setRemoving(false);
                if (project === target.id) setProject("");
              } catch (e) {
                setRemovalError((e as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Сохранение…" : "Удалить из Ганта"}
          </button>{" "}
          <button
            className="lightbtn"
            disabled={saving}
            onClick={() => setRemoving(false)}
          >
            Отмена
          </button>
          {removalError && (
            <p className="error" role="alert">
              {removalError}
            </p>
          )}
        </section>
      )}
      {mode === "month" ? (
        <MonthChart
          db={db}
          day={day}
          person={person}
          project={project}
          open={open}
          canProject={can.canOpen("projects")}
          drill={(d, p) => {
            if (p) setProject(p);
            setDay(d);
            setMode("day");
          }}
        />
      ) : (
        <>
          <div className="hour-scroll">
            <div className="hour-sheet">
              <div className="hour-row hour-labels">
                <span>Исполнитель</span>
                <div>
                  {slots.map((h) => (
                    <span key={h}>{clock(h)}</span>
                  ))}
                  <span className="last-hour">{clock(lastHour)}</span>
                </div>
              </div>
              {team.map((m, i) => {
                const row = logs.filter((l) => l.person === m.id),
                  sum = row
                    .filter((l) => matches(l) && isActual(l))
                    .reduce((s, l) => s + l.hours, 0),
                  editable =
                    can.canCreate("tasks") &&
                    ((!me.preview && can.admin) || m.id === me.id ||
                      (can.canDelegateTasks && db.taskRecipients?.includes(m.id)));
                const bookings = [
                  ...scheduled.filter(t => isAssigned(t,m.id)).map(t => ({
                    kind:"tasks" as const, row:t, start:Number(t.slot), length:Number(t.plan),
                    taskName:t.name, projectName:projects.get(t.project)?.name || "Не указан",
                    color:projects.get(t.project)?.color ?? 0,
                  })),
                  ...row.filter(l => l.startHour != null && !isTaskTime(l) && !l.taskRemoved && matches(l)).map(l => ({
                    kind:"logs" as const, row:l, start:Number(l.startHour), length:Number(l.hours),
                    ...logNames(l),
                  })),
                ].sort((a,b) => a.start - b.start || b.length - a.length);
                const laneEnds: number[] = [];
                const blocks = bookings.map(b => {
                  let lane = laneEnds.findIndex(end => end <= b.start);
                  if (lane < 0) lane = laneEnds.length;
                  laneEnds[lane] = b.start + b.length;
                  return {...b,lane};
                });
                return (
                  <div className="hour-row" key={m.id}>
                    <div className="hour-person">
                      <Avatar name={m.name} color={i} />
                      <span>
                        <strong>{m.name}</strong>
                        <small>{sum} ч · факт</small>
                      </span>
                    </div>
                    <div className="hour-track booking-track" style={{gridTemplateRows:`repeat(${Math.max(1,laneEnds.length)},minmax(min-content,1fr))`}}>
                      {slots.map((h,i) => blocks.some(b => b.start <= h && h < b.start+b.length)
                        ? <span aria-hidden="true" className="occupied-cell" key={h} style={{gridColumn:i+1,gridRow:"1/-1"}}/>
                        : <button key={h} className="hour-cell" disabled={!editable}
                            style={{gridColumn:i+1,gridRow:"1/-1"}}
                            aria-label={m.name + ", добавить задачу на " + clock(h)}
                            onClick={() => addTask(m.id,h)}>{editable && <Plus size={14}/>}</button>)}
                      {blocks.map(b => {
                        const label = [b.taskName && `Задача: ${b.taskName}`, `Проект: ${b.projectName}`,
                          clock(b.start) + "–" + clock(b.start + b.length)].filter(Boolean).join(" · ");
                        return <button key={b.kind + b.row.id}
                        className={"booking " + colors[b.color]}
                        title={label} aria-label={label}
                        onClick={() => {
                          const task = b.kind === "logs" ? taskById.get(b.row.task) : b.row;
                          open(task ? {kind:"tasks",row:task,defaults:{person:m.id}} : {kind:"logs",row:b.row});
                        }}
                        style={{gridColumn:`${b.start-firstHour+1} / span ${b.length}`,gridRow:b.lane+1}}>
                        {b.taskName && <span className="booking-field">
                          <small>Задача</small><strong>{b.taskName}</strong>
                        </span>}
                        <span className="booking-field">
                          <small>Проект</small><span>{b.projectName}</span>
                        </span>
                      </button>;
                      })}
                    </div>
                  </div>
                );
              })}
              {!team.length && (
                <Empty>
                  Для этого дня нет исполнителей в выбранном представлении.
                </Empty>
              )}
            </div>
          </div>
          <div className="daily-footer">
            <span>
              <i />
              Факт <b>{actual} ч</b>
            </span>
            <span>
              <i />
              План <b>{planned} ч</b>
            </span>
            <small>
              {dateLabel(day, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </small>
          </div>
          {!!unscheduled.length && <div className="legacy"><h3>Задачи без времени начала</h3>{unscheduled.map(t =>
            <button key={t.id} onClick={() => open({kind:"tasks",row:t})}>{t.name}</button>)}</div>}
          {legacy.length > 0 && (
            <div className="legacy">
              <h3>
                <Clock3 size={15} />
                Без времени начала
              </h3>
              {legacy.map((l) => (
                <button
                  key={l.id}
                  onClick={() => open({ kind: "logs", row: l })}
                >
                  <span>
                    {find(db.people, l.person)?.name} · {logNames(l).taskName || logNames(l).projectName}
                  </span>
                  <b>{l.hours} ч</b>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
function shiftMonth(day: string, step: number) {
  const date = new Date(day.slice(0, 7) + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 10);
}
function MonthChart({
  db,
  day,
  person,
  project,
  open,
  drill,
  canProject,
}: {
  db: Data;
  day: string;
  person: string;
  project: string;
  canProject: boolean;
  open: (e: Edit) => void;
  drill: (d: string, p?: string) => void;
}) {
  const first = day.slice(0, 7) + "-01",
    last = offset(shiftMonth(day, 1), -1);
  const dates = Array.from({ length: Number(last.slice(-2)) }, (_, i) =>
    offset(first, i),
  );
  const timeline = {
    gridTemplateColumns: "repeat(" + dates.length + ",minmax(27px,1fr))",
  };
  const current = today(),
    rows = db.projects.filter((p) => !project || p.id === project);
  const taskProjects = new Map(db.tasks.map((t) => [t.id, t.project]));
  return (
    <div className="month-scroll">
      <div className="month-sheet">
        <div className="month-row month-dates">
          <strong>Проект / задача</strong>
          <div className="month-grid" style={timeline}>
            {dates.map((d) => (
              <button
                key={d}
                className={d === current ? "current" : ""}
                aria-label={"Открыть день " + d}
                onClick={() => drill(d)}
              >
                {Number(d.slice(-2))}
              </button>
            ))}
          </div>
        </div>
        {rows.map((p) => {
          const tasks = db.tasks.filter(
            (t) =>
              t.project === p.id &&
              (!person || isAssigned(t, person)) &&
              t.start <= last &&
              t.end >= first,
          );
          const logs = db.logs.filter(
            (l) =>
              (l.projectId || taskProjects.get(l.task)) === p.id &&
              (!person || l.person === person) &&
              isActual(l),
          );
          if (
            person &&
            !isAssigned(p, person) &&
            !tasks.length &&
            !logs.some((l) => l.day >= first && l.day <= last)
          )
            return null;
          return (
            <section key={p.id}>
              <div className="month-row month-project">
                <div>
                  {canProject ? (
                    <button
                      className="textlink"
                      onClick={() => open({ kind: "projects", row: p })}
                    >
                      {p.name}
                    </button>
                  ) : (
                    p.name
                  )}
                </div>
                <div className="month-grid" style={timeline}>
                  {dates.map((d) => {
                    const hours = logs
                      .filter((l) => l.day === d)
                      .reduce((n, l) => n + l.hours, 0);
                    return (
                      <button
                        key={d}
                        aria-label={p.name + " · " + d + " · " + hours + " ч"}
                        className={hours ? "has-hours" : ""}
                        onClick={() => drill(d, p.id)}
                      >
                        {hours ? hours + "ч" : "·"}
                      </button>
                    );
                  })}
                </div>
              </div>
              {tasks.map((t) => {
                const start = t.start < first ? 1 : Number(t.start.slice(-2)),
                  end = t.end > last ? dates.length : Number(t.end.slice(-2));
                return (
                  <div className="month-row month-task" key={t.id}>
                    <button
                      className="textlink"
                      onClick={() => open({ kind: "tasks", row: t })}
                    >
                      {t.name}
                    </button>
                    <div className="month-grid" style={timeline}>
                      <button
                        title={
                          t.name +
                          " · " +
                          t.plan +
                          " ч · до " +
                          dateLabel(t.end)
                        }
                        className={"plan-task " + colors[p.color || 0]}
                        style={{ gridColumn: start + " / " + (end + 1) }}
                        onClick={() => open({ kind: "tasks", row: t })}
                      >
                        {t.plan} ч · {t.name}
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })}
        {!rows.length && <Empty>Нет проектов на диаграмме.</Empty>}
      </div>
    </div>
  );
}
