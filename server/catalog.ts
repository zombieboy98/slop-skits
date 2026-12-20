import { objectKey } from "./assets.ts";
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import {
  event,
  publicClip,
  report,
  review,
} from "../packages/core/src/catalog.ts";
import { z } from "zod";
export function catalog(path: string) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec(`CREATE TABLE IF NOT EXISTS clips(
 id TEXT PRIMARY KEY,title TEXT,category TEXT,niche TEXT,tags TEXT,setup TEXT DEFAULT '',payoff TEXT DEFAULT '',duration REAL DEFAULT 8,payoffAt REAL DEFAULT 4, published INTEGER DEFAULT 0,note TEXT DEFAULT '',rating TEXT);
 CREATE TABLE IF NOT EXISTS draft_media(id INTEGER PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS video_assets(clip TEXT PRIMARY KEY REFERENCES clips(id), object_key TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS votes(clip TEXT, guest TEXT, value TEXT,created INTEGER,PRIMARY KEY(clip,guest));
 CREATE TABLE IF NOT EXISTS comments(clip TEXT,message TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS comments_time ON comments(clip,created DESC);
 CREATE TABLE IF NOT EXISTS plays(exposure TEXT PRIMARY KEY,clip TEXT,guest TEXT,tab TEXT,watched INTEGER,position INTEGER,loops INTEGER,reason TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS plays_time ON plays(clip,created);
 `);
  const seed = db.prepare(
    "INSERT OR IGNORE INTO clips(id,title,category,niche,tags,setup,payoff,published) VALUES(?,?,?,?,?,?,?,?)",
  );
  const now = Date.now();
  seed.run(
    "deep",
    "Deep focus",
    "Workplace",
    "Meeting fatigue",
    "underwater, Pixel, avoidance",
    "Me trying to avoid one meeting",
    "The invite said “Join from anywhere.”",
    now - 1000,
  );
  seed.run(
    "orbit",
    "Remote work",
    "Workplace",
    "Remote teams",
    "space, Pixel, reversal",
    "“You can work from anywhere.”",
    "“Can you still come in on Tuesdays?”",
    now,
  );
  const summary = `SELECT c.*,
 (SELECT count(*) FROM votes WHERE clip=c.id AND value='laugh') laughs,
 (SELECT count(*) FROM votes WHERE clip=c.id AND value='flat') flat,
 (SELECT count(*) FROM votes WHERE clip=c.id AND value='unclear') unclear,
 (SELECT count(*) FROM (SELECT guest FROM plays WHERE clip=c.id UNION SELECT guest FROM votes WHERE clip=c.id)) exposed,
 (SELECT COUNT(*) FROM votes WHERE clip=c.id AND value='hot') hot,
 (SELECT COUNT(*) FROM votes WHERE clip=c.id AND value='not') negative,
 (SELECT COUNT(DISTINCT guest) FROM plays WHERE clip=c.id AND created>=? AND watched>=2000) recent
 FROM clips c`;
  const exists = db.prepare("SELECT published FROM clips WHERE id=?");
  const metrics =
    db.prepare(`SELECT COUNT(*) views, COUNT(DISTINCT guest) viewers,
 COALESCE(AVG(watched),0) average,COUNT(*) FILTER(WHERE reason='skip' AND watched<2000 AND loops=0) early,
 COUNT(*) FILTER(WHERE loops>0) completion,COUNT(*) FILTER(WHERE loops>0 OR position>=?) reach,
 COALESCE(SUM(loops),0) loops, AVG(position) FILTER(WHERE reason='skip' AND loops=0) skipAt FROM plays WHERE clip=?`);
  const comments = db.prepare(
    "SELECT message,created FROM comments WHERE clip=? ORDER BY created DESC LIMIT 30",
  );
  const since = () => Date.now() - 86400000;
  return {
    close() {
      db.close();
    },
    importDrafts() {
      if (
        !db
          .prepare(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='work'",
          )
          .get()
      )
        return;
      const add = db.prepare(
        "INSERT OR IGNORE INTO clips(id,title,category,niche,tags) VALUES(?,?,'Comedy','Uncategorized','Pixel')",
      );
      for (const row of db
        .prepare(
          "SELECT id,title FROM work WHERE agent='Reel' AND state='done' AND id IN(SELECT id FROM runs WHERE artifact='mp4') AND NOT EXISTS(SELECT 1 FROM clips WHERE clips.id='reel-'||work.id)",
        )
        .all()) {
        if (existsSync(".data/outputs/" + String(row.id) + ".mp4")) {
          const meta = db
            .prepare("SELECT data FROM draft_media WHERE id=?")
            .get(Number(row.id))?.data;
          if (typeof meta === "string") {
            db.prepare(
              `INSERT OR IGNORE INTO clips(id,title,category,niche,tags,duration,payoffAt) SELECT ?,json_extract(data,'$.title'),json_extract(data,'$.category'),json_extract(data,'$.niche'),substr(json_extract(data,'$.country')||', '||json_extract(data,'$.tags'),1,250),json_extract(data,'$.seconds'),cast(json_extract(data,'$.seconds')/2 AS INT) FROM draft_media WHERE id=?`,
            ).run("reel-" + String(row.id), Number(row.id));
            continue;
          }
          add.run(
            "reel-" + String(row.id),
            String(row.title).slice(0, 80).trim() || "Untitled",
          );
        }
      }
    },
    registerUpload(id: string, key: string) {
      if (!exists.get(id)?.published) throw Error("Expected an approved clip");
      db.prepare(
        "INSERT INTO video_assets(clip,object_key) VALUES(?,?) ON CONFLICT(clip) DO UPDATE SET object_key=excluded.object_key",
      ).run(id, objectKey.parse(key));
    },
    publishedKey(id: string) {
      const key = db
        .prepare(
          "SELECT object_key FROM video_assets JOIN clips ON clips.id=video_assets.clip WHERE clips.id=? AND published>0",
        )
        .get(id)?.object_key;
      return typeof key === "string" ? key : undefined;
    },
    visible(id: string) {
      return !!exists.get(id)?.published;
    },
    feed() {
      return publicClip
        .array()
        .parse(db.prepare(summary + " WHERE published>0").all(since()));
    },
    reports() {
      return db
        .prepare(summary + " ORDER BY published ASC,id")
        .all(since())
        .map((row) =>
          report.parse({
            ...row,
            visible: !!row.published,
            ...metrics.get(Number(row.payoffAt) * 1000, String(row.id)),
            comments: comments.all(String(row.id)),
          }),
        );
    },
    save(input: unknown) {
      const r = review.parse(input);
      if (
        !db
          .prepare(
            "UPDATE clips SET title=?,category=?,niche=?,tags=?,note=?,rating=?,published=CASE WHEN ?=0 THEN 0 WHEN published=0 THEN ? ELSE published END WHERE id=?",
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
          ).changes
      )
        throw Error("Unknown video");
    },
    record(input: unknown, viewer: string) {
      const guest = z.uuid().parse(viewer);
      const e = event.parse(input);
      if (!exists.get(e.id)?.published) throw Error("Unavailable");
      const now = Date.now();
      if (e.type === "vote") {
        if (!e.value)
          db.prepare("DELETE FROM votes WHERE clip=? AND guest=?").run(
            e.id,
            guest,
          );
        else
          db.prepare(
            "INSERT INTO votes VALUES(?,?,?,?) ON CONFLICT(clip,guest) DO UPDATE SET value=excluded.value,created=excluded.created",
          ).run(e.id, guest, e.value, now);
      } else if (e.type === "comment")
        db.prepare("INSERT INTO comments VALUES(?,?,?)").run(
          e.id,
          e.message,
          now,
        );
      else
        db.prepare("INSERT OR IGNORE INTO plays VALUES(?,?,?,?,?,?,?,?,?)").run(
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
