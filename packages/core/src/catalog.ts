import { z } from "zod";
export const tabs = z.enum(["Hot", "Trending", "Fresh"]);
export type Tab = z.infer<typeof tabs>;
const id = z.string().regex(/^(orbit|deep|reel-[1-9]\d*)$/);
const label = z.string().trim().min(1).max(80);
export const verdict = z.enum(["hot", "not"]);
export const reactions = [
  { id: "laugh", emoji: "😂", label: "Nakakatawa" },
  { id: "flat", emoji: "😐", label: "Di nakakatawa" },
  { id: "unclear", emoji: "🤔", label: "Di ko gets" },
] as const;
export const reaction = z.enum(["laugh", "flat", "unclear"]);
export const publicClip = z.object({
  id,
  title: label,
  category: label,
  niche: label,
  setup: z.string(),
  payoff: z.string(),
  duration: z.number(),
  published: z.number(),
  laughs: z.number(),
  flat: z.number(),
  unclear: z.number(),
  exposed: z.number(),
  hot: z.number(),
  negative: z.number(),
  recent: z.number(),
});
export type Clip = z.infer<typeof publicClip>;
export const review = z
  .object({
    id,
    title: label,
    category: label,
    niche: label,
    tags: z.string().trim().max(250),
    note: z.string().trim().max(2000),
    rating: verdict.nullable(),
    visible: z.boolean(),
  })
  .strict();
export type Review = z.infer<typeof review>;
export const report = publicClip.extend({
  ...review.shape,
  views: z.number(),
  viewers: z.number(),
  average: z.number(),
  early: z.number(),
  completion: z.number(),
  reach: z.number(),
  loops: z.number(),
  skipAt: z.number().nullable(),
  payoffAt: z.number(),
  comments: z.array(z.object({ message: z.string(), created: z.number() })),
});
export type Report = z.infer<typeof report>;
export const comicId = "comic-baon";
export const pilotId = z.union([id, z.literal(comicId)]);
export const event = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("dwell"),
      id: pilotId,
      tab: tabs,
      exposure: z.uuid(),
      milliseconds: z.number().int().positive().max(3600000),
      reason: z.enum(["skip", "hidden", "exit", "tab"]),
    })
    .strict(),
  z
    .object({
      type: z.enum(["share", "copy"]),
      id: pilotId,
      tab: tabs,
      exposure: z.uuid(),
    })
    .strict(),
  z.object({
    type: z.literal("vote"),
    tab: tabs.optional(),
    id: pilotId,
    value: z.union([verdict, reaction]).nullable(),
  }),
  z.object({
    type: z.literal("comment"),
    id,
    message: z.string().trim().min(1).max(600),
  }),
  z.object({
    type: z.literal("view"),
    id,
    exposure: z.uuid(),
    tab: tabs,
    watched: z.number().int().positive().max(3600000),
    position: z.number().int().nonnegative().max(3600000),
    loops: z.number().int().min(0).max(1000),
    reason: z.enum(["skip", "hidden", "exit", "tab"]),
  }),
]);
export type FeedEvent = z.infer<typeof event>;
export function rank(list: Clip[], tab: Tab) {
  const score = (c: Clip) =>
    tab === "Fresh"
      ? c.published
      : tab === "Trending"
        ? c.recent
        : c.exposed >= 5
          ? c.laughs / c.exposed
          : 0;
  return [...list].sort(
    (a, b) =>
      score(b) - score(a) ||
      b.published - a.published ||
      a.id.localeCompare(b.id),
  );
}
