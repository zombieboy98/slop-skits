import { singles } from "./singles.ts";
import { sounds, validTiming } from "./sounds.ts";
import { decision, impact } from "../packages/core/src/studio.ts";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  control,
  direction,
  productionStatus,
  versions,
} from "../packages/core/src/production.ts";
import { openWork } from "./work.ts";
import { catalog } from "./catalog.ts";
import { day } from "./workers/scheduler.ts";
import { editorial, skit } from "./workers/editorial.ts";
import { publish } from "./workers/publish.ts";

const state = direction.extend({
  version: z.number().int().positive(),
  auditId: z.number().nullable().default(null),
  paused: z.boolean(),
  date: z.string(),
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
type State = z.infer<typeof state>;
const labels = {
  plan: "Plan skits from viewer feedback",
  write: "Write batch scripts",
  review: "Review scripts for publication",
  publish: "Render and publish",
  done: "Batch complete",
};
function fresh(input: z.infer<typeof direction>, version: number): State {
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
export function production(path: string, io = { ...editorial, publish }) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  const work = openWork(db);
  const library = catalog(path);
  const audio = sounds(db);
  db.exec(
    "CREATE TABLE IF NOT EXISTS production(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS directions(id INTEGER PRIMARY KEY,message TEXT NOT NULL,created INTEGER NOT NULL,restored INTEGER REFERENCES directions(id))",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS production_scripts(clip TEXT PRIMARY KEY REFERENCES clips(id),version INTEGER NOT NULL REFERENCES directions(id),scene TEXT NOT NULL,setup TEXT NOT NULL,punchline TEXT NOT NULL)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS studio_decisions(id INTEGER PRIMARY KEY,data TEXT NOT NULL,approved INTEGER,published INTEGER NOT NULL DEFAULT 0)",
  );
  const releases = singles(db);
  const aggregate = db.prepare(`SELECT
  (SELECT COUNT(*) FROM plays JOIN clips ON clip=id WHERE published>0) views,
  (SELECT COUNT(*) FROM plays JOIN clips ON clip=id WHERE published>0 AND loops>0) completed,
  (SELECT COUNT(*) FROM plays JOIN clips ON clip=id WHERE published>0 AND reason='skip' AND watched<2000 AND loops=0) early,
  (SELECT COUNT(*) FROM comments JOIN clips ON clip=id WHERE published>0) comments,
  (SELECT COUNT(*) FROM votes JOIN clips ON clip=id WHERE published>0 AND value='laugh') laughs,
  (SELECT COUNT(*) FROM votes JOIN clips ON clip=id WHERE published>0 AND value='flat') flat,
  (SELECT COUNT(*) FROM votes JOIN clips ON clip=id WHERE published>0 AND value='unclear') unclear,
  (SELECT COUNT(*) FROM votes JOIN clips ON clip=id WHERE published>0 AND value='hot') hot,
  (SELECT COUNT(*) FROM votes JOIN clips ON clip=id WHERE published>0 AND value='not') negative`);
  const log = db.prepare(
    "SELECT data,approved,published FROM studio_decisions ORDER BY id DESC LIMIT 5",
  );
  const audienceImpact = () =>
    impact.parse({
      current: aggregate.get(),
      decisions: log.all().map((row) => ({
        ...decision.parse(JSON.parse(String(row.data))),
        approved: row.approved,
        published: row.published,
      })),
    });
  const history = () =>
    versions.parse(
      db.prepare("SELECT * FROM directions ORDER BY id DESC").all(),
    );
  const latest = () =>
    db
      .prepare("SELECT id,message FROM directions ORDER BY id DESC LIMIT 1")
      .get();
  const read = db.prepare("SELECT data FROM production WHERE id=1");
  function load() {
    const raw = read.get()?.data;
    return raw ? state.parse(JSON.parse(String(raw))) : null;
  }
  function save(s: State) {
    db.prepare("INSERT OR REPLACE INTO production VALUES(1,?)").run(
      JSON.stringify(s),
    );
  }
  function atomic(fn: () => void) {
    db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  let busy = false;
  function command(input: unknown) {
    const cmd = control.parse(input);
    atomic(() => {
      const s = load();
      if (cmd.action === "save" || cmd.action === "restore") {
        const message =
          cmd.action === "save"
            ? cmd.message
            : db
                .prepare("SELECT message FROM directions WHERE id=?")
                .get(cmd.version)?.message;
        if (typeof message !== "string") throw Error("Unknown version");
        if (message !== latest()?.message)
          db.prepare(
            "INSERT INTO directions(message,created,restored) VALUES(?,?,?)",
          ).run(
            message,
            Date.now(),
            cmd.action === "restore" ? cmd.version : null,
          );
        return;
      }
      if (cmd.action === "start") {
        const version = latest();
        if (version?.id !== cmd.version) throw Error("Direction changed");
        if (busy || (s && !s.paused && (s.phase !== "done" || s.daily)))
          throw Error("Pause before replacing");
        if (s)
          for (const id of [s.job, ...s.pending.map((p) => p.job)])
            if (id)
              db.prepare(
                "UPDATE work SET state='interrupted',finished=?,result='Direction replaced' WHERE id=? AND state='queued'",
              ).run(Date.now(), id);
        save(fresh({ ...cmd, message: String(version.message) }, cmd.version));
      } else {
        if (!s) throw Error();
        s.paused = cmd.action === "pause";
        if (!s.paused) {
          s.retry = 0;
          s.attempts = 0;
        }
        save(s);
      }
    });
  }
  function signals() {
    const caption = db.prepare(
      "SELECT scene,setup,punchline,sound AS audioId,country,outfit,palette FROM production_scripts LEFT JOIN soundtrack USING(clip) WHERE clip=?",
    );
    return library
      .reports()
      .filter((r) => r.visible)
      .sort((a, b) => b.published - a.published)
      .slice(0, 12)
      .map((r) => ({
        title: r.title,
        script: caption.get(r.id),
        tags: r.tags,
        niche: r.niche,
        views: r.views,
        laughs: r.laughs,
        unclear: r.unclear,
        flat: r.flat,
        uniqueViewers: r.exposed,
        watchMs: r.average,
        loops: r.loops,
        category: r.category,
        hot: r.hot,
        not: r.negative,
        completed: r.completion,
        early: r.early,
        feedback: r.comments.slice(0, 2).map((c) => c.message.slice(0, 120)),
      }));
  }
  async function tick() {
    if (busy) return;
    const campaign = load();
    if (campaign?.paused) return;
    const single =
      !campaign || campaign.phase === "done" || campaign.retry > Date.now()
        ? releases.next()
        : undefined;
    const checkpoint = (value: State) =>
      single ? releases.save(single.source, value) : save(value);
    let s: State | null = single
      ? single.data
        ? state.parse(JSON.parse(String(single.data)))
        : {
            ...fresh(
              { message: single.message, count: 1, daily: false },
              single.version,
            ),
            phase: "review",
            videos: [single.video],
            brief: single.brief,
          }
      : campaign;
    if (!s || s.paused || s.retry > Date.now()) return;
    if (s.phase === "done") {
      if (!s.daily || s.date === day()) return;
      const revision = latest();
      s = fresh(
        { ...s, message: String(revision?.message ?? s.message) },
        Number(revision?.id ?? s.version),
      );
      save(s);
    }
    if (!audio.ready()) {
      if (s.status !== "Waiting for an existing recording") {
        s.status = "Waiting for an existing recording";
        checkpoint(s);
      }
      return;
    }
    const phase = s.phase;
    const owner = phase === "plan" || phase === "review" ? "Pip" : "Reel";
    const jobs = work.list();
    if (jobs.some((t) => t.agent === owner && t.state === "running")) return;
    const current = s.pending[0];
    const video = current && s.videos[current.index];
    const title = labels[phase] + (video ? " · " + video.title : "");
    const previous = current?.job ?? s.job;
    const queued = jobs.find((t) => t.id === previous && t.state === "queued");
    const job = queued?.id ?? work.queue(owner, title);
    if (current) current.job = job;
    else s.job = job;
    busy = true;
    const batch = s;
    const before = structuredClone(batch);
    const active = () => !load()?.paused;
    const timer = setInterval(() => work.beat(job), 5000);
    try {
      atomic(() => {
        work.start(job);
        db.prepare(
          "INSERT INTO runs(id,brief,stage,modelDay) VALUES(?,?,?,?)",
        ).run(job, batch.message, title, phase === "publish" ? null : day());
        batch.status = title;
        checkpoint(batch);
      });
      const recordings = audio.list().filter((r) => r.seconds > 0);
      const context = {
        policies:
          phase === "write" ? work.rules.forJob(job) : work.rules.context(),
        direction: s.message,
        count: s.count,
        audio: recordings
          .filter(
            (r, i) =>
              i < 30 ||
              batch.videos.some(
                (v) => v.audioId === r.id || v.extra.includes(r.id),
              ),
          )
          .map((r) => ({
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
        const audience = signals();
        const result = await io.plan({
          ...context,
          audience,
          staffReports: work.memos(),
          pendingTasks: work.pendingTasks(),
          workerRunsToday: work.used(day()),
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
        s.videos = await io.write({ ...context, brief: s.brief });
        if (
          s.videos.length !== s.count ||
          s.videos.some((v) => !validTiming(v, context.audio))
        )
          throw Error();
        s.phase = "review";
        summary = s.count + " scripts ready for Pip";
      } else if (phase === "review") {
        const reviews = await io.review({
          ...context,
          brief: s.brief,
          videos: s.videos,
          recentTitles: library
            .feed()
            .sort((a, b) => b.published - a.published)
            .slice(0, 20)
            .map((c) => c.title),
        });
        if (
          reviews.length !== s.count ||
          new Set(reviews.map((r) => r.index)).size !== s.count ||
          reviews.some((r) => !batch.videos[r.index])
        )
          throw Error();
        for (const r of reviews) {
          if (!r.approved) {
            s.rejected++;
            continue;
          }
          s.pending.push({
            index: r.index,
            key: "videos/" + crypto.randomUUID() + ".mp4",
            job: 0,
          });
        }
        summary = reviews
          .map(
            (r) =>
              r.index +
              1 +
              (r.approved ? " approved · " : " rejected · ") +
              r.reason,
          )
          .join("\n");
        s.phase = s.pending.length ? "publish" : "done";
      } else if (current && video) {
        await io.publish(video, job, current.key, active, audio.track(video));
        s.pending.shift();
        s.published++;
        summary = "Published · " + video.title;
        if (!s.pending.length) s.phase = "done";
      } else throw Error();
      atomic(() => {
        if (phase === "plan") {
          work.rules.recruit(hire, job);
          work.rules.apply(ruleChanges, job);
        }
        if (task) {
          const brief =
            task.owner === "Byte"
              ? task.brief
              : JSON.stringify({
                  brief: task.brief,
                  signals: signals().map((r) => ({
                    ...r,
                    feedback: r.feedback.length,
                  })),
                });
          if (
            !work.revise(task, brief) &&
            !work
              .list()
              .some(
                (t) =>
                  t.agent === task.owner &&
                  t.title === task.title &&
                  t.state === "running",
              )
          )
            work.assign(task.owner, task.title, brief, task.priority);
        }
        if (record)
          batch.auditId = Number(
            db
              .prepare("INSERT INTO studio_decisions(data) VALUES(?)")
              .run(JSON.stringify(record)).lastInsertRowid,
          );
        if (batch.auditId && phase === "review")
          db.prepare("UPDATE studio_decisions SET approved=? WHERE id=?").run(
            batch.pending.length,
            batch.auditId,
          );
        if (batch.auditId && phase === "publish")
          db.prepare(
            "UPDATE studio_decisions SET published=published+1 WHERE id=?",
          ).run(batch.auditId);
        if (phase === "review")
          for (const item of batch.pending) {
            item.job = work.queue(
              "Reel",
              "Render and publish · " + batch.videos[item.index]?.title,
            );
          }
        if (phase === "publish" && video && current) {
          const id = "reel-" + job;
          db.prepare("INSERT INTO draft_media(id,data) VALUES(?,?)").run(
            job,
            JSON.stringify(video),
          );
          db.prepare(
            "INSERT INTO clips(id,title,category,niche,tags,published,duration,payoffAt) VALUES(?,?,?,?,?,?,?,?)",
          ).run(
            id,
            video.title,
            video.category,
            video.niche,
            publicationTags(video),
            Date.now(),
            video.seconds,
            Math.floor(video.seconds / 2),
          );
          db.prepare(
            "INSERT INTO video_assets(clip,object_key) VALUES(?,?)",
          ).run(id, current.key);
          db.prepare(
            "INSERT INTO soundtrack(clip,sound,country,outfit,palette) VALUES(?,?,?,?,?)",
          ).run(id, video.audioId, video.country, video.outfit, video.palette);
          for (const [i, sound] of video.extra.entries())
            db.prepare("INSERT INTO extra_sounds VALUES(?,?,?)").run(
              id,
              i,
              sound,
            );
          db.prepare(
            "INSERT INTO production_scripts(clip,version,scene,setup,punchline) VALUES(?,?,?,?,?)",
          ).run(id, batch.version, video.scene, video.setup, video.punchline);
        }
        work.progress(job, "Complete", phase === "publish" ? "mp4" : null);
        work.finish(job, 0, summary);
        batch.job = null;
        batch.attempts = 0;
        batch.retry = 0;
        batch.paused = !single && !active();
        if (batch.phase === "done") batch.date = day();
        batch.status = labels[batch.phase];
        checkpoint(batch);
      });
    } catch {
      atomic(() => {
        const saved = single ? before : load();
        if (!saved) return;
        const reason = title + " failed";
        if (work.list().some((t) => t.id === job && t.state === "running"))
          work.finish(job, 1, reason);
        saved.attempts++;
        saved.retry =
          Date.now() +
          Math.min(3600000, 30000 * 2 ** Math.min(saved.attempts - 1, 7));
        saved.status = reason + " · retry scheduled";
        if (saved.pending.length > 1) {
          const item = saved.pending.shift();
          if (item) saved.pending.push(item);
        }
        checkpoint(saved);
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
    status: () => {
      const s = load();
      return productionStatus.parse(
        s ? { ...s, complete: s.phase === "done" } : null,
      );
    },
    close() {
      library.close();
      db.close();
    },
  };
}
