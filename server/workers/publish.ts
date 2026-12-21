import { payoffAt } from "../skit.ts";
import { readFile, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { configuration, assetUrl } from "../assets.ts";
import { bucketObject } from "../probes.ts";
import { render } from "./reel.ts";
import type { Skit } from "./editorial.ts";

export async function publish(
  video: Skit,
  id: number,
  key: string,
  active: () => Promise<boolean>,
  track: { pcm: Buffer; cues: { line: string; start: number; end: number }[] },
) {
  const { client, url, origin } = bucketObject(configuration(), key);
  const publicUrl = assetUrl(key, origin);
  if (!publicUrl) throw Error();
  await mkdir(".data/outputs", { recursive: true });
  const file = ".data/outputs/" + id + ".mp4";
  if (!track.pcm.length) throw Error("Recording required");
  await render(video, file, {
    ...video,
    ...track,
    payoff: video.performance?.payoff ?? payoffAt(video.seconds),
  });
  const { stdout } = await promisify(execFile)(
    ffmpeg.path,
    [
      "-v",
      "error",
      "-xerror",
      "-i",
      file,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0",
      "-progress",
      "pipe:1",
      "-f",
      "null",
      "-",
    ],
    { timeout: 30000 },
  );
  if (!stdout.split(/\r?\n/).includes("frame=" + video.seconds * 18))
    throw Error("Incomplete render");
  const body = await readFile(file);
  if (!(await active())) throw Error("Paused");
  const put = await client.fetch(url, {
    method: "PUT",
    body: new Uint8Array(body),
    headers: {
      "Content-Type": "video/mp4",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!put.ok) throw Error("Upload failed");
  try {
    const read = await fetch(publicUrl, {
      headers: { Range: "bytes=0-31" },
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (
      read.status !== 206 ||
      read.headers.get("content-range") !== "bytes 0-31/" + body.length ||
      !Buffer.from(await read.arrayBuffer()).equals(body.subarray(0, 32)) ||
      !(await active())
    )
      throw Error("Playback unavailable");
  } catch (error) {
    await client.fetch(url, {
      method: "DELETE",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    throw error;
  }
}
