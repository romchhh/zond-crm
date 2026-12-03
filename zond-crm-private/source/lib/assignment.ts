export function assigneeIds(row?: Record<string, any> | null): string[] {
  if (!row) return [];
  const ids =
    typeof row.assignees === "string"
      ? JSON.parse(row.assignees)
      : row.assignees;
  return [
    ...new Set<string>([...(row.person ? [row.person] : []), ...(ids ?? [])]),
  ];
}
export function canManageTask(row: Record<string, any>, person: string, recipients?: string[]) {
  const crew = assigneeIds(row);
  return crew.includes(person) || (crew.length > 0 && crew.every(id => recipients?.includes(id)));
}
export function isAssigned(row: Record<string, any>, person: string) {
  return assigneeIds(row).includes(person);
}
