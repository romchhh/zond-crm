export const maxFileBytes = 50 * 1024 * 1024;
export type ClientFile = {
  id: string;
  name: string;
  client?: string;
  size: number;
  created: string;
};
export type ClientMaterials = { projectUrl: string; files: ClientFile[] };
export function projectLink(input: string) {
  const value = input.trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    if (
      value.length <= 2048 &&
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return value;
  } catch {}
  throw new Error(
    "Введите ссылку на проект, начинающуюся с https:// или http://.",
  );
}
