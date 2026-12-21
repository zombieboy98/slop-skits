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
  {
    timeout = 180_000,
    binary = codexBinary(),
    onThread,
  }: {
    timeout?: number;
    binary?: string;
    onThread?: (id: string) => void;
  } = {},
) {
  const schema = join(scratch, "schema.json");
  writeFileSync(schema, JSON.stringify(z.toJSONSchema(response)));
  const output = join(scratch, "response.json");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      binary,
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
        timeout,
      },
    );
    let failure = "Codex unavailable";
    createInterface({ input: child.stdout }).on("line", (line) => {
      record?.(line);
      if (onThread && line.includes("thread.started")) {
        try {
          const event = z
            .object({ type: z.literal("thread.started"), thread_id: z.uuid() })
            .safeParse(JSON.parse(line));
          if (event.success) onThread(event.data.thread_id);
        } catch {
          /* Non-JSON diagnostics are ignored. */
        }
      }
      // Only retain a stable category. A provider's message can contain input.
      if (
        /"type"\s*:\s*"(?:error|turn\.failed)"/.test(line) &&
        line.includes("invalid_json_schema")
      )
        failure = "Model schema rejected";
    });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("close", (code) => {
      // The spawn timeout is the only place this worker kills the child.
      if (child.killed) reject(Error("Model timeout"));
      else if (code === 0) resolve();
      else reject(Error(failure));
    });
    child.stdin.end(prompt);
  });
  try {
    return response.parse(JSON.parse(readFileSync(output, "utf8")));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError)
      throw Error("Invalid model response", { cause: error });
    throw error;
  }
}

export function codexBinary() {
  const bundled =
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex";
  return existsSync(bundled) ? bundled : "codex";
}
