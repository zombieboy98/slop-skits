import { street, type Wardrobe } from "./street.ts";
import { rate } from "../sounds.ts";
import { writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import type { z } from "zod";
import type { script, Skit } from "../skit.ts";
export { script } from "../skit.ts";
export type Track = Wardrobe & {
  seconds: number;
  pcm: Buffer;
  payoff: number;
  reveal: "rice" | "phone" | "fishball" | "receipt" | "none";
  performance?: Skit["performance"];
  cues: { speaker?: number; start: number; end: number; line: string }[];
};
type Script = z.infer<typeof script>;
function caption(line: string) {
  if (!line) return "";
  const words = line.replace(/(\S{18})/gu, "$1 ").split(/\s+/);
  const lines = [""];
  for (const word of words) {
    const last = lines.at(-1) ?? "";
    if (last.length + word.length > 19) lines.push(word);
    else lines[lines.length - 1] = (last + " " + word).trim();
  }
  return (
    `<rect x="14" y="36" width="274" height="${lines.length * 24 + 14}" rx="11" fill="#110e20" opacity=".91"/>` +
    lines
      .map(
        (l, i) =>
          `<text x="151" y="${59 + i * 24}" font-family="Arial" text-anchor="middle" font-size="20" font-weight="bold" fill="white" >${l.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</text>`,
      )
      .join("")
  );
}
export function performanceAt(track: Track, seconds: number) {
  const index = track.cues.findIndex(
    (c) => seconds >= c.start && seconds < c.end,
  );
  const cue = track.cues[index];
  if (!cue) return { text: "", speaker: -1, mouth: 0 };
  const words = cue.line.trim().split(/\s+/);
  const groups: string[] = [];
  let offset = 0;
  for (const word of words) {
    const last = groups.at(-1);
    if (last && last.length + word.length < 34 && !/[!?]$/.test(last))
      groups[groups.length - 1] = last + " " + word;
    else groups.push(word);
  }
  const position =
    ((seconds - cue.start) / (cue.end - cue.start)) * cue.line.trim().length;
  const text =
    groups.find((part) => {
      offset += part.length + 1;
      return position < offset;
    }) ??
    groups.at(-1) ??
    "";
  const start = Math.floor(seconds * rate);
  const end = Math.min(
    Math.floor(cue.end * rate),
    start + Math.floor(rate / 18),
    track.pcm.length / 2,
  );
  let energy = 0;
  for (let i = start; i < end; i++) energy += track.pcm.readInt16LE(i * 2) ** 2;
  const rms = Math.sqrt(energy / Math.max(1, end - start));
  return {
    text,
    speaker: cue.speaker ?? index % 2,
    mouth: rms < 100 ? 0 : Math.min(1, Math.sqrt(rms / 5000)),
  };
}
export function frameSvg(data: Script, track: Track, f: number) {
  const seconds = f / 18;
  const { text, speaker, mouth } = performanceAt(track, seconds);
  const water = data.scene === "deep";

  const t = (f * Math.PI) / 72;
  const bg =
    water || data.scene === "orbit"
      ? `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${water ? "#39dcdc" : "#1d174b"}"/><stop offset="1" stop-color="${water ? "#013065" : "#b47ae9"}"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/>
${Array.from({ length: 80 }, (_, i) => `<circle cx="${(i * 137) % 360}" cy="${(i * 71 + 640 - f * (water ? 1 : 0.1)) % 640}" r="${water ? 2 + (i % 7) : 1 + (i % 3) * 0.4}" fill="${water ? "none" : "white"}" stroke="white" opacity="${0.4 + 0.22 * Math.sin(t + i)}"/>`).join("")}
${water ? '<path d="M0 0H120L320 550Z M150 0H195L355 450Z" fill="white" opacity=".12"/>' : '<g transform="rotate(-22 305 188)"><circle cx="305" cy="188" r="49" fill="#ff9864"/><path d="M224 179Q190 219 307 206T383 176" fill="none" stroke="#ffe0a6" stroke-width="10"/></g><circle cx="135" cy="888" r="434" fill="#76e8ff"/><circle cx="135" cy="902" r="434" fill="#508be5"/>'}
<g transform="translate(${163 + 9 * Math.cos(t)} ${305 + 13 * Math.sin(t)}) rotate(${Math.sin(t) * 8})" stroke="#281c42" stroke-width="5" stroke-linejoin="round">
<path d="M-40 92Q-116 130 -112 47" fill="none" stroke-width="28"/><path d="M-40 92Q-116 130 -112 47" fill="none" stroke="#ff963e" stroke-width="18"/>
<rect x="-60" y="5" width="120" height="116" rx="43" fill="#eeeaff"/>
<circle r="108" cy="-32" fill="#fff5d9"/><circle cy="-32" r="96" fill="#58477d"/>
<path d="M-74 -45L-70 -105Q-68 -116 -30 -86Q0 -93 30 -86Q68 -116 70 -105L74 -45C103 56 -103 56 -74 -45" fill="#ff9e41"/>
<path d="M-24 -84L-18 -63M0 -85V-60M24 -84L18 -63" stroke="#c75926" stroke-width="8"/>
<ellipse cy="-8" rx="37" ry="24" stroke="none" fill="#fff2ce"/>
<path d="M-48 -36h28M20 -36h28M-12 -14Q-7 -3 0 -14Q7 -3 12 -14" fill="none" stroke-linecap="round"/>
<path d="M-5 -22H5L0 -17Z" fill="#291a44"/>
<path d="M-82 -52Q-77 -93 -42 -107" stroke="white" opacity=".72" stroke-width="9" stroke-linecap="round" fill="none"/>
<path d="M-70 48H70L55 120H-55Z" fill="#abaacf"/><circle cy="82" r="10" fill="white" stroke="none"/>
<ellipse cx="-65" cy="97" rx="17" ry="21" fill="#fff5e4"/><ellipse cx="65" cy="97" rx="17" ry="21" fill="#fff5e4"/></g>`
      : street(
          data.scene,
          seconds,
          track,
          track.reveal,
          seconds - track.payoff,
          speaker,
          mouth,
          track.cues.findIndex((c) => seconds >= c.start && seconds < c.end),
        );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 360 640">${bg}${caption(text)}</svg>`;
}
async function* frames(data: Script, track: Track) {
  for (let f = 0; f < track.seconds * 18; f++) {
    const svg = frameSvg(data, track, f);
    yield await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
  }
}
export async function render(data: Script, file: string, track: Track) {
  const raw = file + ".pcm";
  if (
    track.seconds < 10 ||
    track.seconds > 30 ||
    !track.cues.length ||
    track.pcm.length !== track.seconds * rate * 2
  )
    throw Error("Audio and duration required");
  for (const cue of track.cues) {
    const from = Math.round(cue.start * rate),
      to = Math.round(cue.end * rate);
    if (!cue.line.trim() || from < 0 || to <= from || to > track.pcm.length / 2)
      throw Error("Invalid recording cue");
    let energy = 0;
    for (let i = from; i < to; i++) energy += track.pcm.readInt16LE(i * 2) ** 2;
    if (energy / (to - from) < 10000) throw Error("Silent recording cue");
  }
  await writeFile(raw, track.pcm, { mode: 0o600 });
  try {
    await encode(data, file, raw, track);
  } finally {
    await rm(raw, { force: true });
  }
}
async function encode(data: Script, file: string, raw: string, track: Track) {
  const p = spawn(
    ffmpeg.path,
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-s",
      "1080x1920",
      "-r",
      "18",
      "-i",
      "-",
      "-f",
      "s16le",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-i",
      raw,
      "-t",
      String(track.seconds),
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-movflags",
      "faststart",
      file,
    ],
    { stdio: ["pipe", "ignore", "ignore"], timeout: 180000 },
  );
  try {
    const [exit] = await Promise.all([
      once(p, "close"),
      pipeline(Readable.from(frames(data, track)), p.stdin),
    ]);
    if (exit[0] !== 0) throw Error("Render failed");
  } finally {
    if (p.exitCode === null) p.kill();
  }
}
