import rules from "./gantt-roles.json";
const excluded = new RegExp(rules.exclude, "iu");
const designer = new RegExp(rules.designer, "iu");
const director = new RegExp(rules.director, "iu");
function normalized(role: string) {
  return role.trim().replace(/[‑–—]/g, "-");
}
export const isArtDirector = (role: string) => director.test(normalized(role));
export const productionRole = (role: string) => !excluded.test(normalized(role));
export const isDesigner = (role: string) => designer.test(normalized(role));
