import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
let record: ((line: string) => void) | undefined;
export function trackUsage(sink: (line: string) => void) {
  record = sink;
}
export async function structured<T>(
  dir: string,
  prompt: string,
  response: z.ZodType<T>,
  scratch = dir,
) {
  const schema = join(scratch, "schema.json");
  writeFileSync(schema, JSON.stringify(z.toJSONSchema(response)));
  const output = join(scratch, "response.json");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      codexBinary(),
      [
        "exec",
        "--ephemeral",
        "--json",
        "--output-last-message",
        output,
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--output-schema",
        schema,
        "-",
      ],
      {
        cwd: dir,
        env: { HOME: process.env.HOME, PATH: process.env.PATH },
        stdio: ["pipe", "pipe", "ignore"],
        timeout: 180000,
      },
    );
    createInterface({ input: child.stdout }).on("line", (line) =>
      record?.(line),
    );
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(Error("Codex unavailable")),
    );
    child.stdin.end(prompt);
  });
  return response.parse(JSON.parse(readFileSync(output, "utf8")));
}

export function codexBinary() {
  const bundled =
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex";
  return existsSync(bundled) ? bundled : "codex";
}
