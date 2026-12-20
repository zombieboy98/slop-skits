import { z } from "zod";
import type { Store } from "./database.ts";
const count = z.number().int().nonnegative();
const completed = z.object({
  type: z.literal("turn.completed"),
  usage: z.object({
    input_tokens: count,
    output_tokens: count,
    cached_input_tokens: count.default(0),
  }),
});
export function meter(db: Store) {
  db.fixture(
    "CREATE TABLE IF NOT EXISTS studio_tokens(day TEXT PRIMARY KEY,inputs INTEGER,outputs INTEGER,cached INTEGER)",
  );
  const record = db.prepare(
    "INSERT INTO slopskits.studio_tokens VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET inputs=studio_tokens.inputs+excluded.inputs,outputs=studio_tokens.outputs+excluded.outputs,cached=studio_tokens.cached+excluded.cached",
  );
  return {
    async record(day: string, line: string) {
      if (!line.includes("turn.completed")) return;
      try {
        const event = completed.safeParse(JSON.parse(line));
        if (!event.success) return;
        const u = event.data.usage;
        await record.run(
          day,
          u.input_tokens,
          u.output_tokens,
          u.cached_input_tokens,
        );
      } catch {
        /* Telemetry failures must not interrupt workers. */
      }
    },
    async total(day: string) {
      const row = await db
        .prepare(
          "SELECT inputs+outputs AS total FROM slopskits.studio_tokens WHERE day=?",
        )
        .get(day);
      return Number(row?.total ?? 0);
    },
  };
}
