import type { openWork } from "../work.ts";
import { execute, mode } from "./dispatch.ts";
export function day() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}
export function scheduler(
  work: Awaited<ReturnType<typeof openWork>>,
  aiEnabled: boolean,
  notify: () => void,
  run = execute,
) {
  let claiming = false;
  async function tick() {
    if (claiming) return;
    claiming = true;
    const snapshot = await work.list().finally(() => {
      claiming = false;
    });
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
          const lease = await work.claim(task.id, day(), model);
          if (!lease) continue;
          const stage = async (value: string) => {
            await work.progress(task.id, value);
            notify();
          };
          const timer = setInterval(() => {
            void work
              .beat(task.id)
              .catch(() => console.error("Heartbeat unavailable"));
          }, 5000);
          let current = "Starting";
          try {
            const result = await run({
              task,
              brief: lease.brief,
              policy: (await work.rules.forJob(task.id))?.instructions ?? "",
              stage: (value) => {
                current = value;
                void stage(value).catch(() =>
                  console.error("Progress update failed"),
                );
              },
            });
            if (task.agent === "Byte" && result.artifact === "patch") {
              if (!result.commit) throw Error("Unverified delivery");
              await work.delivered(task.id, result.commit, result.summary);
            } else {
              await work.progress(task.id, "Complete", result.artifact);
              await work.finish(task.id, 0, result.summary);
            }
          } catch {
            if (
              (await work.list()).some(
                (t) => t.id === task.id && t.state === "running",
              )
            )
              await work.finish(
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
