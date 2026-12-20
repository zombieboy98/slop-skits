import { meter } from "./tokens.ts";
import { openWork } from "./work.ts";
import { DatabaseSync } from "node:sqlite";
import {
  inbox,
  submission,
  action,
  discussion,
  type Discussion,
  type ResponsePlan,
} from "../packages/core/src/contracts.ts";
import { fallback } from "./interview.ts";
function initial(message: string): Discussion {
  return {
    turns: [],
    reply: fallback(message, []),
    source: "local",
    approved: false,
    pending: null,
  };
}
export function openInbox(path: string) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  const work = openWork(db);
  db.exec(`
 CREATE TABLE IF NOT EXISTS discussions(id INTEGER PRIMARY KEY REFERENCES requests(id),revision INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);`);

  const create = db.prepare(
    "INSERT OR IGNORE INTO discussions(id,data) VALUES(?,?)",
  );
  for (const row of db
    .prepare(
      "SELECT id,message FROM requests WHERE id NOT IN (SELECT id FROM discussions)",
    )
    .all())
    create.run(row.id ?? null, JSON.stringify(initial(String(row.message))));
  const query =
    "SELECT r.id,r.message,r.created,d.revision,d.data FROM requests r JOIN discussions d ON r.id=d.id";
  function read(rows: ReturnType<ReturnType<typeof db.prepare>["all"]>) {
    return inbox.parse(
      rows.map((r) => ({
        ...r,
        thread: discussion.parse(JSON.parse(String(r.data))),
      })),
    );
  }
  function save(id: number, thread: Discussion) {
    db.prepare(
      "UPDATE discussions SET revision=revision+1,data=? WHERE id=?",
    ).run(JSON.stringify(thread), id);
  }
  function queuePlan(id: number, thread: Discussion) {
    for (const task of thread.reply.plan) {
      const title = task.title + " · Brief #" + id;
      if (work.revise({ ...task, title }, thread.reply.brief)) continue;
      work.assign(task.owner, title, thread.reply.brief, task.priority);
    }
    thread.approved = true;
  }
  function atomic<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return {
    work,
    tokens: meter(db),
    add(input: unknown) {
      return atomic(() => {
        const { message } = submission.parse(input);
        const id = Number(
          db
            .prepare("INSERT INTO requests(message,created) VALUES (?,?)")
            .run(message, Date.now()).lastInsertRowid,
        );
        create.run(id, JSON.stringify(initial(message)));
        return id;
      });
    },
    act(input: unknown) {
      return atomic(() => {
        const { id, revision, answer, approve } = action.parse(input);
        const row = read(db.prepare(query + " WHERE r.id=?").all(id))[0];
        if (
          !row ||
          revision !== row.revision ||
          row.thread.approved ||
          row.thread.pending
        )
          throw Error("Stale discussion");
        const { thread } = row;
        if (approve) {
          if (
            !thread.turns.length ||
            thread.reply.question ||
            !thread.reply.plan.length
          )
            throw Error("Still clarifying");
          queuePlan(id, thread);
        } else if (answer) {
          thread.turns.push({
            question: thread.reply.question || "Revision requested",
            answer,
          });
          thread.reply = fallback(row.message, thread.turns);
          thread.source = "local";
        }
        save(id, thread);
        return id;
      });
    },
    schedule(id: number) {
      return atomic(() => {
        const r = read(db.prepare(query + " WHERE r.id=?").all(id))[0];
        if (!r || r.thread.approved || r.thread.pending) return;
        r.thread.pending = work.queue(
          "Pip",
          "Clarify brief #" + id + " · " + r.message.slice(0, 95),
        );
        save(id, r.thread);
      });
    },
    async ask(
      id: number,
      ask: (
        message: string,
        turns: Discussion["turns"],
      ) => Promise<ResponsePlan>,
      notify: () => void,
    ) {
      const row = atomic(() => {
        const r = read(db.prepare(query + " WHERE r.id=?").all(id))[0];
        if (!r || r.thread.approved || !r.thread.pending) return;
        work.start(r.thread.pending);
        return r;
      });
      if (!row || !row.thread.pending) return;
      const job = row.thread.pending;
      notify();
      const timer = setInterval(() => work.beat(job), 5000);
      try {
        row.thread.reply = await ask(row.message, row.thread.turns);
        row.thread.source = "codex";
      } catch {
        row.thread.source = "local";
      } finally {
        clearInterval(timer);
      }
      atomic(() => {
        if (
          row.thread.source === "codex" &&
          !row.thread.reply.question &&
          row.thread.reply.brief.trim()
        ) {
          db.exec("SAVEPOINT policy_update");
          try {
            work.rules.recruit(row.thread.reply.hire, job);
            for (const task of row.thread.reply.plan)
              work.rules.current(task.owner);
            work.rules.apply(row.thread.reply.ruleChanges, job);
            db.exec("RELEASE policy_update");
          } catch {
            db.exec("ROLLBACK TO policy_update; RELEASE policy_update");
            row.thread.reply = {
              question:
                "The rules changed or the version was invalid. What should I reconsider?",
              choices: ["Review the latest version"],
              hire: null,
              ruleChanges: [],
              brief: "",
              plan: [],
            };
          }
        }
        work.finish(
          job,
          row.thread.source === "codex" ? 0 : 1,
          row.thread.source === "codex"
            ? "PM response ready"
            : "Local questions used",
        );
        if (
          row.thread.source === "codex" &&
          !row.thread.reply.question &&
          row.thread.reply.brief.trim() &&
          (row.thread.reply.hire ||
            row.thread.reply.plan.length ||
            row.thread.reply.ruleChanges.length)
        )
          queuePlan(id, row.thread);
        row.thread.pending = null;
        save(id, row.thread);
      });
      notify();
    },
    list() {
      db.exec(`UPDATE discussions SET data=json_set(data,'$.pending',NULL),revision=revision+1
      WHERE json_extract(data,'$.pending') IN (SELECT id FROM work WHERE state='interrupted')`);

      return read(db.prepare(query + " ORDER BY r.id DESC LIMIT 100").all());
    },
    close() {
      db.close();
    },
  };
}
