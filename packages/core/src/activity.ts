import { z } from "zod";
export const priority = z.enum(["High", "Normal", "Low"]);
export const agent = z.string().regex(/^[A-Z][a-z]{1,19}$/);
export type Agent = z.infer<typeof agent>;
export const taskState = z.enum([
  "queued",
  "running",
  "done",
  "failed",
  "interrupted",
  "merged",
]);
export const commitSha = z.string().regex(/^[0-9a-f]{40}$/);
export const tasks = z.array(
  z.object({
    id: z.number().int(),
    agent,
    ruleVersion: z.number().nullable().optional(),
    priority: priority.default("Normal"),
    stage: z.string().nullable(),
    artifact: z.enum(["mp4", "patch", "txt"]).nullable(),
    title: z.string(),
    state: taskState,
    created: z.number(),
    started: z.number().nullable(),
    finished: z.number().nullable(),
    commit: commitSha.nullable().optional(),
    result: z.string().nullable(),
  }),
);
export type Task = z.infer<typeof tasks>[number];
