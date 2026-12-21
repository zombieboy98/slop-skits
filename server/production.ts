import { failureDetail } from "./outcomes.ts";
import { voiceReady, accents } from "./workers/voice.ts";
import { audienceSample, youtubeResearch } from "./research.ts";
import { configuration } from "./assets.ts";
import { payoffAt } from "./skit.ts";
import { lineup, locations } from "./storyboard.ts";
import { singles } from "./singles.ts";
import { sounds, validTiming } from "./sounds.ts";
import { decision, impact } from "../packages/core/src/studio.ts";
import { database } from "./database.ts";
import type { z } from "zod";
import { campaignControls, fresh, state, type State } from "./campaign.ts";
import { openWork } from "./work.ts";
import { catalog } from "./catalog.ts";
import { day, nextNight } from "./day.ts";
import type { skit } from "./workers/editorial.ts";
import { editorial } from "./workers/editorial.ts";
import { publish } from "./workers/publish.ts";

const labels = {
  plan: "Plan skits from viewer feedback",
  write: "Write batch scripts",

  review: "Queue for publication", // Legacy checkpoint
  publish: "Render and publish",
  done: "Batch complete",
};
function queueVideos(batch: State) {
  batch.pending = batch.videos.map((_, index) => ({
    index,
    key: "videos/" + crypto.randomUUID() + ".mp4",
    job: 0,
  }));
  batch.phase = "publish";
  batch.rejected = 0;
  batch.job = null;
  batch.status = labels.publish;
}

