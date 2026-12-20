import { meter } from "./tokens.ts";
import { openWork } from "./work.ts";
import { database, type Store } from "./database.ts";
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
const query =
  "SELECT r.id,r.message,r.created,d.revision,d.data FROM slopskits.requests r JOIN slopskits.discussions d ON r.id=d.id";
function read(rows: Awaited<ReturnType<ReturnType<Store["prepare"]>["all"]>>) {
  return inbox.parse(
    rows.map((r) => ({
      ...r,
      thread: discussion.parse(JSON.parse(String(r.data))),
    })),
  );
}
export async function readInbox(db: Store) {
  return read(await db.prepare(query + " ORDER BY r.id DESC LIMIT 100").all());
}
export async function openInbox(path?: string) {
  const db = await database(path);
  const work = await openWork(db);
  db.fixture(`
 CREATE TABLE IF NOT EXISTS inbox_submissions(token TEXT PRIMARY KEY,request_id INTEGER UNIQUE REFERENCES requests(id));
 CREATE TABLE IF NOT EXISTS discussions(id INTEGER PRIMARY KEY REFERENCES requests(id),revision INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);`);

  const create = db.prepare(
    "INSERT INTO slopskits.discussions(id,data) VALUES(?,?) ON CONFLICT DO NOTHING",
  );
  for (const row of await db
    .prepare(
      "SELECT id,message FROM slopskits.requests WHERE id NOT IN (SELECT id FROM slopskits.discussions)",
    )
    .all())
    await create.run(
      row.id ?? null,
      JSON.stringify(initial(String(row.message))),
    );
  async function save(id: number, thread: Discussion) {
    await db
      .prepare(
        "UPDATE slopskits.discussions SET revision=revision+1,data=? WHERE id=?",
      )
      .run(JSON.stringify(thread), id);
  }
  async function queuePlan(id: number, thread: Discussion) {
    for (const task of thread.reply.plan) {
      const title = task.title + " · Brief #" + id;
      if (await work.revise({ ...task, title }, thread.reply.brief)) continue;
      await work.assign(task.owner, title, thread.reply.brief, task.priority);
    }
    thread.approved = true;
  }
  async function enqueue(id: number, thread: Discussion) {
    if (thread.approved || thread.pending) return;
    const row = await db
      .prepare("SELECT message FROM slopskits.requests WHERE id=?")
      .get(id);
    thread.pending = await work.queue(
      "Pip",
      "Clarify brief #" + id + " · " + String(row?.message).slice(0, 95),
    );
  }
  const atomic = async <T>(fn: () => Promise<T>) => await db.atomic(fn);
  return {
    work,
    tokens: meter(db),
    async add(input: unknown, schedule = false, token?: string) {
      return await atomic(async () => {
        const { message } = submission.parse(input);
        if (token) {
          const inserted = await db
            .prepare(
              "INSERT INTO slopskits.inbox_submissions(token) VALUES(?) ON CONFLICT DO NOTHING",
            )
            .run(token);
          if (!inserted.changes) {
            const prior = await db
              .prepare(
                "SELECT r.id,r.message FROM slopskits.requests r JOIN slopskits.inbox_submissions s ON r.id=s.request_id WHERE s.token=?",
              )
              .get(token);
            if (!prior || prior.message !== message)
              throw Error("Conflicting submission");
            return Number(prior.id);
          }
        }
        const id = Number(
          (
            await db
              .prepare(
                "INSERT INTO slopskits.requests(message,created) VALUES (?,?) RETURNING id",
              )
              .run(message, Date.now())
          ).lastInsertRowid,
        );
        if (token)
          await db
            .prepare(
              "UPDATE slopskits.inbox_submissions SET request_id=? WHERE token=?",
            )
            .run(id, token);
        const thread = initial(message);
        if (schedule) await enqueue(id, thread);
        await create.run(id, JSON.stringify(thread));
        return id;
      });
    },
    async act(input: unknown, schedule = false) {
      return await atomic(async () => {
        const { id, revision, answer, approve } = action.parse(input);
        const row = read(
          await db
            .prepare(
              query + " WHERE r.id=?" + (db.local ? "" : " FOR UPDATE OF d"),
            )
            .all(id),
        )[0];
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
          await queuePlan(id, thread);
        } else if (answer) {
          thread.turns.push({
            question: thread.reply.question || "Revision requested",
            answer,
          });
          thread.reply = fallback(row.message, thread.turns);
          thread.source = "local";
        }
        if (schedule) await enqueue(id, thread);
        await save(id, thread);
        return id;
      });
    },
    async schedule(id: number) {
      return await atomic(async () => {
        const r = read(
          await db
            .prepare(
              query + " WHERE r.id=?" + (db.local ? "" : " FOR UPDATE OF d"),
            )
            .all(id),
        )[0];
        if (!r || r.thread.approved || r.thread.pending) return;
        await enqueue(id, r.thread);
        await save(id, r.thread);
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
      const row = await atomic(async () => {
        const r = read(
          await db
            .prepare(
              query + " WHERE r.id=?" + (db.local ? "" : " FOR UPDATE OF d"),
            )
            .all(id),
        )[0];
        if (!r || r.thread.approved || !r.thread.pending) return;
        await work.start(r.thread.pending);
        return r;
      });
      if (!row || !row.thread.pending) return;
      const job = row.thread.pending;
      notify();
      const timer = setInterval(() => {
        void work.beat(job).catch(() => console.error("Heartbeat unavailable"));
      }, 5000);
      try {
        row.thread.reply = await ask(row.message, row.thread.turns);
        row.thread.source = "codex";
      } catch {
        row.thread.source = "local";
      } finally {
        clearInterval(timer);
      }
      await atomic(async () => {
        if (
          row.thread.source === "codex" &&
          !row.thread.reply.question &&
          row.thread.reply.brief.trim()
        ) {
          await db.exec("SAVEPOINT policy_update");
          try {
            await work.rules.recruit(row.thread.reply.hire, job);
            for (const task of row.thread.reply.plan)
              await work.rules.current(task.owner);
            await work.rules.apply(row.thread.reply.ruleChanges, job);
            await db.exec("RELEASE policy_update");
          } catch {
            await db.exec("ROLLBACK TO policy_update; RELEASE policy_update");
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
        await work.finish(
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
          await queuePlan(id, row.thread);
        row.thread.pending = null;
        await save(id, row.thread);
      });
      notify();
    },
    async list() {
      await db.exec(
        db.local
          ? `UPDATE discussions SET data=json_set(data,'$.pending',NULL),revision=revision+1
      WHERE json_extract(data,'$.pending') IN (SELECT id FROM work WHERE state='interrupted')`
          : `UPDATE slopskits.discussions SET data=jsonb_set(data::jsonb,'{pending}','null')::text,revision=revision+1 WHERE (data::jsonb->>'pending')::int IN (SELECT id FROM slopskits.work WHERE state='interrupted')`,
      );

      return readInbox(db);
    },
    close() {
      db.close();
    },
  };
}
