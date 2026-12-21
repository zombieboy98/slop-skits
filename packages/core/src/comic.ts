import { z } from "zod";
export const strip = z.object({
  title: z.string().trim().min(1).max(60),
  niche: z.string().trim().min(1).max(50),
  panels: z
    .array(
      z.object({
        line: z.string().trim().min(1).max(36),
        description: z.string().trim().min(3).max(180),
      }),
    )
    .length(4),
});
export type Strip = z.infer<typeof strip>;
export const baon: Strip = {
  title: "Baon reveal",
  niche: "Lunch break",
  panels: [
    {
      line: "Ma, anong baon ko?",
      description: "A schoolboy calls out in the kitchen.",
    },
    {
      line: "Nasa freezer, anak!",
      description: "His mother points to the freezer.",
    },
    { line: "Wow, ice cream!", description: "He hugs a purple ice cream tub." },
    {
      line: "Tilapia flavor?!",
      description: "He lifts the lid and finds a whole fish staring back.",
    },
  ],
};
