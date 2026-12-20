import { configuration } from "./assets.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { checkDatabase, checkR2, type Check } from "./probes.ts";
import { codexBinary } from "./model.ts";

const run = promisify(execFile);
async function available(command: string, args: string[]) {
  try {
    await run(command, args, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
async function probe() {
  const env = configuration();
  const [storage, database, renderer, login] = await Promise.all([
    checkR2(env),
    checkDatabase(env),
    available(ffmpeg.path, ["-version"]),
    available(codexBinary(), ["login", "status"]),
  ]);
  const checks: Check[] = [
    ...storage,
    database,
    {
      name: "Reel renderer",
      status: renderer ? "pass" : "fail",
      detail: renderer ? "FFmpeg available" : "Check the FFmpeg installation",
    },
    {
      name: "Agent login",
      status: login ? "pass" : "fail",
      detail: login
        ? "Codex signed in"
        : "Check Codex installation and sign-in",
    },
  ];
  return { checks, checkedAt: Date.now() };
}
export function readiness() {
  let cached: Awaited<ReturnType<typeof probe>> | undefined;
  let pending: ReturnType<typeof probe> | undefined;
  return async (force: boolean, workers: boolean, pm: boolean) => {
    if (
      process.env.HQ_DB === undefined &&
      (!cached || Date.now() - cached.checkedAt >= (force ? 15000 : 900000))
    ) {
      pending ??= probe().finally(() => {
        pending = undefined;
      });
      cached = await pending;
    }
    const checks: Check[] = cached
      ? [...cached.checks]
      : [
          {
            name: "Test workspace",
            status: "warn",
            detail: "Cloud checks skipped for a custom HQ database",
          },
        ];
    checks.push(
      {
        name: "Pip, Byte & Reel",
        status: !workers || !pm ? "fail" : "pass",
        detail: !workers
          ? "Worker pickup paused"
          : !pm
            ? "Pip is in local mode"
            : "Automatic pickup enabled · no Studio run cap",
      },
      {
        name: "Publishing",
        status: "pass",
        detail:
          "Automatic publication, R2 uploads and local feed scheduling enabled while HQ runs. Catalog and analytics use Supabase Postgres.",
      },
    );
    return { checks, checkedAt: cached?.checkedAt ?? Date.now() };
  };
}
