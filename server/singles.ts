import type { Store } from "./database.ts";
import { skit, type Skit } from "./workers/editorial.ts";
import { validTiming, sounds } from "./sounds.ts";

export function singles(db: Store) {
  db.fixture(`CREATE TABLE IF NOT EXISTS single_releases(
 source INTEGER PRIMARY KEY REFERENCES work(id),version INTEGER NOT NULL REFERENCES directions(id),
 video TEXT NOT NULL,data TEXT, complete INTEGER NOT NULL DEFAULT 0,retry INTEGER NOT NULL DEFAULT 0)`);
  return {
    async submit(source: number, video: Skit, version: number) {
      const clip = skit.parse(video);
      if (!validTiming(clip, await sounds(db).list()))
        throw Error("Missing or overlapping recordings");
      await db
        .prepare(
          "INSERT INTO slopskits.single_releases(source,version,video) VALUES(?,?,?)",
        )
        .run(source, version, JSON.stringify(clip));
    },
    async next() {
      const row = await db
        .prepare(
          `SELECT s.*,w.title,r.brief,d.message FROM slopskits.single_releases s JOIN slopskits.work w ON w.id=s.source
   JOIN slopskits.runs r ON r.id=s.source JOIN slopskits.directions d ON d.id=s.version
   WHERE w.state='done' AND s.complete=0 AND s.retry<=? ORDER BY s.source LIMIT 1`,
        )
        .get(Date.now());
      if (!row) return;
      return {
        source: Number(row.source),
        message: String(row.message),
        version: Number(row.version),
        video: skit.parse(JSON.parse(String(row.video))),
        brief: [row.title, row.brief].join("\n"),
        data: row.data,
      };
    },
    async save(source: number, batch: { phase: string; retry: number }) {
      await db
        .prepare(
          "UPDATE slopskits.single_releases SET data=?,complete=?,retry=? WHERE source=?",
        )
        .run(
          JSON.stringify(batch),
          Number(batch.phase === "done"),
          batch.retry,
          source,
        );
    },
  };
}
