import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appendFile, mkdtemp, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { configuration } from "../assets.ts";

const exec = promisify(execFile);
function git(cwd: string, ...args: string[]) {
  return exec("git", args, {
    cwd,
    timeout: 90000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  }).then((r) => r.stdout.trim());
}
async function cleanMain(root: string) {
  if (
    (await git(root, "branch", "--show-current")) !== "main" ||
    (await git(root, "status", "--porcelain", "--untracked-files=all"))
  )
    throw Error("Expected clean main");
  return git(root, "rev-parse", "HEAD");
}
export async function deliveryBase(root = process.cwd()) {
  const base = await cleanMain(root);
  const remote = await git(
    root,
    "ls-remote",
    "--exit-code",
    "origin",
    "refs/heads/main",
  );
  if (remote.split(/\s/)[0] !== base)
    throw Error("Sync main with origin before working");
  return base;
}

async function publish(cwd: string, base: string) {
  const database = configuration().DATABASE_URL;
  if (!database) throw Error("Missing database configuration");
  await exec(process.execPath, [resolve("server/release.ts")], {
    cwd,
    timeout: 600000,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      GIT_TERMINAL_PROMPT: "0",
      DATABASE_URL: database,
      BYTE_BASE: base,
    },
  });
}

// Only the generated patch enters the candidate checkout. A failing check
// leaves the live checkout and index untouched.
export async function deliver(
  base: string,
  patch: string,
  id: number,
  subject: string,
  stage: (s: string) => void,
  root = process.cwd(),
  release = publish,
) {
  stage("Checking main before integration");
  if ((await cleanMain(root)) !== base) throw Error("Stale patch");
  const dir = await mkdtemp(join(tmpdir(), "byte-release-"));
  try {
    const candidate = (...args: string[]) => git(dir, ...args);
    await git(
      root,
      "clone",
      "--quiet",
      "--no-hardlinks",
      "--single-branch",
      "--branch",
      "main",
      root,
      dir,
    );
    if ((await candidate("rev-parse", "HEAD")) !== base)
      throw Error("Stale checkout");
    await candidate(
      "remote",
      "set-url",
      "origin",
      await git(root, "remote", "get-url", "origin"),
    );
    await candidate("config", "core.hooksPath", ".githooks");
    await candidate("apply", "--index", "--whitespace=error", resolve(patch));
    await candidate(
      "-c",
      "user.name=Byte",
      "-c",
      "user.email=byte@slopskits.invalid",
      "commit",
      "-m",
      subject,
      "-m",
      "Studio-Task: Byte-" + id,
    );
    const sha = await candidate("rev-parse", "HEAD");
    await appendFile(join(dir, ".git/info/exclude"), "\n/node_modules\n");
    await symlink(join(root, "node_modules"), join(dir, "node_modules"), "dir");
    stage("Running checks, browser tests, migrations and main push");
    await release(dir, base);
    stage("Verifying origin/main and syncing checkout");
    await git(
      root,
      "fetch",
      "origin",
      "refs/heads/main:refs/remotes/origin/main",
    );
    if (
      (await git(root, "rev-parse", "origin/main")) !== sha ||
      (await cleanMain(root)) !== base
    )
      throw Error("Checkout changed during release");
    await git(root, "merge", "--ff-only", sha);
    if ((await cleanMain(root)) !== sha) throw Error("Local sync failed");
    return sha;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
