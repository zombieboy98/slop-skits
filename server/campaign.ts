import { z } from "zod";
import type { Store } from "./database.ts";
import { skit } from "./skit.ts";
import { day, nextNight } from "./day.ts";
import {
  control,
  direction,
  productionStatus,
  versions,
} from "../packages/core/src/production.ts";
export const state = direction.extend({
  version: z.number().int().positive(),
  auditId: z.number().nullable().default(null),
  paused: z.boolean(),
  date: z.string(),
  nextRun: z.number().nullable().default(null),
  revisions: z.number().int().nonnegative().default(0),
  corrections: z
    .array(z.object({ index: z.number().int(), reason: z.string() }))
    .default([]),
  status: z.string(),
  phase: z.enum(["plan", "write", "review", "publish", "done"]),
  brief: z.string(),
  videos: z.array(skit),
  pending: z.array(
    z.object({ index: z.number(), key: z.string(), job: z.number() }),
  ),
  published: z.number(),
  rejected: z.number(),
  attempts: z.number(),
  retry: z.number(),
  job: z.number().nullable(),
});
export type State = z.infer<typeof state>;
export function fresh(
  input: z.infer<typeof direction>,
  version: number,
): State {
  return {
    ...direction.parse({
      message: input.message,
      count: input.count,
      daily: input.daily,
    }),
    version,
    auditId: null,
    paused: false,
    date: day(),
    nextRun: null,
    revisions: 0,
    corrections: [],
    status: "Waiting for Pip",
    phase: "plan",
    brief: "",
    videos: [],
    pending: [],
    published: 0,
    rejected: 0,
    attempts: 0,
    retry: 0,
    job: null,
  };
}
export function campaignControls(
  db: Store,
  isBusy: () => boolean = () => false,
) {
  const history = async () =>
    versions.parse(
      await db
        .prepare("SELECT * FROM slopskits.directions ORDER BY id DESC")
        .all(),
    );
  const latest = async () =>
    await db
      .prepare(
        "SELECT id,message FROM slopskits.directions ORDER BY id DESC LIMIT 1",
      )
      .get();
  const read = db.prepare("SELECT data FROM slopskits.production WHERE id=1");
  async function load() {
    const raw = (await read.get())?.data;
    return raw ? state.parse(JSON.parse(String(raw))) : null;
  }
  async function save(s: State) {
    await db
      .prepare(
        "INSERT INTO slopskits.production VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(JSON.stringify(s));
  }
  const atomic = async <T>(fn: () => Promise<T>) => await db.atomic(fn);

  async function command(input: unknown) {
    const cmd = control.parse(input);
    await atomic(async () => {
      if (!db.local)
        await db.exec(
          "LOCK TABLE slopskits.production IN SHARE ROW EXCLUSIVE MODE",
        );
      const s = await load();
      if (cmd.action === "save" || cmd.action === "restore") {
        const message =
          cmd.action === "save"
            ? cmd.message
            : (
                await db
                  .prepare(
                    "SELECT message FROM slopskits.directions WHERE id=?",
                  )
                  .get(cmd.version)
              )?.message;
        if (typeof message !== "string") throw Error("Unknown version");
        if (message !== (await latest())?.message)
          await db
            .prepare(
              "INSERT INTO slopskits.directions(message,created,restored) VALUES(?,?,?)",
            )
            .run(
              message,
              Date.now(),
              cmd.action === "restore" ? cmd.version : null,
            );
        return;
      }
      if (cmd.action === "start") {
        const version = await latest();
        if (version?.id !== cmd.version) throw Error("Direction changed");
        if (isBusy() || (s && !s.paused && (s.phase !== "done" || s.daily)))
          throw Error("Pause before replacing");
        if (
          s?.job &&
          (await db
            .prepare(
              "SELECT 1 FROM slopskits.work WHERE id=? AND state='running'",
            )
            .get(s.job))
        )
          throw Error("Wait for the current job");
        if (s)
          for (const id of [s.job, ...s.pending.map((p) => p.job)])
            if (id)
              await db
                .prepare(
                  "UPDATE slopskits.work SET state='interrupted',finished=?,result='Direction replaced' WHERE id=? AND state='queued'",
                )
                .run(Date.now(), id);
        const batch = fresh(
          { ...cmd, message: String(version.message) },
          cmd.version,
        );
        if (cmd.daily) {
          batch.phase = "done";
          batch.nextRun = nextNight();
          batch.status = "Scheduled for 9 PM PHT";
        }
        await save(batch);
      } else {
        if (!s) throw Error();
        s.paused = cmd.action === "pause";
        if (!s.paused) {
          s.retry = 0;
          s.attempts = 0;
        }
        await save(s);
      }
    });
  }
  return {
    history,
    latest,
    load,
    save,
    command,
    status: async () => {
      const s = await load();
      return productionStatus.parse(
        s ? { ...s, complete: s.phase === "done" } : null,
      );
    },
  };
}
