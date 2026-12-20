import type { Store } from "./database.ts";
import type { Task } from "../packages/core/src/activity.ts";
import { checks } from "./checks.ts";

type Assignment = {
  owner: string;
  title: string;
  priority: Task["priority"];
  mergeIds?: number[] | undefined;
};
const key = (title: string) =>
  title
    .replace(/ · Brief #\d+$/, "")
    .trim()
    .toLowerCase();
const eligible = (owner: string, title: string) =>
  owner !== "Pip" && !checks.test(title) && !title.startsWith("Render: ");

// Called inside the same write transaction as Pip's decision. Only standalone
// assignments have priorities. Never touch a production checkpoint or a live job.
export function planning(db: Store) {
  db.fixture(
    "CREATE TABLE IF NOT EXISTS queue_changes(job INTEGER REFERENCES work(id), changed INTEGER, previous TEXT, incoming TEXT)",
  );
  const pending = db.prepare(
    `SELECT w.id, coalesce(d.name,w.agent) owner,w.title,p.level priority,r.brief
 FROM slopskits.work w JOIN slopskits.priorities p USING(id) JOIN slopskits.runs r USING(id) LEFT JOIN slopskits.delegates d ON d.job=w.id
 WHERE w.state='queued' ORDER BY w.id` + (db.local ? "" : " FOR UPDATE OF w"),
  );
  async function rows() {
    return (await pending.all())
      .map((r) => ({
        id: Number(r.id),
        owner: String(r.owner),
        title: String(r.title),
        priority: String(r.priority),
        brief: String(r.brief),
      }))
      .filter((t) => eligible(t.owner, t.title));
  }
  return {
    async pendingTasks() {
      return (await rows()).map(({ id, owner, title, priority }) => ({
        id,
        owner,
        title,
        priority,
      }));
    },
    async revise(task: Assignment, brief: string) {
      if (!eligible(task.owner, task.title)) return;
      const group = (await rows()).filter(
        (t) =>
          t.owner === task.owner &&
          (task.mergeIds?.includes(t.id) ||
            (task.owner !== "Reel" && key(t.title) === key(task.title))),
      );
      const first = group[0];
      if (!first) return;
      const now = Date.now();
      await db
        .prepare("INSERT INTO slopskits.queue_changes VALUES(?,?,?,?)")
        .run(
          first.id,
          now,
          JSON.stringify(group),
          JSON.stringify({ task, brief }),
        );
      const scope = [
        ...new Set(
          [
            ...group.flatMap((t) => [t.title, ...t.brief.split("\n\n")]),
            brief,
          ].filter(Boolean),
        ),
      ].join("\n\n");
      const level =
        ["High", "Normal", "Low"].find(
          (p) => task.priority === p || group.some((t) => t.priority === p),
        ) ?? task.priority;
      await db
        .prepare("UPDATE slopskits.work SET title=? WHERE id=?")
        .run(task.title, first.id);
      await db
        .prepare("UPDATE slopskits.priorities SET level=? WHERE id=?")
        .run(level, first.id);
      await db
        .prepare("UPDATE slopskits.runs SET brief=?,stage=? WHERE id=?")
        .run(
          scope,
          "Pip updated scope" +
            (group.length > 1
              ? " · merged " +
                group
                  .slice(1)
                  .map((t) => "#" + t.id)
                  .join(", ")
              : ""),
          first.id,
        );
      for (const item of group.slice(1)) {
        await db
          .prepare(
            "UPDATE slopskits.work SET state='done',finished=?,result=? WHERE id=? AND state='queued'",
          )
          .run(now, "Merged by Pip into #" + first.id, item.id);
      }
      return first.id;
    },
  };
}
