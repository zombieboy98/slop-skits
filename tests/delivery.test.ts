import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  deliveryBase,
  deliver,
  releaseMain,
  verifyDeployment,
} from "../server/workers/delivery.ts";

await test("Byte isolates failed checks, pushes only its tested commit and refuses unrelated edits", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "byte-git-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = join(tmp, "local"),
    remote = join(tmp, "remote.git"),
    patch = join(tmp, "task.patch");
  mkdirSync(root);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  git(root, "init", "--bare", "-b", "main", remote);
  git(root, "init", "-b", "main");
  git(root, "remote", "add", "origin", remote);
  const file = join(root, "file.ts");
  writeFileSync(file, "old\n");
  git(root, "add", "file.ts");
  git(
    root,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.invalid",
    "commit",
    "-m",
    "initial",
  );
  git(root, "push", "origin", "main");
  const base = await deliveryBase(root);
  writeFileSync(
    patch,
    "diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1 +1 @@\n-old\n+new\n",
  );
  await assert.rejects(
    deliver(
      base,
      patch,
      1,
      "Improve navigation",
      () => {},
      root,
      () => Promise.reject(Error("tests failed")),
    ),
    /tests failed/,
  );
  assert.equal(git(remote, "rev-parse", "main"), base);
  assert.equal(readFileSync(file, "utf8"), "old\n");
  const sha = await deliver(
    base,
    patch,
    1,
    "Improve navigation",
    () => {},
    root,
    (dir) => {
      assert.equal(git(dir, "status", "--porcelain"), "");
      assert.equal(readFileSync(join(dir, "file.ts"), "utf8"), "new\n");
      git(dir, "push", "origin", "main");
      return Promise.resolve();
    },
  );
  assert.equal(await deliveryBase(root), sha);
  assert.equal(git(remote, "rev-list", "--count", base + "..main"), "1");
  assert.equal(
    git(remote, "log", "-1", "--format=%B"),
    "Improve navigation\n\nStudio-Task: Byte-1",
  );
  assert.equal(readFileSync(file, "utf8"), "new\n");
  const push = (dir: string) => {
    git(dir, "push", "origin", "main");
    return Promise.resolve();
  };
  const redeployed = await releaseMain(2, () => {}, root, push);
  assert.notEqual(redeployed, sha);
  assert.equal(git(remote, "rev-parse", "main"), redeployed);
  assert.equal(git(root, "diff", sha, redeployed), "");
  writeFileSync(file, "committed work\n");
  git(
    root,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.invalid",
    "commit",
    "-am",
    "Ready to release",
  );
  const ahead = git(root, "rev-parse", "HEAD");
  assert.equal(await releaseMain(3, () => {}, root, push), ahead);
  assert.equal(git(remote, "rev-parse", "main"), ahead);
  writeFileSync(file, "local change\n");
  await assert.rejects(
    releaseMain(4, () => {}, root, push),
    /clean main/,
  );
  await assert.rejects(deliveryBase(root), /clean main/);
});

await test("Vercel verification follows the exact commit and reports failed builds", async () => {
  const results = ["pending", "success"];
  await verifyDeployment(
    "abc",
    (sha) => {
      assert.equal(sha, "abc");
      return Promise.resolve(results.shift() ?? "error");
    },
    1,
  );
  assert.equal(results.length, 0);
  await assert.rejects(
    verifyDeployment("abc", () => Promise.resolve("failure")),
    /Vercel failed/,
  );
});
