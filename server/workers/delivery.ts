import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appendFile, mkdtemp, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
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

async function publish(cwd: string, base?: string) {
  const database = configuration().DATABASE_URL;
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
  patch: string | null,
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
    // Use the current release hooks while testing changes to the hooks themselves.
    await candidate("config", "core.hooksPath", resolve(root, ".githooks"));
    if (patch !== null)
      await candidate("apply", "--index", "--whitespace=error", resolve(patch));
    await candidate(
      "-c",
      "user.name=Byte",
      "-c",
      "user.email=byte@slopskits.invalid",
      "commit",
      ...(patch === null ? ["--allow-empty"] : []),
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

// An explicit release ships committed main. When main already matches origin,
// create a new release commit so the Git integration triggers a fresh build.
export async function releaseMain(
  id: number,
  stage: (s: string) => void,
  root = process.cwd(),
  release = publish,
) {
  stage("Checking main before integration");
  const sha = await cleanMain(root);
  const remote = (
    await git(root, "ls-remote", "--exit-code", "origin", "refs/heads/main")
  ).split(/\s/)[0];
  if (remote === sha)
    return deliver(
      sha,
      null,
      id,
      "Redeploy SlopSkits production",
      stage,
      root,
      release,
    );
  if (!remote || (await git(root, "merge-base", remote, sha)) !== remote)
    throw Error("Sync main with origin before working");
  stage("Running checks, browser tests, migrations and main push");
  await release(root);
  if ((await deliveryBase(root)) !== sha) throw Error("Unverified delivery");
  return sha;
}

async function vercelStatus(sha: string) {
  const { stdout } = await exec(
    "gh",
    [
      "api",
      "repos/{owner}/{repo}/commits/" + sha + "/status",
      "--jq",
      '.statuses | map(select(.context=="Vercel")) | first | .state',
    ],
    { timeout: 15000 },
  );
  return stdout.trim();
}

export async function verifyDeployment(
  sha: string,
  status = vercelStatus,
  delay = 10000,
) {
  const deadline = Date.now() + 300000;
  do {
    const result = await status(sha).catch(() => "unknown");
    if (result === "success") return;
    if (result === "failure" || result === "error")
      throw Error("Vercel failed");
    await wait(delay);
  } while (Date.now() < deadline);
  throw Error("Vercel unconfirmed");
}
