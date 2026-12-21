import { planning } from "./planning.ts";
import { employeePolicies } from "./policies.ts";
import type { Store } from "./database.ts";
import {
  agent,
  tasks,
  priority,
  commitSha,
  canRetryByte,
} from "../packages/core/src/activity.ts";
import { submission } from "../packages/core/src/contracts.ts";
export async function openWork(db: Store) {
  db.fixture(`
 CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, message TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued' CHECK(state='queued'));
 CREATE TABLE IF NOT EXISTS work(
 id INTEGER PRIMARY KEY, agent TEXT NOT NULL CHECK(agent IN ('Pip','Reel','Byte')),
 title TEXT NOT NULL, created INTEGER NOT NULL, started INTEGER, heartbeat INTEGER, finished INTEGER,
 result TEXT, request INTEGER UNIQUE REFERENCES requests(id),
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','done','failed','interrupted')));
 CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY REFERENCES work(id),brief TEXT NOT NULL,stage TEXT,artifact TEXT,modelDay TEXT);
 CREATE TABLE IF NOT EXISTS deliveries(job INTEGER PRIMARY KEY REFERENCES work(id),sha TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS priorities(id INTEGER PRIMARY KEY REFERENCES work(id),level TEXT NOT NULL);
 UPDATE runs SET stage=NULL WHERE stage='Daily AI limit reached' AND id IN (SELECT id FROM work WHERE state='queued');
 CREATE INDEX IF NOT EXISTS run_budget ON runs(modelDay);
 CREATE UNIQUE INDEX IF NOT EXISTS one_active ON work(agent) WHERE state='running';
 CREATE INDEX IF NOT EXISTS work_history ON work(agent,finished DESC);
 `);
  const rules = await employeePolicies(db);
  const expire = db.prepare(
    "UPDATE slopskits.work SET state='interrupted',finished=?,result='Worker heartbeat lost' WHERE state='running' AND heartbeat<?",
  );
  return {
    ...planning(db),
    async queued(pip: boolean) {
      const condition = pip ? "agent='Pip'" : "agent<>'Pip'";
      return !!(await db
        .prepare(
          "SELECT 1 FROM slopskits.work WHERE state='queued' AND " +
            condition +
            " LIMIT 1",
        )
        .get());
    },
    async memos() {
      return await db
        .prepare(
          "SELECT name,result FROM slopskits.delegates JOIN slopskits.work ON job=id WHERE state='done' ORDER BY finished DESC LIMIT 3",
        )
        .all();
    },
    rules,
    async queue(owner: string, title: string) {
      agent.parse(owner);
      const specialist = !["Pip", "Byte", "Reel"].includes(owner);
      if (specialist) await rules.current(owner);
      // Advisory jobs share Byte's execution slot.
      const id = Number(
        (
          await db
            .prepare(
              "INSERT INTO slopskits.work(agent,title,created) VALUES(?,?,?) RETURNING id",
            )
            .run(
              specialist ? "Byte" : owner,
              submission.parse({ message: title }).message,
              Date.now(),
            )
        ).lastInsertRowid,
      );
      if (specialist)
        await db
          .prepare("INSERT INTO slopskits.delegates VALUES(?,?)")
          .run(id, owner);
      return id;
    },
    async assign(owner: string, title: string, brief = "", level = "Normal") {
      const value = priority.parse(level);
      const id = await this.queue(owner, title);
      await db
        .prepare("INSERT INTO slopskits.priorities VALUES(?,?)")
        .run(id, value);
      await db
        .prepare("INSERT INTO slopskits.runs(id,brief) VALUES(?,?)")
        .run(id, brief);
      return id;
    },
    async retryByte(id: number) {
      return db.atomic(async () => {
        // Serialize clicks across tabs. Recheck for a newer attempt after locking.
        const source = await db
          .prepare(
            "SELECT r.brief FROM slopskits.work w JOIN slopskits.runs r USING(id) WHERE w.id=? AND w.agent='Byte' AND w.state='failed'" +
              (db.local ? "" : " FOR UPDATE OF w"),
          )
          .get(id);
        if (!source) return null;
        const task = (await readTasks(db)).find((t) => t.id === id);
        if (!task || !canRetryByte(task)) return null;
        const newer = await db
          .prepare(
            "SELECT id FROM slopskits.work WHERE agent='Byte' AND title=? AND id>? LIMIT 1",
          )
          .get(task.title, id);
        if (newer) return null;
        return this.assign(
          "Byte",
          task.title,
          String(source.brief),
          task.priority,
        );
      });
    },
    async used(day: string) {
      return Number(
        (
          await db
            .prepare('SELECT count(*) n FROM slopskits.runs WHERE "modelDay"=?')
            .get(day)
        )?.n,
      );
    },
    async claim(id: number, day: string, model: boolean) {
      return await db.atomic(async () => {
        const row = await db
          .prepare(
            "SELECT brief FROM slopskits.runs JOIN slopskits.work USING(id) WHERE id=? AND state='queued' AND NOT EXISTS(SELECT 1 FROM slopskits.work busy WHERE busy.agent=work.agent AND busy.state='running')" +
              (db.local ? "" : " FOR UPDATE OF work SKIP LOCKED"),
          )
          .get(id);
        if (!row) {
          return;
        }
        await this.start(id);
        await db
          .prepare(
            "UPDATE slopskits.runs SET stage='Starting',\"modelDay\"=? WHERE id=?",
          )
          .run(model ? day : null, id);

        return { brief: String(row.brief) };
      });
    },
    async progress(id: number, stage: string, artifact: string | null = null) {
      await db
        .prepare(
          "UPDATE slopskits.runs SET stage=?,artifact=? WHERE id=? AND EXISTS(SELECT 1 FROM slopskits.work WHERE id=? AND state='running')",
        )
        .run(stage, artifact, id, id);
    },
    async start(id: number) {
      const now = Date.now();
      await expire.run(now, now - 30000);
      if (
        !(
          await db
            .prepare(
              "UPDATE slopskits.work SET started=?,heartbeat=?,state='running' WHERE id=? AND state='queued'",
            )
            .run(now, now, id)
        ).changes
      )
        throw Error("Expected a queued task");
      await rules.pin(
        id,
        String(
          (
            await db
              .prepare(
                "SELECT coalesce((SELECT name FROM slopskits.delegates WHERE job=work.id),agent) agent FROM slopskits.work WHERE id=?",
              )
              .get(id)
          )?.agent,
        ),
      );
    },
    async beat(id: number) {
      await db
        .prepare(
          "UPDATE slopskits.work SET heartbeat=? WHERE id=? AND state='running'",
        )
        .run(Date.now(), id);
    },
    async delivered(
      id: number,
      sha: string,
      summary: string,
      artifact: "patch" | null = "patch",
    ) {
      return await db.atomic(async () => {
        await db
          .prepare("INSERT INTO slopskits.deliveries(job,sha) VALUES(?,?)")
          .run(id, commitSha.parse(sha));
        await this.progress(id, "Complete", artifact);
        await this.finish(id, 0, summary);
      });
    },
    async finish(id: number, code: number, detail = "Exit " + code) {
      if (
        !(
          await db
            .prepare(
              "UPDATE slopskits.work SET state=?,finished=?,result=? WHERE id=? AND state='running'",
            )
            .run(code === 0 ? "done" : "failed", Date.now(), detail, id)
        ).changes
      )
        throw Error("Expected a running task");
    },
    async list(now = Date.now()) {
      await expire.run(now, now - 30000);
      return readTasks(db);
    },
  };
}

