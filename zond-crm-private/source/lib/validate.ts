import { pageIds, type Page } from "./access";
import { firstHour, lastHour } from "./hours";
import { projectLink } from "./materials";
import { z } from "zod";
import { stages, statuses, sources, roles, qualifications } from "./model";
const name = z.string().trim().min(1).max(160),
  note = z.string().trim().max(2000);
const key = z.string().min(1).max(120);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((x) => {
    const d = new Date(x + "T12:00:00Z");
    return Number.isFinite(+d) && d.toISOString().startsWith(x);
  });
const webLink = z
  .string()
  .trim()
  .refine((value) => {
    try {
      projectLink(value);
      return true;
    } catch {
      return false;
    }
  });
export const validators = {
  people: z.object({
    name,
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    role: z.string().trim().min(1).max(80),
    createProjects: z.union([z.literal(0), z.literal(1)]).optional(),
    ganttRoles: z.array(z.string().trim().min(1).max(80)).max(200).nullable().optional(),
    fullTaskView: z.union([z.literal(0), z.literal(1)]).optional(),
    superAdmin: z.union([z.literal(0), z.literal(1)]).optional(),
    tabs: z
      .array(z.enum(pageIds as [Page, ...Page[]]))
      .max(pageIds.length)
      .optional(),
  }),
  clients: z.object({
    name,
    contact: note,
    notes: note,
    contactPerson: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(64).optional(),
    email: z
      .union([z.string().trim().email().max(254), z.literal("")])
      .optional(),
    companyUrl: webLink.optional(),
    projectUrl: webLink.optional(),
  }),
  deals: z.object({
    name,
    client: key,
    stage: z.enum(stages),
    amount: z.number().finite().min(0).max(1e12),
    source: z.enum(sources),
    qualification: z.enum(qualifications),
    reason: note,
    next: note,
    follow: z.union([date, z.literal("")]),
    contract: note,
    person: key.nullable(),
  }),
  projects: z.object({
    name,
    client: z.string().max(120).nullable().optional(),
    card: z.object({
      company: z.string().trim().max(160), contactPerson: z.string().trim().max(160),
      phone: z.string().trim().max(64), email: z.union([z.string().email().max(254), z.literal("")]),
      companyUrl: webLink, projectUrl: webLink, notes: note,
    }).optional(),
    deal: key.nullable(),
    assignees: z.array(key).optional(),
    ganttHidden: z.union([z.literal(0), z.literal(1)]).optional(),
    color: z.number().int().min(0).max(5),
  }),
  tasks: z
    .object({
      name,
      project: key,
      assignees: z.array(key).optional(),
      person: key.nullable(),
      slot: z.number().int().min(firstHour).lt(lastHour).nullable().optional(),
      start: date,
      end: date,
      status: z.enum(statuses),
      plan: z.number().finite().min(0).max(100000),
    })
    .refine(
      (x) =>
        x.start <= x.end &&
        (x.slot == null ||
          (Number.isInteger(x.plan) &&
            x.plan >= 1 &&
            x.plan <= 8 &&
            x.slot + x.plan <= lastHour)),
    ),
  logs: z
    .object({
      task: key,
      person: key,
      day: date,
      hours: z.number().finite().gt(0).max(24),
      startHour: z
        .number()
        .int()
        .min(firstHour)
        .lt(lastHour)
        .nullable()
        .default(null),
      entryType: z.enum(["actual", "plan"]).default("actual"),
    })
    .refine((v) =>
      v.startHour === null
        ? v.entryType === "actual"
        : Number.isInteger(v.hours) &&
          v.hours >= 1 &&
          v.hours <= 8 &&
          v.startHour + v.hours <= lastHour,
    ),
};
