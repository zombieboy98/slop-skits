import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { openInbox } from "./store.ts";
const [mode, owner, title, ...rest] = process.argv.slice(2);
mkdirSync(".data", { recursive: true });
const db = openInbox(process.env.HQ_DB ?? ".data/hq.sqlite");
const work = db.work;
async function execute(id: number, cmd: string, args: string[]) {
  work.start(id);
  const timer = setInterval(() => work.beat(id), 5000);
  try {
    const code = await new Promise<number>((resolve) => {
      const child = spawn(cmd, args, { stdio: "inherit", shell: false });
      child.once("error", () => resolve(127));
      child.once("exit", (code) => resolve(code ?? 1));
    });
    work.finish(id, code);
    process.exitCode = code;
  } finally {
    clearInterval(timer);
  }
}
try {
  if (mode === "queue" && owner && title)
    console.log(work.assign(owner, title));
  else if (mode === "run" && owner && title && rest[0])
    await execute(work.queue(owner, title), rest[0], rest.slice(1));
  else if (mode === "start" && owner && title)
    await execute(Number(owner), title, rest);
  else if (mode === "list") console.table(work.list());
  else
    throw Error(
      "Use queue <agent> <title>, run <agent> <title> <command...>, start <id> <command...>, or list",
    );
} finally {
  db.close();
}
