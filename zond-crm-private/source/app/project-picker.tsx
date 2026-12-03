"use client";
import { useId, useState } from "react";
import { ChevronDown, Check, Search } from "lucide-react";

type Choice = { id: string; name?: string; company?: string; clientName?: string };
export function matchingProjects<T extends Choice>(projects: T[], text: string) {
  const query = text.trim().toLocaleLowerCase();
  return projects.filter(p => [p.name, p.company, p.clientName].some(s => s?.toLocaleLowerCase().includes(query)));
}

export function ProjectPicker({projects, value, onChange, disabled, label = "Проект", all = false}: {
  projects: Choice[]; value: string; onChange: (id: string) => void; disabled?: boolean; label?: string; all?: boolean;
}) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId(), selected = projects.find(p => p.id === value);
  const matches = query.trim() ? matchingProjects(projects,query) : projects.slice(0,10);
  function choose(id: string) { onChange(id); setOpen(false); setQuery(""); }
  return <div className="project-picker" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }} onKeyDown={e => {
    if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); e.currentTarget.querySelector("button")?.focus(); }
  }}>
    <button type="button" className="project-trigger" aria-expanded={open} aria-controls={id} disabled={disabled}
      aria-label={label + " · " + (selected?.name || (all ? "Все проекты" : "Выберите проект"))}
      onClick={() => { setQuery(""); setOpen(!open); }}>
      <span>{selected?.name || (all ? "Все проекты" : "Выберите проект")}</span><ChevronDown size={15}/>
    </button>
    {open && <div className="project-options" id={id}>
      <label className="project-search"><Search size={15}/><input autoFocus type="search" aria-label="Поиск проекта" placeholder="Название проекта или компании" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if(e.key === "Enter") {e.preventDefault(); if(matches.length===1) choose(matches[0].id);}
        if(e.key === "ArrowDown"){e.preventDefault(); e.currentTarget.closest(".project-options")?.querySelector("button")?.focus();}
      }}/></label>
      {!query && <small>Последние проекты</small>}
      {all && <button type="button" onClick={() => choose("")}>Все проекты</button>}
      {matches.map(p => <button type="button" key={p.id} onClick={() => choose(p.id)}>
        <span>{p.name}{p.company && p.company !== p.name && <small>{p.company}</small>}</span>{value === p.id && <Check size={15}/>}
      </button>)}
      {!matches.length && <p>Проекты не найдены</p>}
    </div>}
  </div>;
}
