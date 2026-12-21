import { z } from "zod";
import { strip } from "./comic.ts";
export const tabs = z.enum(["Hot", "Trending", "Fresh"]);
export type Tab = z.infer<typeof tabs>;
const id = z.string().regex(/^comic-(?:baon|[a-f0-9-]{36})$/);
const label = z.string().trim().min(1).max(60);
export const reactions = [
  { id: "laugh", emoji: "😂", label: "Nakakatawa" },
  { id: "flat", emoji: "😐", label: "Di nakakatawa" },
  { id: "unclear", emoji: "🤔", label: "Di ko gets" },
] as const;
export const reaction = z.enum(["laugh", "flat", "unclear"]);
export const publicClip = strip.extend({
  id,
  category: label,
  art: z.url().startsWith("https://").nullable(),
  published: z.number(),
  laughs: z.number(),
  flat: z.number(),
  unclear: z.number(),
  exposed: z.number(),
  recent: z.number(),
});
export type Clip = z.infer<typeof publicClip>;
export const review = z
  .object({
    id,
    title: label,
    category: label,
    niche: strip.shape.niche,
    tags: z.string().max(250),
    note: z.string().max(2000),
    rating: z.enum(["hot", "not"]).nullable(),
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
  shares: z.number(),
  copies: z.number(),
  comments: z.array(z.object({ message: z.string(), created: z.number() })),
});
export type Report = z.infer<typeof report>;
const exposure = z.object({ id, tab: tabs, exposure: z.uuid() });
export const event = z.discriminatedUnion("type", [
  exposure
    .extend({
      type: z.literal("dwell"),
      milliseconds: z.number().int().positive().max(3600000),
      reason: z.enum(["skip", "hidden", "exit", "tab"]),
    })
    .strict(),
  exposure.extend({ type: z.enum(["share", "copy"]) }).strict(),
  z
    .object({ type: z.literal("vote"), id, value: reaction.nullable() })
    .strict(),
  z
    .object({
      type: z.literal("comment"),
      id,
      message: z.string().trim().min(1).max(600),
    })
    .strict(),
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
