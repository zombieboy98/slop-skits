import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
const count = z.number().int().nonnegative();
const completed = z.object({
  type: z.literal("turn.completed"),
  usage: z.object({
    input_tokens: count,
    output_tokens: count,
    cached_input_tokens: count.default(0),
  }),
});
export function meter(db: DatabaseSync) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS studio_tokens(day TEXT PRIMARY KEY,inputs INTEGER,outputs INTEGER,cached INTEGER)",
  );
  const record = db.prepare(
    "INSERT INTO studio_tokens VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET inputs=inputs+excluded.inputs,outputs=outputs+excluded.outputs,cached=cached+excluded.cached",
  );
  return {
    record(day: string, line: string) {
      if (!line.includes("turn.completed")) return;
      try {
        const event = completed.safeParse(JSON.parse(line));
        if (!event.success) return;
        const u = event.data.usage;
        record.run(day, u.input_tokens, u.output_tokens, u.cached_input_tokens);
      } catch {
        /* Telemetry failures must not interrupt workers. */
      }
    },
    total(day: string) {
      const row = db
        .prepare(
          "SELECT inputs+outputs AS total FROM studio_tokens WHERE day=?",
        )
        .get(day);
      return Number(row?.total ?? 0);
    },
  };
}
