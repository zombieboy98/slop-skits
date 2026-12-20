import { z } from "zod";
export const employee = z
  .string()
  .regex(/^[A-Z][a-z]{1,19}$/)
  .refine((name) => name !== "Pip");
const role = z.enum([
  "Analyst",
  "Researcher",
  "QA",
  "Growth",
  "Editor",
  "Designer",
  "Monetization",
  "Strategist",
  "Operations",
]);
export const roster = z.array(z.object({ name: employee, role }));
const version = z.number().int().positive();
const instructions = z.string().trim().min(1).max(1600);
const reason = z.string().trim().min(1).max(240);
export const hire = z
  .object({ name: employee, role, instructions, reason })
  .nullable();
export const changes = z
  .array(
    z.object({
      agent: employee,
      base: version,
      restore: version.nullable(),
      instructions: instructions.nullable(),
      reason,
    }),
  )
  .max(2);
export type Changes = z.infer<typeof changes>;
export const policies = z.array(
  z.object({
    agent: employee,
    version,
    restored: version.nullable(),
    instructions,
    reason,
    created: z.number(),
  }),
);
export type Policies = z.infer<typeof policies>;
