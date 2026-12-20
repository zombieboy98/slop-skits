import { planning } from "./planning.ts";
import { employeePolicies } from "./policies.ts";
import type { DatabaseSync } from "node:sqlite";
import {
  agent,
  tasks,
  priority,
  commitSha,
} from "../packages/core/src/activity.ts";
import { submission } from "../packages/core/src/contracts.ts";
export function openWork(db: DatabaseSync) {
  db.exec(`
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
  const rules = employeePolicies(db);
  const expire = db.prepare(
    "UPDATE work SET state='interrupted',finished=?,result='Worker heartbeat lost' WHERE state='running' AND heartbeat<?",
  );
  const recent =
    db.prepare(`SELECT id,coalesce((SELECT name FROM delegates WHERE job=work.id),agent) agent,title,CASE WHEN state='done' AND started IS NULL AND result LIKE 'Merged by Pip into #%' THEN 'merged' ELSE state END state,created,started,finished,result,(SELECT sha FROM deliveries WHERE job=work.id) "commit",(SELECT version FROM job_rules WHERE job=work.id) ruleVersion,coalesce((SELECT level FROM priorities WHERE id=work.id),'Normal') priority,(SELECT stage FROM runs WHERE runs.id=work.id) stage,(SELECT artifact FROM runs WHERE runs.id=work.id) artifact FROM work WHERE finished IS NULL OR id IN
 (SELECT id FROM work WHERE agent='Pip' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 OR id IN (SELECT id FROM work WHERE agent='Byte' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 OR id IN (SELECT id FROM work WHERE agent='Reel' AND finished IS NOT NULL ORDER BY finished DESC LIMIT 50)
 ORDER BY finished DESC, CASE WHEN state='queued' THEN 1 ELSE 0 END,id ASC`);
  return {
    ...planning(db),
    memos() {
      return db
        .prepare(
          "SELECT name,result FROM delegates JOIN work ON job=id WHERE state='done' ORDER BY finished DESC LIMIT 3",
        )
        .all();
    },
    rules,
    queue(owner: string, title: string) {
      agent.parse(owner);
      const specialist = !["Pip", "Byte", "Reel"].includes(owner);
      if (specialist) rules.current(owner);
      // Advisory jobs share Byte's execution slot.
      const id = Number(
        db
          .prepare("INSERT INTO work(agent,title,created) VALUES(?,?,?)")
          .run(
            specialist ? "Byte" : owner,
            submission.parse({ message: title }).message,
            Date.now(),
          ).lastInsertRowid,
      );
      if (specialist)
        db.prepare("INSERT INTO delegates VALUES(?,?)").run(id, owner);
      return id;
    },
    assign(owner: string, title: string, brief = "", level = "Normal") {
      const value = priority.parse(level);
      const id = this.queue(owner, title);
      db.prepare("INSERT INTO priorities VALUES(?,?)").run(id, value);
      db.prepare("INSERT INTO runs(id,brief) VALUES(?,?)").run(id, brief);
      return id;
    },
    used(day: string) {
      return Number(
        db.prepare("SELECT count(*) n FROM runs WHERE modelDay=?").get(day)?.n,
      );
    },
    claim(id: number, day: string, model: boolean) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const row = db
          .prepare(
            "SELECT brief FROM runs JOIN work USING(id) WHERE id=? AND state='queued' AND NOT EXISTS(SELECT 1 FROM work busy WHERE busy.agent=work.agent AND busy.state='running')",
          )
          .get(id);
        if (!row) {
          db.exec("COMMIT");
          return;
        }
        this.start(id);
        db.prepare(
          "UPDATE runs SET stage='Starting',modelDay=? WHERE id=?",
        ).run(model ? day : null, id);
        db.exec("COMMIT");
        return { brief: String(row.brief) };
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    progress(id: number, stage: string, artifact: string | null = null) {
      db.prepare(
        "UPDATE runs SET stage=?,artifact=? WHERE id=? AND EXISTS(SELECT 1 FROM work WHERE id=? AND state='running')",
      ).run(stage, artifact, id, id);
    },
    start(id: number) {
      const now = Date.now();
      expire.run(now, now - 30000);
      if (
        !db
          .prepare(
            "UPDATE work SET started=?,heartbeat=?,state='running' WHERE id=? AND state='queued'",
          )
          .run(now, now, id).changes
      )
        throw Error("Expected a queued task");
      rules.pin(
        id,
        String(
          db
            .prepare(
              "SELECT coalesce((SELECT name FROM delegates WHERE job=work.id),agent) agent FROM work WHERE id=?",
            )
            .get(id)?.agent,
        ),
      );
    },
    beat(id: number) {
      db.prepare(
        "UPDATE work SET heartbeat=? WHERE id=? AND state='running'",
      ).run(Date.now(), id);
    },
    delivered(id: number, sha: string, summary: string) {
      db.exec("SAVEPOINT delivery");
      try {
        db.prepare("INSERT INTO deliveries(job,sha) VALUES(?,?)").run(
          id,
          commitSha.parse(sha),
        );
        this.progress(id, "Complete", "patch");
        this.finish(id, 0, summary);
        db.exec("RELEASE delivery");
      } catch (error) {
        db.exec("ROLLBACK TO delivery; RELEASE delivery");
        throw error;
      }
    },
    finish(id: number, code: number, detail = "Exit " + code) {
      if (
        !db
          .prepare(
            "UPDATE work SET state=?,finished=?,result=? WHERE id=? AND state='running'",
          )
          .run(code === 0 ? "done" : "failed", Date.now(), detail, id).changes
      )
        throw Error("Expected a running task");
    },
    list(now = Date.now()) {
      expire.run(now, now - 30000);
      const ranks = { High: 0, Normal: 1, Low: 2 };
      return tasks
        .parse(recent.all())
        .sort((a, b) =>
          a.state === "queued" && b.state === "queued"
            ? ranks[a.priority] - ranks[b.priority] || a.id - b.id
            : 0,
        );
    },
  };
}
