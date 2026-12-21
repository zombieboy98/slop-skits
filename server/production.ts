import { database, type Store } from "./database.ts";
import { openWork } from "./work.ts";
import { campaignControls, fresh } from "./campaign.ts";
import { addComic, setupComics } from "./catalog.ts";
import { day, nextNight } from "./day.ts";
import { illustrate } from "./workers/comic.ts";
import { upload } from "./workers/publish.ts";
import { failureDetail } from "./outcomes.ts";
import { impact } from "../packages/core/src/studio.ts";
import { strip } from "../packages/core/src/comic.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const generator = { illustrate, upload };
export async function createComic(
  db: Store,
  id: string,
  direction: string,
  assignment: string,
  stage: (s: string) => void,
  active: () => Promise<boolean>,
  io = generator,
) {
  stage("Writing and illustrating comic");
  const recent = await db
    .prepare(
      `SELECT title,niche,panels,
 (SELECT count(*) FROM slopskits.votes WHERE clip=c.id AND value='laugh') laughs,
 (SELECT count(*) FROM slopskits.comic_events WHERE clip=c.id AND kind='dwell') reads
 FROM slopskits.comics c ORDER BY published DESC LIMIT 20`,
    )
    .all();
  const generate = async () =>
    await io.illustrate({ direction, assignment, recent });
  // A failed upload can reuse exactly the same illustration on the next attempt.
  if (!/^comic-[a-f0-9-]{36}$/.test(id)) throw Error("Invalid comic ID");
  const base = ".data/outputs/" + id;
  async function draft() {
    if (db.local) return generate();
    try {
      const story = strip.parse(
        JSON.parse(await readFile(base + ".json", "utf8")),
      );
      return { story, body: await readFile(base + ".webp") };
    } catch {
      const result = await generate();
      if (recent.some((r) => r.title === result.story.title))
        throw Error("Repeated comic");
      await mkdir(".data/outputs", { recursive: true });
      await writeFile(base + ".webp", result.body);
      await writeFile(base + ".json", JSON.stringify(result.story));
      return result;
    }
  }
  const { story, body } = await draft();
  if (!(await active())) throw Error("Paused");
  stage("Uploading and verifying comic");
  await io.upload(id, body);
  return story;
}
export async function production(path?: string, io = generator) {
  const db = await database(path);
  const work = await openWork(db);
  await setupComics(db);
  let busy = false;
  const controls = campaignControls(db, () => busy);
  const { load, save, latest } = controls;
  const lock = async () => {
    if (!db.local)
      await db.exec(
        "LOCK TABLE slopskits.comic_schedule IN SHARE ROW EXCLUSIVE MODE",
      );
  };
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const s = await load();
      if (
        !s ||
        s.paused ||
        s.retry > Date.now() ||
        (s.phase === "done" &&
          (!s.daily || !s.nextRun || s.nextRun > Date.now()))
      )
        return;
      const jobs = await work.list();
      if (jobs.some((t) => t.agent === "Reel" && t.state === "running")) return;
      const batch = await db.atomic(async () => {
        await lock();
        let current = await load();
        if (
          !current ||
          current.paused ||
          current.batch !== s.batch ||
          current.stripId !== s.stripId ||
          current.job !== s.job ||
          current.retry > Date.now()
        )
          return;
        if (current.phase === "done") {
          const revision = await latest();
          current = fresh(
            {
              ...current,
              message: String(revision?.message ?? current.message),
            },
            Number(revision?.id ?? current.version),
          );
        }
        const job = await work.assign(
          "Reel",
          "Draw comic " + (current.published + 1) + " of " + current.count,
          current.message,
        );
        await work.start(job);
        await db
          .prepare('UPDATE slopskits.runs SET "modelDay"=? WHERE id=?')
          .run(day(), job);
        current.job = job;
        current.status =
          "Drawing strip " + (current.published + 1) + " of " + current.count;
        await save(current);
        return { ...current, job };
      });
      if (!batch) return;
      const { job } = batch;
      const beat = setInterval(() => void work.beat(job).catch(() => {}), 5000);
      const active = async () => {
        const now = await load();
        return (
          !!now && !now.paused && now.job === job && now.batch === batch.batch
        );
      };
      let stage = "Writing and illustrating comic";
      try {
        const policy = await work.rules.forJob(job);
        const story = await createComic(
          db,
          batch.stripId,
          batch.message,
          policy?.instructions ?? "",
          (value) => {
            stage = value;
            void work.progress(job, value).catch(() => {});
          },
          active,
          io,
        );
        await db.atomic(async () => {
          await lock();
          if (!(await active())) throw Error("Paused");
          await addComic(db, batch.stripId, story);
          batch.published++;

          batch.stripId = "comic-" + crypto.randomUUID();
          batch.attempts = 0;
          batch.retry = 0;
          batch.status = "Published · " + story.title;
          if (batch.published >= batch.count) {
            batch.phase = "done";
            batch.nextRun = batch.daily ? nextNight() : null;
            batch.status = "Batch complete";
          }
          await save({ ...batch, job: null });
          await work.finish(job, 0, "Comic published · " + story.title);
        });
      } catch (error) {
        await db.atomic(async () => {
          await lock();
          const current = await load();
          const detail = failureDetail(stage, error);
          if (current?.job === job) {
            current.job = null;
            if (!current.paused) {
              current.attempts++;
              current.retry =
                Date.now() + Math.min(30, 2 ** current.attempts) * 60000;
              if (current.attempts >= 4) current.paused = true;
              current.status =
                detail +
                (current.paused
                  ? " Paused after four attempts."
                  : " Retry scheduled.");
            } else current.status = "Paused";
            await save(current);
          }
          await work.finish(job, 1, detail);
        });
      } finally {
        clearInterval(beat);
      }
    } finally {
      busy = false;
    }
  }
  async function audienceImpact() {
    const totals = await db
      .prepare(
        `SELECT
 (SELECT count(*) FROM slopskits.comic_events e JOIN slopskits.comics c ON e.clip=c.id WHERE published>0 AND kind='dwell') views,
 (SELECT count(*) FROM slopskits.comic_events e JOIN slopskits.comics c ON e.clip=c.id WHERE published>0 AND kind='share') shares,
 (SELECT count(*) FROM slopskits.comic_events e JOIN slopskits.comics c ON e.clip=c.id WHERE published>0 AND reason='skip' AND milliseconds<2000) early,
 (SELECT count(*) FROM slopskits.comments JOIN slopskits.comics ON clip=id WHERE published>0) comments,
 (SELECT count(*) FROM slopskits.votes JOIN slopskits.comics ON clip=id WHERE published>0 AND value='laugh') laughs,
 (SELECT count(*) FROM slopskits.votes JOIN slopskits.comics ON clip=id WHERE published>0 AND value='flat') flat,
 (SELECT count(*) FROM slopskits.votes JOIN slopskits.comics ON clip=id WHERE published>0 AND value='unclear') unclear`,
      )
      .get();
    return impact.parse({ current: totals });
  }
  return { ...controls, tick, audienceImpact, close: () => db.close() };
}
