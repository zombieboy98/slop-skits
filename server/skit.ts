import { z } from "zod";
export const script = z.object({
  scene: z.enum([
    "orbit",
    "deep",
    "store",
    "call",
    "news",
    "jeepney",
    "court",
    "karaoke",
    "office",
    "beach",
    "location",
  ]),
  setup: z.string().trim().min(1).max(72),
  punchline: z.string().trim().min(1).max(72),
});
const label = z.string().trim().min(1).max(80);
export const skit = script.extend({
  reveal: z.enum(["receipt", "rice", "fishball", "phone", "none"]),
  extra: z.array(z.number().int().positive()).max(6),
  performance: z
    .object({
      beats: z
        .array(
          z.object({
            speaker: z.number().int().min(-1).max(1),
            pauseMs: z.number().int().min(0).max(1200),
          }),
        )
        .min(1)
        .max(7),
      payoff: z.number().positive().max(30),
      effect: z.enum(["none", "ding", "pop", "thud"]),
      set: z
        .object({
          name: z.string().max(22),
          place: z.enum(["counter", "home", "street"]),
          time: z.enum(["day", "sunset", "night"]),
        })
        .optional(),
      looks: z.tuple([
        z.number().int().min(0).max(3),
        z.number().int().min(0).max(3),
      ]),
    })
    .optional(),
  audioId: z.number().int().positive(),
  seconds: z.number().int().min(10).max(30),
  country: z.string().regex(/^[A-Z]{2}$/),
  outfit: z.enum(["jersey", "pambahay"]),
  palette: z.enum(["mango", "ube", "pandan", "coral"]),
  title: label,
  category: label,
  niche: label,
  tags: z.string().trim().min(1).max(250),
});
export type Skit = z.infer<typeof skit>;

export function payoffAt(seconds: number) {
  return Math.round(seconds * 0.4);
}
