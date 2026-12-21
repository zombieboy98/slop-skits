import { payoffAt } from "./skit.ts";
import { objectKey } from "./assets.ts";
import { database } from "./database.ts";
import { existsSync } from "node:fs";
import {
  event,
  comicId,
  publicClip,
  report,
  review,
} from "../packages/core/src/catalog.ts";
import { z } from "zod";
export async function catalog(path?: string) {
  const db = await database(path);
  db.fixture(`CREATE TABLE IF NOT EXISTS clips(
 id TEXT PRIMARY KEY,title TEXT,category TEXT,niche TEXT,tags TEXT,setup TEXT DEFAULT '',payoff TEXT DEFAULT '',duration REAL DEFAULT 8,payoffAt REAL DEFAULT 4, published INTEGER DEFAULT 0,note TEXT DEFAULT '',rating TEXT);
 CREATE TABLE IF NOT EXISTS draft_media(id INTEGER PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS video_assets(clip TEXT PRIMARY KEY REFERENCES clips(id), object_key TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS votes(clip TEXT, guest TEXT, value TEXT,created INTEGER,PRIMARY KEY(clip,guest));
 CREATE TABLE IF NOT EXISTS comments(clip TEXT,message TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS comments_time ON comments(clip,created DESC);
 CREATE TABLE IF NOT EXISTS plays(exposure TEXT PRIMARY KEY,clip TEXT,guest TEXT,tab TEXT,watched INTEGER,position INTEGER,loops INTEGER,reason TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS plays_time ON plays(clip,created);
 CREATE TABLE IF NOT EXISTS comic_window(started INTEGER PRIMARY KEY);
 INSERT INTO comic_window SELECT unixepoch()*1000 WHERE NOT EXISTS(SELECT 1 FROM comic_window);
 CREATE TABLE IF NOT EXISTS comic_pilot(exposure TEXT PRIMARY KEY,clip TEXT,guest TEXT,tab TEXT,kind TEXT,milliseconds INTEGER,reason TEXT,created INTEGER);
 `);
  const seed = db.prepare(
    "INSERT INTO slopskits.clips(id,title,category,niche,tags,setup,payoff,published) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
  );
  const now = Date.now();
  if (db.local) {
    await seed.run(
      "deep",
      "Deep focus",
      "Workplace",
      "Meeting fatigue",
      "underwater, Pixel, avoidance",
      "Me trying to avoid one meeting",
      "The invite said “Join from anywhere.”",
      now - 1000,
    );
    await seed.run(
      "orbit",
      "Remote work",
      "Workplace",
      "Remote teams",
      "space, Pixel, reversal",
      "“You can work from anywhere.”",
      "“Can you still come in on Tuesdays?”",
      now,
    );
  }
  const summary = `SELECT c.*,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='laugh') laughs,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='flat') flat,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='unclear') unclear,
 (SELECT count(*) FROM (SELECT guest FROM slopskits.plays WHERE clip=c.id UNION SELECT guest FROM slopskits.votes WHERE clip=c.id) AS viewers) exposed,
 (SELECT COUNT(*) FROM slopskits.votes WHERE clip=c.id AND value='hot') hot,
 (SELECT COUNT(*) FROM slopskits.votes WHERE clip=c.id AND value='not') negative,
 (SELECT COUNT(DISTINCT guest) FROM slopskits.plays WHERE clip=c.id AND created>=? AND watched>=2000) recent
 FROM slopskits.clips c`;
  const exists = db.prepare("SELECT published FROM slopskits.clips WHERE id=?");
  const metrics =
    db.prepare(`SELECT COUNT(*) views, COUNT(DISTINCT guest) viewers,
 COALESCE(AVG(watched),0) average,COUNT(*) FILTER(WHERE reason='skip' AND watched<2000 AND loops=0) early,
 COUNT(*) FILTER(WHERE loops>0) completion,COUNT(*) FILTER(WHERE loops>0 OR position>=?) reach,
 COALESCE(SUM(loops),0) loops, AVG(position) FILTER(WHERE reason='skip' AND loops=0) "skipAt" FROM slopskits.plays WHERE clip=?`);
  const comments = db.prepare(
    "SELECT message,created FROM slopskits.comments WHERE clip=? ORDER BY created DESC LIMIT 30",
  );
  const since = () => Date.now() - 86400000;
  return {
    close() {
      db.close();
    },
    async importDrafts() {
      if (
        db.local &&
        !(await db
          .prepare(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='work'",
          )
          .get())
      )
        return;
      const add = db.prepare(
        "INSERT INTO slopskits.clips(id,title,category,niche,tags) VALUES(?,?,'Comedy','Uncategorized','Pixel') ON CONFLICT DO NOTHING",
      );
      for (const row of await db
        .prepare(
          "SELECT id,title FROM slopskits.work WHERE agent='Reel' AND state='done' AND id IN(SELECT id FROM slopskits.runs WHERE artifact='mp4') AND NOT EXISTS(SELECT 1 FROM slopskits.clips WHERE clips.id='reel-'||work.id)",
        )
        .all()) {
        if (existsSync(".data/outputs/" + String(row.id) + ".mp4")) {
          const meta = (
            await db
              .prepare("SELECT data FROM slopskits.draft_media WHERE id=?")
              .get(Number(row.id))
          )?.data;
          if (typeof meta === "string") {
            const v: unknown = JSON.parse(meta);
            const data = z
              .object({
                title: z.string(),
                category: z.string(),
                niche: z.string(),
                country: z.string(),
                tags: z.string(),
                seconds: z.number(),
              })
              .parse(v);
            await db
              .prepare(
                'INSERT INTO slopskits.clips(id,title,category,niche,tags,duration,"payoffAt") VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
              )
              .run(
                "reel-" + String(row.id),
                data.title,
                data.category,
                data.niche,
                (data.country + ", " + data.tags).slice(0, 250),
                data.seconds,
                payoffAt(data.seconds),
              );
            continue;
          }
          await add.run(
            "reel-" + String(row.id),
            String(row.title).slice(0, 80).trim() || "Untitled",
          );
        }
      }
    },
    async registerUpload(id: string, key: string) {
      if (!(await exists.get(id))?.published)
        throw Error("Expected an approved clip");
      await db
        .prepare(
          "INSERT INTO slopskits.video_assets(clip,object_key) VALUES(?,?) ON CONFLICT(clip) DO UPDATE SET object_key=excluded.object_key",
        )
        .run(id, objectKey.parse(key));
    },
    async publishedKey(id: string) {
      const key = (
        await db
          .prepare(
            "SELECT object_key FROM slopskits.video_assets JOIN slopskits.clips ON clips.id=video_assets.clip WHERE clips.id=? AND published>0",
          )
          .get(id)
      )?.object_key;
      return typeof key === "string" ? key : undefined;
    },
    async visible(id: string) {
      return !!(await exists.get(id))?.published;
    },
    async feed() {
      return publicClip
        .array()
        .parse(await db.prepare(summary + " WHERE published>0").all(since()));
    },
    async reports() {
      return Promise.all(
        (
          await db.prepare(summary + " ORDER BY published ASC,id").all(since())
        ).map(async (row) =>
          report.parse({
            ...row,
            visible: !!row.published,
            ...(await metrics.get(Number(row.payoffAt) * 1000, String(row.id))),
            comments: await comments.all(String(row.id)),
          }),
        ),
      );
    },
    async save(input: unknown) {
      const r = review.parse(input);
      if (
        !(
          await db
            .prepare(
              "UPDATE slopskits.clips SET title=?,category=?,niche=?,tags=?,note=?,rating=?,published=CASE WHEN ?=0 THEN 0 WHEN published=0 THEN ? ELSE published END WHERE id=?",
            )
            .run(
              r.title,
              r.category,
              r.niche,
              r.tags,
              r.note,
              r.rating,
              Number(r.visible),
              Date.now(),
              r.id,
            )
        ).changes
      )
        throw Error("Unknown video");
    },
    async record(input: unknown, viewer: string) {
      const guest = z.uuid().parse(viewer);
      const e = event.parse(input);
      if (e.id === comicId) {
        if (e.type === "vote" && (e.value === "hot" || e.value === "not"))
          throw Error("Unavailable");
      } else if (!(await exists.get(e.id))?.published)
        throw Error("Unavailable");
      const now = Date.now();
      if (e.type === "dwell" || e.type === "share" || e.type === "copy") {
        await db
          .prepare(
            "INSERT INTO slopskits.comic_pilot(exposure,clip,guest,tab,kind,milliseconds,reason,created) SELECT ?,?,?,?,?,?,?,? FROM slopskits.comic_window WHERE ? < started+172800000 ON CONFLICT DO NOTHING",
          )
          .run(
            e.exposure,
            e.id,
            guest,
            e.tab,
            e.type,
            e.type === "dwell" ? e.milliseconds : null,
            e.type === "dwell" ? e.reason : null,
            now,
            now,
          );
        return;
      }
      if (e.type === "vote") {
        if (!e.value)
          await db
            .prepare("DELETE FROM slopskits.votes WHERE clip=? AND guest=?")
            .run(e.id, guest);
        else
          await db
            .prepare(
              "INSERT INTO slopskits.votes VALUES(?,?,?,?) ON CONFLICT(clip,guest) DO UPDATE SET value=excluded.value,created=excluded.created",
            )
            .run(e.id, guest, e.value, now);
        if (e.tab)
          await db
            .prepare(
              "INSERT INTO slopskits.comic_pilot(exposure,clip,guest,tab,kind,reason,created) SELECT ?,?,?,?,'reaction',?,? FROM slopskits.comic_window WHERE ? < started+172800000",
            )
            .run(crypto.randomUUID(), e.id, guest, e.tab, e.value, now, now);
      } else if (e.type === "comment")
        await db
          .prepare("INSERT INTO slopskits.comments VALUES(?,?,?)")
          .run(e.id, e.message, now);
      else if (e.type === "view")
        await db
          .prepare(
            "INSERT INTO slopskits.plays VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
          )
          .run(
            e.exposure,
            e.id,
            guest,
            e.tab,
            e.watched,
            e.position,
            e.loops,
            e.reason,
            now,
          );
    },
  };
}
