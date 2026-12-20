import { test } from "node:test";
import assert from "node:assert/strict";
import { migrationTarget, release } from "../server/release.ts";
const project =
  "postgresql://postgres.abcdefghijklmnopqrst:fake%40secret@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true";
await test("derive a session URL without putting credentials in arguments", () => {
  const target = migrationTarget(project);
  assert.equal(
    target.remote,
    "postgresql://postgres.abcdefghijklmnopqrst@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require",
  );
  assert.equal(target.env.PGPASSWORD, "fake@secret");
});
await test("missing or invalid credentials stop the release without leaking the URL", () => {
  for (const url of [
    undefined,
    "fake@secret",
    project.replace("6543", "1234"),
    project.replace("supabase.com", "example.com"),
    project.replace("fake%40secret", "[YOUR-PASSWORD]"),
  ]) {
    assert.throws(
      () => migrationTarget(url),
      /^Error: Set DATABASE_URL to a Supabase shared pooler URL with a URL-encoded database password\.$/,
    );
  }
});
function fixture(failure = "") {
  const steps: string[] = [];
  function run(program: string, args: string[]) {
    if (args[0] === "ls-remote") return failure === "verify" ? "other" : "abc";
    if (args[0] === "ls-tree")
      return failure === "empty"
        ? "supabase/migrations/.gitkeep"
        : "supabase/migrations/20261220000000_initial.sql";
    if (args[0] === "branch") return "main";
    if (args[0] === "rev-parse") return "abc";
    if (args[0] === "status")
      return failure === "dirty" ? " M package.json" : "";
    const step =
      program === "node"
        ? (args[0] ?? "")
        : program === "git"
          ? args.includes("--dry-run")
            ? "preflight"
            : "push"
          : args.includes("build:vercel")
            ? "build:vercel"
            : args.includes("check:project")
              ? "check"
              : args.includes("--dry-run")
                ? "preview"
                : "apply";
    steps.push(step);
    if (step === failure) throw Error(step);
    return "";
  }
  return { steps, run };
}
await test("only push after passing checks and applying migrations", () => {
  const { steps, run } = fixture();
  release(run, project);
  assert.deepEqual(steps, [
    "check",
    "tests/office.mjs",
    "tests/feed.mjs",
    "build:vercel",
    "tests/vercel.mjs",
    "preflight",
    "preview",
    "apply",
    "push",
  ]);
});
for (const failure of [
  "dirty",
  "check",
  "tests/office.mjs",
  "tests/feed.mjs",
  "build:vercel",
  "tests/vercel.mjs",
  "preflight",
  "preview",
  "apply",
]) {
  await test(failure + " failure prevents publication", () => {
    const { steps, run } = fixture(failure);
    assert.throws(() => release(run, project));
    assert.ok(!steps.includes("push"));
  });
}
await test("a push without a matching remote commit cannot complete", () => {
  const { run } = fixture("verify");
  assert.throws(() => release(run, project), /verification failed/);
});

await test("an empty migrations directory does not require a database connection", () => {
  const { run, steps } = fixture("empty");
  release(run, undefined);
  assert.deepEqual(steps, [
    "check",
    "tests/office.mjs",
    "tests/feed.mjs",
    "build:vercel",
    "tests/vercel.mjs",
    "preflight",
    "push",
  ]);
});
