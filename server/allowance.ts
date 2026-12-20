import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { z } from "zod";
import { allowance, type Allowance } from "../packages/core/src/shift.ts";
import { codexBinary } from "./model.ts";

const bucket = z.object({
  limitId: z.string().nullish(),
  primary: z.unknown().optional(),
  secondary: z.unknown().optional(),
});
const snapshot = z.object({
  rateLimitsByLimitId: z.object({ codex: bucket.optional() }).nullish(),
  rateLimits: bucket.optional(),
});
export function fiveHour(data: unknown, now = Date.now()): Allowance | null {
  const result = snapshot.safeParse(data);
  if (!result.success) return null;
  const limits =
    result.data.rateLimitsByLimitId?.codex ?? result.data.rateLimits;
  if (!limits || (limits.limitId && limits.limitId !== "codex")) return null;
  for (const slot of [limits.primary, limits.secondary]) {
    const parsed = allowance.safeParse(slot);
    if (
      parsed.success &&
      (!parsed.data.resetsAt || parsed.data.resetsAt * 1000 > now)
    )
      return parsed.data;
  }
  return null;
}

// Read account metadata over local stdio. Never start a model turn or relay the raw response.
export function readAllowance(): Promise<Allowance | null> {
  return new Promise((resolve) => {
    const child = spawn(codexBinary(), ["app-server"], {
      env: { HOME: process.env.HOME, PATH: process.env.PATH },
      stdio: ["pipe", "pipe", "ignore"],
    });
    const lines = createInterface({ input: child.stdout });
    const timeout = setTimeout(() => finish(null), 12000);
    function finish(value: Allowance | null) {
      clearTimeout(timeout);
      resolve(value);
      lines.close();
      child.stdin.end();
      child.kill();
    }
    const send = (message: unknown) =>
      child.stdin.write(JSON.stringify(message) + "\n");
    child.once("error", () => finish(null));
    child.stdin.on("error", () => finish(null));
    child.once("close", () => finish(null));
    lines.on("line", (line) => {
      try {
        const reply = z
          .object({ id: z.number(), result: z.unknown() })
          .safeParse(JSON.parse(line));
        if (!reply.success) return;
        if (reply.data.id === 1) {
          send({ method: "initialized", params: {} });
          send({ id: 2, method: "account/rateLimits/read" });
        } else if (reply.data.id === 2) finish(fiveHour(reply.data.result));
      } catch {
        finish(null);
      }
    });
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: { name: "slop_skits", title: "Studio", version: "1.0.0" },
      },
    });
  });
}
