import { changes, employee, hire } from "./policies.ts";
import { priority } from "./activity.ts";
import { z } from "zod";
export const submission = z
  .object({ message: z.string().trim().min(1).max(2000) })
  .strict();
export const mergeIds = z
  .array(z.number().int().positive())
  .max(12)
  .default([]);
const proposal = z.object({
  mergeIds,
  priority: priority.default("Normal"),
  owner: employee,
  title: z.string().min(1).max(300),
});
export const response = z.object({
  hire: hire.default(null),
  ruleChanges: changes.default([]),
  question: z.string().max(700),
  choices: z.array(z.string().trim().min(1).max(250)).max(3).default([]),
  brief: z.string().max(3000),
  plan: z.array(proposal).max(6),
});
export type ResponsePlan = z.infer<typeof response>;
export const discussion = z.object({
  turns: z.array(z.object({ question: z.string(), answer: z.string() })),
  reply: response,
  source: z.enum(["local", "codex"]),
  approved: z.boolean(),
  pending: z.number().nullable(),
});
export type Discussion = z.infer<typeof discussion>;
export const action = z
  .object({
    id: z.number().int(),
    revision: z.number().int(),
    answer: submission.shape.message.optional(),
    approve: z.literal(true).optional(),
  })
  .strict()
  .refine((v) => !!v.answer !== !!v.approve);
export const inbox = z.array(
  z.object({
    id: z.number().int(),
    message: z.string(),
    created: z.number(),
    revision: z.number(),
    thread: discussion,
  }),
);
export type Inbox = z.infer<typeof inbox>;
