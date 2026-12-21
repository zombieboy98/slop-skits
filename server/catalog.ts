import { database, type Store } from "./database.ts";
import { assetUrl } from "./assets.ts";
import { baon, type Strip, strip } from "../packages/core/src/comic.ts";
import {
  publicClip,
  report,
  event,
  review,
} from "../packages/core/src/catalog.ts";
import { z } from "zod";

export async function setupComics(db: Store) {
  if (!db.local) return;
  db.fixture(`
 CREATE TABLE IF NOT EXISTS comics(id TEXT PRIMARY KEY,title TEXT,niche TEXT,category TEXT DEFAULT 'Komiks',panels TEXT,art TEXT UNIQUE,published INTEGER,tags TEXT DEFAULT '',note TEXT DEFAULT '',rating TEXT);
 CREATE TABLE IF NOT EXISTS votes(clip TEXT,guest TEXT,value TEXT,created INTEGER,PRIMARY KEY(clip,guest));
 CREATE TABLE IF NOT EXISTS comments(clip TEXT,message TEXT,created INTEGER);
 CREATE TABLE IF NOT EXISTS comic_events(exposure TEXT PRIMARY KEY,clip TEXT,guest TEXT,tab TEXT,kind TEXT,milliseconds INTEGER,reason TEXT,created INTEGER);
 `);
  await db
    .prepare(
      "INSERT INTO comics(id,title,niche,panels,published) VALUES('comic-baon',?,?,?,1) ON CONFLICT DO NOTHING",
    )
    .run(baon.title, baon.niche, JSON.stringify(baon.panels));
}
export async function addComic(db: Store, id: string, input: Strip) {
  const story = strip.parse(input);
  if (!/^comic-[a-f0-9-]{36}$/.test(id)) throw Error("Invalid comic ID");
  await db
    .prepare(
      "INSERT INTO slopskits.comics(id,title,niche,panels,art,published) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .run(
      id,
      story.title,
      story.niche,
      JSON.stringify(story.panels),
      "comics/" + id + ".webp",
      Date.now(),
    );
}
const query = `SELECT c.*,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='laugh') laughs,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='flat') flat,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='unclear') unclear,
 (SELECT count(*) FROM (SELECT guest FROM slopskits.comic_events WHERE clip=c.id AND kind='dwell' UNION SELECT guest FROM slopskits.votes WHERE clip=c.id) AS readers) exposed,
 (SELECT count(DISTINCT guest) FROM slopskits.comic_events WHERE clip=c.id AND kind='dwell' AND milliseconds>=2000 AND created>=?) recent
 FROM slopskits.comics c`;
export async function catalog(path?: string) {
  const db = await database(path);
  await setupComics(db);
  async function list(all: boolean) {
    const rows = await db
      .prepare(
        query + (all ? "" : " WHERE published>0") + " ORDER BY published DESC",
      )
      .all(Date.now() - 86400000);
    return rows.map((r) => ({
      ...r,
      id: r.id,
      panels: strip.shape.panels.parse(JSON.parse(String(r.panels))),
      art: r.art ? assetUrl(String(r.art)) : null,
      visible: !!r.published,
    }));
  }
  return {
    close() {
      db.close();
    },
    async feed() {
      return publicClip.array().parse(await list(false));
    },
    async reports() {
      const stats = await db
        .prepare(
          `SELECT clip,count(*) FILTER(WHERE kind='dwell') AS views,count(DISTINCT guest) FILTER(WHERE kind='dwell') AS viewers,coalesce(avg(milliseconds),0) AS average,count(*) FILTER(WHERE reason='skip' AND milliseconds<2000) AS early,count(*) FILTER(WHERE kind='share') AS shares,count(*) FILTER(WHERE kind='copy') AS copies FROM slopskits.comic_events GROUP BY clip`,
        )
        .all();
      const comments = await db
        .prepare(
          "SELECT * FROM (SELECT clip,message,created,row_number() OVER(PARTITION BY clip ORDER BY created DESC) AS n FROM slopskits.comments) AS recent WHERE n<=30 ORDER BY created DESC",
        )
        .all();
      return report
        .array()
        .parse(
          (await list(true)).map((r) => ({
            ...r,
            views: 0,
            viewers: 0,
            average: 0,
            early: 0,
            shares: 0,
            copies: 0,
            ...stats.find((s) => s.clip === r.id),
            comments: comments.filter((c) => c.clip === r.id),
          })),
        );
    },
    async save(input: unknown) {
      const r = review.parse(input);
      if (
        !(
          await db
            .prepare(
              "UPDATE slopskits.comics SET title=?,category=?,niche=?,tags=?,note=?,rating=?,published=CASE WHEN ?=0 THEN 0 WHEN published=0 THEN ? ELSE published END WHERE id=?",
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
        throw Error("Unavailable");
    },
    async record(input: unknown, viewer: string) {
      const guest = z.uuid().parse(viewer),
        e = event.parse(input),
        now = Date.now();
      if (
        !(await db
          .prepare("SELECT 1 FROM slopskits.comics WHERE id=? AND published>0")
          .get(e.id))
      )
        throw Error("Unavailable");
      if (e.type === "vote") {
        if (e.value)
          await db
            .prepare(
              "INSERT INTO slopskits.votes VALUES(?,?,?,?) ON CONFLICT(clip,guest) DO UPDATE SET value=excluded.value,created=excluded.created",
            )
            .run(e.id, guest, e.value, now);
        else
          await db
            .prepare("DELETE FROM slopskits.votes WHERE clip=? AND guest=?")
            .run(e.id, guest);
      } else if (e.type === "comment")
        await db
          .prepare("INSERT INTO slopskits.comments VALUES(?,?,?)")
          .run(e.id, e.message, now);
      else
        await db
          .prepare(
            "INSERT INTO slopskits.comic_events VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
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
          );
    },
  };
}
