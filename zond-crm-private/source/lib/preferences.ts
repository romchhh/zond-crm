import type { Page } from "./access";
export type PersonalPreferences = {
  accent: string;
  density: "comfortable" | "compact";
  home: Page | "";
  gantt: "day" | "month";
  rev: number;
};
export type CompanyPreferences = {
  name: string;
  accent: string;
  sidebar: "graphite" | "navy" | "forest";
  rev: number;
};
export type Preferences = {
  personal: PersonalPreferences;
  company: CompanyPreferences;
};
export const defaults: Preferences = {
  personal: {
    accent: "",
    density: "comfortable",
    home: "",
    gantt: "day",
    rev: 0,
  },
  company: {
    name: "ZOND Agency",
    accent: "#fb713e",
    sidebar: "graphite",
    rev: 0,
  },
};
export const sidebarColors = {
  graphite: "#20211f",
  navy: "#172c42",
  forest: "#203a32",
};
export function accentInk(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#131313" : "#ffffff";
}
