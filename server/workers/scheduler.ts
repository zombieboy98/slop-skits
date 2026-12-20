import type { openWork } from "../work.ts";
import { execute, mode } from "./dispatch.ts";
export function day() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}
export function scheduler(
  work: ReturnType<typeof openWork>,
  aiEnabled: boolean,
  notify: () => void,
  run = execute,
) {
  async function tick() {
    const snapshot = work.list();
    await Promise.all(
      [
        ...new Set(
          snapshot
            .filter((t) => t.agent !== "Pip" && t.state === "queued")
            .map((t) => t.agent),
        ),
      ].map(async (owner) => {
        if (snapshot.some((t) => t.agent === owner && t.state === "running"))
          return;
        for (const task of snapshot) {
          if (task.agent !== owner || task.state !== "queued") continue;
          const model = mode(task) === "model";
          if (model && !aiEnabled) continue;
          const lease = work.claim(task.id, day(), model);
          if (!lease) continue;
          const stage = (value: string) => {
            work.progress(task.id, value);
            notify();
          };
          const timer = setInterval(() => work.beat(task.id), 5000);
          let current = "Starting";
          try {
            const result = await run({
              task,
              brief: lease.brief,
              policy: work.rules.forJob(task.id)?.instructions ?? "",
              stage: (value) => {
                current = value;
                stage(value);
              },
            });
            if (task.agent === "Byte" && result.artifact === "patch") {
              if (!result.commit) throw Error("Unverified delivery");
              work.delivered(task.id, result.commit, result.summary);
            } else {
              work.progress(task.id, "Complete", result.artifact);
              work.finish(task.id, 0, result.summary);
            }
          } catch {
            if (
              work.list().some((t) => t.id === task.id && t.state === "running")
            )
              work.finish(
                task.id,
                1,
                current + " failed · review before retry",
              );
          } finally {
            clearInterval(timer);
            notify();
          }
          break;
        }
      }),
    );
  }
  return tick;
}
