import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  cpSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
} from "node:fs";
import { join, dirname, resolve } from "node:path";
import { z } from "zod";
import { structured } from "../model.ts";
const execute = promisify(execFile);
const changes = z.object({
  subject: z
    .string()
    .trim()
    .min(5)
    .max(72)
    .regex(/^[^\r\n]+$/),
  summary: z.string().min(1).max(350),
  edits: z
    .array(
      z.object({ file: z.string(), before: z.string(), after: z.string() }),
    )
    .min(1)
    .max(16),
});
export function applyEdits(
  dir: string,
  edits: z.infer<typeof changes>["edits"],
) {
  for (const { file, before, after } of edits) {
    if (
      !/^(apps\/(feed|hq)\/src|packages\/core\/src|server|api|tests)\/(?:[\w-]+\/)*[\w.-]+\.(tsx?|css)$/.test(
        file,
      )
    )
      throw Error("Invalid path");
    if (
      [
        "server/release.ts",
        "server/workers/delivery.ts",
        "server/workers/byte.ts",
        "server/workers/dispatch.ts",
        "server/check-client.ts",
      ].includes(file)
    )
      throw Error("Protected release code");
    const path = join(dir, file);
    if (!before) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, after, { flag: "wx" });
      continue;
    }
    const source = readFileSync(path, "utf8");
    if (source.split(before).length !== 2) throw Error("Expected one match");
    writeFileSync(
      path,
      source.replace(before, () => after),
    );
  }
}
export async function byte(
  dir: string,
  prompt: string,
  file: string,
  stage: (value: string) => void,
) {
  const opts = { cwd: dir, timeout: 90000 };
  for (const path of [
    "api",
    "apps/hq/src",
    "apps/feed/src",
    "packages/core/src",
    "server",
    "tests",
    "tsconfig.json",
    "package.json",
  ]) {
    cpSync(path, join(dir, path), {
      recursive: true,
      filter: (src) =>
        !src.split("/").at(-1)?.startsWith(".") &&
        !lstatSync(src).isSymbolicLink(),
    });
  }
  await execute("git", ["init", "-q"], opts);
  await execute("git", ["add", "."], opts);
  const plan = await structured(
    dir,
    "Implement only the assigned task. Include appropriate regression tests. Keep one feature or fix per commit. Write a concise imperative Git subject describing the change, without private details, IDs or trailing punctuation. The worker checks, commits and pushes the tested change to main automatically. Do not modify the release pipeline. Inspect relevant source files read-only. Return exact unique before/after snippets, empty before only for new files. Edit only .ts .tsx or .css under apps/{hq,feed}/src, api, server, tests, packages/core/src. No shell changes. " +
      prompt,
    changes,
  );
  stage("Validating patch");
  applyEdits(dir, plan.edits);
  await execute(
    "git",
    ["add", "-N", "api", "apps", "packages", "server", "tests"],
    opts,
  );
  const { stdout } = await execute(
    "git",
    [
      "diff",
      "--no-ext-diff",
      "--",
      "api",
      "apps",
      "packages",
      "server",
      "tests",
    ],
    opts,
  );
  if (!stdout.trim()) throw Error("Empty patch");
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
  stage("Checking TypeScript");
  await execute(resolve("node_modules/.bin/tsc"), ["--noEmit"], opts);
  writeFileSync(file, stdout);
  return { summary: plan.summary, subject: plan.subject };
}
