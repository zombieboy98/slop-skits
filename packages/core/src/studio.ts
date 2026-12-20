import { z } from "zod";
export const experiment = z.enum([
  "Shorter setups",
  "Clearer punchlines",
  "Different setting",
  "More audience favorites",
  "Explore a new theme",
  "Baseline test",
]);
export const influence = z.enum([
  "Viewer comments",
  "Early skips",
  "Completions",
  "Ratings",
  "No clear signal",
]);
export const totals = z.object({
  views: z.number(),
  laughs: z.number().default(0),
  flat: z.number().default(0),
  unclear: z.number().default(0),
  hot: z.number(),
  negative: z.number(),
  early: z.number(),
  completed: z.number(),
  comments: z.number(),
});
export const decision = totals.extend({
  created: z.number(),
  experiment,
  influence,
  published: z.number(),
  approved: z.number().nullable(),
});
export const impact = z.object({
  current: totals,
  decisions: z.array(decision),
});
export type Impact = z.infer<typeof impact>;
