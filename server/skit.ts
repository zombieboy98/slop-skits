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
  ]),
  setup: z.string().trim().min(1).max(72),
  punchline: z.string().trim().min(1).max(72),
});
const label = z.string().trim().min(1).max(80);
export const skit = script.extend({
  reveal: z.enum(["receipt", "rice", "fishball", "phone", "none"]),
  extra: z.array(z.number().int().positive()).max(2),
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
