import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  copyFileSync,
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
    .min(1),
});
// Operate on regular files in the isolated project only. Check every component
// before mkdir/read/write, including dangling symlinks.
function projectPath(dir: string, file: string) {
  let path = dir;
  for (const part of file.split("/")) {
    if (
      !part ||
      part === "." ||
      part === ".." ||
      /[\\:\0\r\n]/.test(part) ||
      /^(?:\.git|\.data|node_modules)$/i.test(part) ||
      (/^\.env(?:\.|$)/i.test(part) && part !== ".env.example")
    )
      throw Error("Invalid path");
    path = join(path, part);
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Invalid path");
  }
  return path;
}

export function applyEdits(
  dir: string,
  edits: z.infer<typeof changes>["edits"],
) {
  for (const { file, before, after } of edits) {
    const path = projectPath(dir, file);
    if (!before) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, after, { flag: "wx" });
      continue;
    }
    const source = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(readFileSync(path));
    if (source.includes("\0")) throw Error("Invalid path");
    if (source.split(before).length !== 2) throw Error("Expected one match");
    writeFileSync(
      path,
      source.replace(before, () => after),
    );
  }
}
const options = (cwd: string) => ({
  cwd,
  timeout: 90000,
  maxBuffer: 16 * 1024 * 1024,
});

// The model sees tracked sources only. Never copy local credentials, build
// outputs, Git history, or the worker's own schema and response files.
export async function snapshot(dir: string, root = process.cwd()) {
  const { stdout } = await execute("git", ["ls-files", "-z"], options(root));
  for (const file of stdout.split("\0").filter(Boolean)) {
    const source = projectPath(root, file);
    const target = projectPath(dir, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
  await execute("git", ["init", "-q"], options(dir));
  await execute("git", ["add", "-f", "."], options(dir));
}

export async function buildPatch(
  dir: string,
  edits: z.infer<typeof changes>["edits"],
) {
  applyEdits(dir, edits);
  const files = [...new Set(edits.map((edit) => edit.file))];
  await execute(
    "git",
    ["--literal-pathspecs", "add", "-N", "--", ...files],
    options(dir),
  );
  const { stdout } = await execute(
    "git",
    ["diff", "--no-ext-diff", "--no-textconv", "--binary", "--"],
    options(dir),
  );
  if (!stdout.trim()) throw Error("Empty patch");
  return stdout;
}

export async function byte(
  folder: string,
  prompt: string,
  file: string,
  stage: (value: string) => void,
) {
  const dir = join(folder, "project");
  await snapshot(dir);
  const plan = await structured(
    dir,
    "Implement only the assigned task. Include appropriate regression tests. Keep one feature or fix per commit. Write a concise imperative Git subject describing the change, without private details, IDs or trailing punctuation. The worker checks, commits and pushes the tested change to main automatically. Inspect relevant source files read-only. Return exact unique before/after snippets, empty before only for new files. You can edit or create text files anywhere in this repository, including worker and release code, configuration, migrations, tests and documentation. Use repository-relative paths. Keep secrets, local data, dependencies and Git metadata out of patches. No shell changes. " +
      prompt,
    changes,
    folder,
    { timeout: 15 * 60_000 },
  );
  stage("Validating patch");
  const patch = await buildPatch(dir, plan.edits);
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
  stage("Checking TypeScript");
  await execute(resolve("node_modules/.bin/tsc"), ["--noEmit"], options(dir));
  writeFileSync(file, patch);
  return { summary: plan.summary, subject: plan.subject };
}
