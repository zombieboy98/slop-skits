import { z } from "zod";
export const impact = z.object({
  current: z.object({
    views: z.number(),
    laughs: z.number(),
    flat: z.number(),
    unclear: z.number(),
    early: z.number(),
    shares: z.number().default(0),
    comments: z.number(),
  }),
});
export type Impact = z.infer<typeof impact>;
