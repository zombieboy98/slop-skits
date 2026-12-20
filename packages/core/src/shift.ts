import { z } from "zod";
export const allowance = z.object({
  usedPercent: z.number().min(0).max(100),
  windowDurationMins: z.literal(300),
  resetsAt: z.number().int().positive().nullable(),
});
export type Allowance = z.infer<typeof allowance>;
export function shiftTime(used: number) {
  const minutes = 540 + Math.round((480 * used) / 100);
  const hour = Math.floor(minutes / 60);
  return (
    String(hour % 12 || 12).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0") +
    (hour >= 12 ? " PM" : " AM")
  );
}
