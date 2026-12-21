import type { Task } from "../packages/core/src/activity.ts";

// Keep command output, private task text and arbitrary exception strings off the public floor.
const causes = new Map([
  [
    "Expected one match",
    "The proposed edit did not match exactly one source location.",
  ],
  [
    "Invalid path",
    "An edit targeted a file outside the allowed project paths.",
  ],
  [
    "Protected release code",
    "The patch would change a protected release file.",
  ],
  [
    "Model schema rejected",
    "The model rejected the response format before generation.",
  ],
  [
    "Invalid model response",
    "The generated response did not match the requested format.",
  ],
  ["Model timeout", "The model request exceeded its time limit."],
  ["Codex unavailable", "The model request did not complete."],
  ["Invalid cast", "The scene needs two distinct voices and both speakers."],
  [
    "Voice recording failed",
    "The local speech engine could not record a take.",
  ],
  [
    "Voice transcription failed",
    "The local transcription engine could not check the take.",
  ],
  ["Voice unavailable", "Local voice models need setup on the worker."],
  [
    "Voice check failed",
    "A spoken line failed local quality checks after a retake.",
  ],
  [
    "Voice duration",
    "The recorded dialogue was outside the supported duration.",
  ],
  ["Repeated dialogue", "The script repeated a previous line."],
  ["Empty patch", "The proposed edits produced no code changes."],
  ["Expected clean main", "The checkout needs a clean main branch."],
  [
    "Sync main with origin before working",
    "Local main is out of sync with GitHub.",
  ],
  ["Stale patch", "Main changed while Byte was writing the patch."],
  ["Stale checkout", "The candidate checkout no longer matches main."],
  [
    "Local sync failed",
    "The local checkout could not be synchronized with GitHub.",
  ],
  [
    "Checkout changed during release",
    "The checkout changed during release. Check GitHub before retrying.",
  ],
  [
    "Vercel failed",
    "GitHub received the commit but Vercel reported a failed deployment.",
  ],
  [
    "Vercel unconfirmed",
    "GitHub received the commit but the Vercel deployment could not be confirmed.",
  ],
  ["Unverified delivery", "The worker could not verify a commit on GitHub."],
  ["Studio tests", "The Studio browser tests failed."],
  ["Feed tests", "The feed browser tests failed."],
  ["Hosted tests", "The hosted app browser tests failed."],
  ["Project checks", "The project checks did not pass."],
  ["Hosted build", "The Vercel build failed."],
  ["Database migration", "The database migration command failed."],
  ["Git push", "GitHub rejected the push or could not be reached."],
  ["EEXIST", "The proposed new file already exists."],
  ["ENOENT", "A required file or tool could not be found."],
  ["ETIMEDOUT", "The operation timed out."],
]);
const stages = [
  "Verifying Vercel deployment",
  "Validating patch",
  "Checking TypeScript",
  "Running checks, browser tests, migrations and main push",
  "Checking clean main and GitHub sync",
  "Checking main before integration",
  "Verifying origin/main and syncing checkout",
  "Drafting code changes",
  "Researching audio and preparing local voices",
  "Selecting a recording",
  "Writing original dialogue and recording local voices",
  "Writing original dialogue",
  "Recording and checking local voices",
  "Write batch scripts",
  "Writing captions",
  "Preparing specialist findings",
  "Preparing review notes",
  "Checking types, lint, tests and builds",
  "Queueing for publication",
];
export function failureDetail(stage: string, error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  const output =
    error && typeof error === "object" && "stdout" in error
      ? String(error.stdout)
      : "";
  const stderr =
    error && typeof error === "object" && "stderr" in error
      ? String(error.stderr)
      : "";
  const releaseFailure =
    stage === "Running checks, browser tests, migrations and main push"
      ? [
          ["node tests/office.mjs", "Studio tests"],
          ["node tests/feed.mjs", "Feed tests"],
          ["node tests/vercel.mjs", "Hosted tests"],
          ["corepack pnpm check:project", "Project checks"],
          ["corepack pnpm run build:vercel", "Hosted build"],
          ["corepack pnpm exec supabase db push", "Database migration"],
          ["git push", "Git push"],
        ].find(([cmd]) => stderr.includes("Command failed: " + cmd))?.[1]
      : undefined;
  const diagnostic = output.match(/error TS\d{3,5}\b/)?.[0];
  const reason =
    causes.get(message) ??
    causes.get(code) ??
    (diagnostic
      ? "TypeScript reported " + diagnostic + "."
      : (causes.get(releaseFailure ?? "") ??
        "No further diagnostic was recorded."));
  return stage + " failed. " + reason;
}
export function publicOutcome(t: Task) {
  if (t.state === "interrupted")
    return t.result === "Worker heartbeat lost"
      ? "The worker stopped sending updates."
      : "The job was interrupted.";
  if (t.state === "failed") {
    const stage = stages.find(
      (s) => s === t.stage || t.result?.startsWith(s + " failed"),
    );
    if (stage) {
      const reason = t.result?.slice(stage.length + 9) ?? "";
      if (
        t.result === stage + " failed. " + reason &&
        ([...causes.values()].includes(reason) ||
          /^TypeScript reported error TS\d{3,5}\.$/.test(reason))
      )
        return t.result;
      return stage + " failed. No further diagnostic was recorded.";
    }
    if (t.result?.endsWith("failed · retry scheduled"))
      return "The operation failed. A retry is scheduled.";
    return "No public diagnostic was recorded.";
  }
  if (t.state === "running" && t.stage && stages.includes(t.stage))
    return t.stage;
  if (t.state !== "done") return null;
  if (t.commit) return "Changes verified on GitHub main.";
  if (t.result === "Checklist only · no deployment")
    return "Checklist only · no deployment";
  if (t.artifact === "txt") return "Memo prepared for Pip.";
  if (t.artifact === "patch")
    return "Patch prepared. No verified commit recorded.";
  if (t.artifact === "mp4" && t.title.startsWith("Render and publish · "))
    return "Video published to the feed.";
  if (t.result === "Types, lint, tests and builds passed") return t.result;
  if (t.agent === "Byte") return "Task completed. No verified commit recorded.";
  return null;
}
