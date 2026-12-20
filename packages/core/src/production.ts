import { z } from "zod";
export const direction = z
  .object({
    message: z.string().trim().min(1).max(2000),
    count: z.number().int().min(1).max(20),
    daily: z.boolean(),
  })
  .strict();
export const control = z.discriminatedUnion("action", [
  direction.omit({ message: true }).extend({
    action: z.literal("start"),
    version: z.number().int().positive(),
  }),
  z
    .object({ action: z.literal("save"), message: direction.shape.message })
    .strict(),
  z
    .object({
      action: z.literal("restore"),
      version: z.number().int().positive(),
    })
    .strict(),
  z.object({ action: z.enum(["pause", "resume"]) }).strict(),
]);
export const productionStatus = direction
  .extend({
    nextRun: z.number().nullable().default(null),
    complete: z.boolean(),
    paused: z.boolean(),
    status: z.string(),
    published: z.number(),
    rejected: z.number(),
  })
  .strip()
  .nullable();
export type ProductionStatus = z.infer<typeof productionStatus>;

export const versions = z.array(
  z.object({
    id: z.number(),
    message: z.string(),
    created: z.number(),
    restored: z.number().nullable(),
  }),
);
export type Versions = z.infer<typeof versions>;
