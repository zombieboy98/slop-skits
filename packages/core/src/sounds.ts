import { z } from "zod";
const label = z.string().trim().min(1).max(80);
export const sound = z.object({
  line: z.string().trim().min(1).max(240),
  source: z.url({ protocol: /^https?$/ }).max(1500),
  language: label,
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  category: label,
  niche: label,
});
export const recording = sound.extend({
  id: z.number().int(),
  seconds: z.number(),
  uses: z.number(),
});
export type Recording = z.infer<typeof recording>;
