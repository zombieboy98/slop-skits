import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { execFileSync } from "node:child_process";
export function fixtureVideo(dir) {
  const file = dir + "/fixture.mp4";
  execFileSync(ffmpeg.path, [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:size=180x320:rate=12:duration=8",
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-movflags",
    "+faststart",
    file,
  ]);
  return file;
}