function publicationTags(video: z.infer<typeof skit>) {
  const tags = new Map<string, string>();
  for (const term of [video.country, ...video.tags.split(","), video.scene]) {
    const tag = term.trim().replace(/^#+/, "").trim();
    if (tag && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  let result = "";
  for (const tag of tags.values()) {
    const next = result ? result + ", " + tag : tag;
    if (next.length <= 250) result = next;
  }
  return result;
}
export async function production(
  path: string | undefined,
  io = { ...editorial, publish },
) {
  const db = await database(path);
  const work = await openWork(db);
  const library = await catalog(path);
  const audio = sounds(db);
  db.fixture(
    "CREATE TABLE IF NOT EXISTS production(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL)",
  );
  db.fixture(
    "CREATE TABLE IF NOT EXISTS directions(id INTEGER PRIMARY KEY,message TEXT NOT NULL,created INTEGER NOT NULL,restored INTEGER REFERENCES directions(id))",
  );
  db.fixture(
    "CREATE TABLE IF NOT EXISTS production_scripts(clip TEXT PRIMARY KEY REFERENCES clips(id),version INTEGER NOT NULL REFERENCES directions(id),scene TEXT NOT NULL,setup TEXT NOT NULL,punchline TEXT NOT NULL)",
  );
  db.fixture(
    "CREATE TABLE IF NOT EXISTS studio_decisions(id INTEGER PRIMARY KEY,data TEXT NOT NULL,approved INTEGER,published INTEGER NOT NULL DEFAULT 0)",
  );
  const releases = singles(db);
  const aggregate = db.prepare(`SELECT
  (SELECT COUNT(*) FROM slopskits.plays JOIN slopskits.clips ON clip=id WHERE published>0) views,
  (SELECT COUNT(*) FROM slopskits.plays JOIN slopskits.clips ON clip=id WHERE published>0 AND loops>0) completed,
  (SELECT COUNT(*) FROM slopskits.plays JOIN slopskits.clips ON clip=id WHERE published>0 AND reason='skip' AND watched<2000 AND loops=0) early,
  (SELECT COUNT(*) FROM slopskits.comments JOIN slopskits.clips ON clip=id WHERE published>0) comments,
  (SELECT COUNT(*) FROM slopskits.votes JOIN slopskits.clips ON clip=id WHERE published>0 AND value='laugh') laughs,
  (SELECT COUNT(*) FROM slopskits.votes JOIN slopskits.clips ON clip=id WHERE published>0 AND value='flat') flat,
  (SELECT COUNT(*) FROM slopskits.votes JOIN slopskits.clips ON clip=id WHERE published>0 AND value='unclear') unclear,
  (SELECT COUNT(*) FROM slopskits.votes JOIN slopskits.clips ON clip=id WHERE published>0 AND value='hot') hot,
  (SELECT COUNT(*) FROM slopskits.votes JOIN slopskits.clips ON clip=id WHERE published>0 AND value='not') negative`);
  const log = db.prepare(
    "SELECT data,approved,published FROM slopskits.studio_decisions ORDER BY id DESC LIMIT 5",
  );
  const audienceImpact = async () =>
    impact.parse({
      current: await aggregate.get(),
      decisions: (await log.all()).map((row) => ({
        ...decision.parse(JSON.parse(String(row.data))),
        approved: row.approved,
        published: row.published,
      })),
    });
  let busy = false;
  const { history, latest, load, save, command, status } = campaignControls(
    db,
    () => busy,
  );
  const atomic = async <T>(fn: () => Promise<T>) => await db.atomic(fn);
  async function signals() {
    const caption = db.prepare(
      `SELECT scene,setup,punchline,sound AS "audioId",country,outfit,palette,
 (SELECT COUNT(*) FROM slopskits.extra_sounds e WHERE e.clip=production_scripts.clip)+1 AS "recordingCount",
 (SELECT COALESCE(SUM(length(pcm)),0)/48000.0 FROM slopskits.sounds WHERE id=soundtrack.sound OR id IN (SELECT sound FROM slopskits.extra_sounds e WHERE e.clip=production_scripts.clip)) AS "recordedSeconds" FROM slopskits.production_scripts LEFT JOIN slopskits.soundtrack USING(clip) WHERE clip=?`,
    );
    return Promise.all(
      audienceSample(await library.reports()).map(
        async ({ report: r, popular, feedback }) => ({
          popular,
          commentsSampled: r.comments.length,
          title: r.title,
          script: await caption.get(r.id),
          tags: r.tags,
          niche: r.niche,
          views: r.views,
          laughs: r.laughs,
          unclear: r.unclear,
          flat: r.flat,
          uniqueViewers: r.exposed,
          watchMs: r.average,
          durationSeconds: r.duration,
          averageSkipMs: r.skipAt,
          reachedPayoff: r.reach,
          payoffSeconds: r.payoffAt,
          completionRate: r.views ? r.completion / r.views : null,
          earlySkipRate: r.views ? r.early / r.views : null,
          loops: r.loops,
          category: r.category,
          hot: r.hot,
          not: r.negative,
          completed: r.completion,
          early: r.early,
          feedback,
        }),
      ),
    );
  }
  let checking = false;
  async function tick() {
    if (checking) return;
    checking = true;
    try {
      await advance();
    } finally {
      checking = false;
    }
  }
  async function advance() {
    const campaign = await load();
    if (campaign?.paused) return;
    const single =
      !campaign || campaign.phase === "done" || campaign.retry > Date.now()
        ? await releases.next()
        : undefined;
    const checkpoint = async (value: State) =>
      single ? await releases.save(single.source, value) : await save(value);
    let s: State | null = single
      ? single.data
        ? state.parse(JSON.parse(String(single.data)))
        : {
            ...fresh(
              { message: single.message, count: 1, daily: false },
              single.version,
            ),
            phase: "write",
            videos: [single.video],
            brief: single.brief,
          }
      : campaign;
    if (!s || s.paused || s.retry > Date.now()) return;
    if (s.phase === "done") {
      if (!s.daily) return;
      if (s.nextRun === null) {
        s.nextRun = nextNight();
        await save(s);
        return;
      }
      if (Date.now() < s.nextRun) return;
      const revision = await latest();
      s = fresh(
        { ...s, message: String(revision?.message ?? s.message) },
        Number(revision?.id ?? s.version),
      );
      await save(s);
    }
    const localDialogue = io.write === editorial.write;
    if (localDialogue && !s.videos.length && !voiceReady()) {
      if (s.status !== "Waiting for local voices") {
        s.status = "Waiting for local voices";
        await checkpoint(s);
      }
      return;
    }
    if (!localDialogue && !(await audio.ready())) {
      if (s.status !== "Waiting for an existing recording") {
        s.status = "Waiting for an existing recording";
        await checkpoint(s);
      }
      return;
    }
    // Existing single releases and older in-flight review checkpoints already contain scripts.
    if (s.phase === "review" || (s.phase === "write" && s.videos.length)) {
      queueVideos(s);
      await checkpoint(s);
    }
    const phase = s.phase;
    const owner = phase === "plan" ? "Pip" : "Reel";
    const jobs = await work.list();
    if (jobs.some((t) => t.agent === owner && t.state === "running")) return;
    const current = phase === "publish" ? s.pending[0] : undefined;
    const video = current && s.videos[current.index];
    const title = labels[phase] + (video ? " · " + video.title : "");
    const previous = current?.job ?? s.job;
    const queued = jobs.find((t) => t.id === previous && t.state === "queued");
    const job = queued?.id ?? (await work.queue(owner, title));
    if (current) current.job = job;
    else s.job = job;
    busy = true;
    const batch = s;
    const before = structuredClone(batch);
    const active = async () => !(await load())?.paused;
    const timer = setInterval(() => {
      void work.beat(job).catch(() => console.error("Heartbeat unavailable"));
    }, 5000);
    try {
      await atomic(async () => {
        await work.start(job);
        await db
          .prepare(
            'INSERT INTO slopskits.runs(id,brief,stage,"modelDay") VALUES(?,?,?,?)',
          )
          .run(job, batch.message, title, phase === "publish" ? null : day());
        batch.status = title;
        await checkpoint(batch);
      });
      const recordings =
        phase === "publish"
          ? []
          : localDialogue
            ? await accents(db)
            : (await audio.list()).filter((r) => r.seconds > 0);
      const context = {
        direction: s.message,
        count: s.count,
        audio: recordings.slice(0, 30).map((r) => ({
          id: r.id,
          line: r.line,
          language: r.language,
          country: r.country,
          category: r.category,
          niche: r.niche,
          seconds: r.seconds,
          uses: r.uses,
        })),
      };
      let hire: unknown = null;
      let ruleChanges: unknown = [];
      let task: Awaited<ReturnType<typeof editorial.plan>>["productTask"] =
        null;
      let summary = "";
      let record: z.infer<typeof decision> | undefined;
      if (phase === "plan") {
        const audience = await signals();
        const result = await io.plan({
          ...context,
          policies: await work.rules.context(),
          audience,
          youtube: await youtubeResearch(
            db.local ? undefined : configuration().YOUTUBE_API_KEY,
          ),
          scenes: await lineup(db, s.count),
          locations,
          staffReports: await work.memos(),
          pendingTasks: await work.pendingTasks(),
          workerRunsToday: await work.used(day()),
        });
        hire = result.hire;
        ruleChanges = result.ruleChanges;
        task = result.productTask;
        s.brief = result.brief;
        const totals = audience.reduce(
          (n, r) => ({
            views: n.views + r.views,
            laughs: n.laughs + r.laughs,
            flat: n.flat + r.flat,
            unclear: n.unclear + r.unclear,
            hot: n.hot + r.hot,
            negative: n.negative + r.not,
            early: n.early + r.early,
            completed: n.completed + r.completed,
            comments: n.comments + r.feedback.length,
          }),
          {
            views: 0,
            laughs: 0,
            flat: 0,
            unclear: 0,
            hot: 0,
            negative: 0,
            early: 0,
            completed: 0,
            comments: 0,
          },
        );
        const available = {
          "Viewer comments": totals.comments,
          "Early skips": totals.early,
          Completions: totals.completed,
          Ratings:
            totals.laughs +
            totals.flat +
            totals.unclear +
            totals.hot +
            totals.negative,
          "No clear signal": 0,
        };
        record = decision.parse({
          ...totals,
          created: Date.now(),
          experiment: result.experiment,
          influence: available[result.influence]
            ? result.influence
            : "No clear signal",
          published: 0,
          approved: null,
        });
        s.phase = "write";
        summary = s.brief;
      } else if (phase === "write") {
        const scripts = await io.write(
          {
            direction: s.message,
            audio: context.audio,
            scenes: await lineup(db, s.count),
            count: s.count,
            brief: s.brief,
            playbook: await work.rules.forJob(job),
            recentTitles: (await library.feed())
              .sort((a, b) => b.published - a.published)
              .slice(0, 20)
              .map((c) => c.title),
          },
          db,
        );
        const available = await audio.list();
        if (
          scripts.length !== s.count ||
          scripts.some((v) => !validTiming(v, available))
        )
          throw Error("Invalid recording timing or script count");
        s.videos = scripts;
        queueVideos(s);
        summary = scripts.length + " scripts queued for publication";
      } else if (current && video) {
        await io.publish(
          video,
          job,
          current.key,
          active,
          await audio.track(video),
        );
        s.pending.shift();
        s.published++;
        summary = "Published · " + video.title;
        if (!s.pending.length) s.phase = "done";
      } else throw Error();
      await atomic(async () => {
        if (phase === "plan") {
          await work.rules.recruit(hire, job);
          await work.rules.apply(ruleChanges, job);
        }
        if (task) {
          const brief =
            task.owner === "Byte"
              ? task.brief
              : JSON.stringify({
                  brief: task.brief,
                  signals: (await signals()).map((r) => ({
                    ...r,
                    feedback: r.feedback.length,
                  })),
                });
          if (
            !(await work.revise(task, brief)) &&
            !(await work.list()).some(
              (t) =>
                t.agent === task.owner &&
                t.title === task.title &&
                t.state === "running",
            )
          )
            await work.assign(task.owner, task.title, brief, task.priority);
        }
        if (record)
          batch.auditId = Number(
            (
              await db
                .prepare(
                  "INSERT INTO slopskits.studio_decisions(data) VALUES(?) RETURNING id",
                )
                .run(JSON.stringify(record))
            ).lastInsertRowid,
          );
        if (batch.auditId && phase === "publish")
          await db
            .prepare(
              "UPDATE slopskits.studio_decisions SET published=published+1 WHERE id=?",
            )
            .run(batch.auditId);
        if (phase === "write")
          for (const item of batch.pending) {
            item.job = await work.queue(
              "Reel",
              "Render and publish · " + batch.videos[item.index]?.title,
            );
          }
        if (phase === "publish" && video && current) {
          const id = "reel-" + job;
          await db
            .prepare("INSERT INTO slopskits.draft_media(id,data) VALUES(?,?)")
            .run(job, JSON.stringify(video));
          await db
            .prepare(
              'INSERT INTO slopskits.clips(id,title,category,niche,tags,published,duration,"payoffAt") VALUES(?,?,?,?,?,?,?,?)',
            )
            .run(
              id,
              video.title,
              video.category,
              video.niche,
              publicationTags(video),
              Date.now(),
              video.seconds,
              video.performance?.payoff ?? payoffAt(video.seconds),
            );
          await db
            .prepare(
              "INSERT INTO slopskits.video_assets(clip,object_key) VALUES(?,?)",
            )
            .run(id, current.key);
          await db
            .prepare(
              "INSERT INTO slopskits.soundtrack(clip,sound,country,outfit,palette) VALUES(?,?,?,?,?)",
            )
            .run(id, video.audioId, video.country, video.outfit, video.palette);
          for (const [i, sound] of video.extra.entries())
            await db
              .prepare("INSERT INTO slopskits.extra_sounds VALUES(?,?,?)")
              .run(id, i, sound);
          await db
            .prepare(
              "INSERT INTO slopskits.production_scripts(clip,version,scene,setup,punchline) VALUES(?,?,?,?,?)",
            )
            .run(id, batch.version, video.scene, video.setup, video.punchline);
        }
        await work.progress(
          job,
          "Complete",
          phase === "publish" ? "mp4" : null,
        );
        await work.finish(job, 0, summary);
        batch.job = null;
        batch.attempts = 0;
        batch.retry = 0;
        batch.paused = !single && !(await active());
        if (batch.phase === "done") {
          batch.date = day();
          if (batch.daily) batch.nextRun = nextNight();
        }
        batch.status = labels[batch.phase];
        await checkpoint(batch);
      });
    } catch (error) {
      await atomic(async () => {
        const saved = single ? before : await load();
        if (!saved) return;
        const reason =
          phase === "write" ? failureDetail(title, error) : title + " failed";
        if (
          (await work.list()).some((t) => t.id === job && t.state === "running")
        )
          await work.finish(job, 1, reason);
        saved.attempts++;
        saved.retry =
          Date.now() +
          Math.min(3600000, 30000 * 2 ** Math.min(saved.attempts - 1, 7));
        saved.status = reason + " · retry scheduled";
        if (saved.pending.length > 1) {
          const item = saved.pending.shift();
          if (item) saved.pending.push(item);
        }
        await checkpoint(saved);
      });
    } finally {
      clearInterval(timer);
      busy = false;
    }
  }
  return {
    audio,
    audienceImpact,
    history,
    command,
    tick,
    status,
    close() {
      library.close();
      db.close();
    },
  };
}