export async function readTasks(db: Store) {
  const recent =
    db.prepare(`SELECT id,coalesce((SELECT name FROM slopskits.delegates WHERE job=work.id),agent) agent,title,CASE WHEN state='done' AND started IS NULL AND result LIKE 'Merged by Pip into #%' THEN 'merged' ELSE state END state,created,started,finished,result,(SELECT sha FROM slopskits.deliveries WHERE job=work.id) "commit",(SELECT version FROM slopskits.job_rules WHERE job=work.id) "ruleVersion",coalesce((SELECT level FROM slopskits.priorities WHERE id=work.id),'Normal') priority,(SELECT stage FROM slopskits.runs WHERE runs.id=work.id) stage,(SELECT artifact FROM slopskits.runs WHERE runs.id=work.id) artifact FROM slopskits.work WHERE finished IS NULL OR id IN
 (SELECT id FROM slopskits.work WHERE agent='Pip' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 OR id IN (SELECT id FROM slopskits.work WHERE agent='Byte' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 OR id IN (SELECT id FROM slopskits.work WHERE agent='Reel' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 ORDER BY finished DESC NULLS LAST, CASE WHEN state='queued' THEN 1 ELSE 0 END,id ASC`);
  const ranks = { High: 0, Normal: 1, Low: 2 };
  return tasks
    .parse(await recent.all())
    .sort((a, b) =>
      a.state === "queued" && b.state === "queued"
        ? ranks[a.priority] - ranks[b.priority] || a.id - b.id
        : 0,
    );
}
