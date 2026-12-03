import { pageIds, type Page } from "./access";

const paths: Record<Page, string> = {
  overview: "/overview",
  inbox: "/inbox",
  deals: "/deals",
  clients: "/clients",
  projects: "/projects",
  tasks: "/tasks",
  time: "/time",
  team: "/team",
  channels: "/channels",
};

export function pathFor(page: Page, archive = false): string {
  if (page === "deals" && archive) return "/deals/archive";
  return paths[page];
}

export function routeFromPath(pathname: string): { page: Page; archive: boolean } | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/index.html") return null;
  if (path === "/deals/archive") return { page: "deals", archive: true };
  const hit = pageIds.find((id) => paths[id] === path);
  return hit ? { page: hit, archive: false } : null;
}

export function syncRoute(page: Page, archive = false, replace = false): void {
  const next = pathFor(page, archive);
  if (window.location.pathname === next) return;
  const fn = replace ? "replaceState" : "pushState";
  window.history[fn]({ page, archive }, "", next);
}
