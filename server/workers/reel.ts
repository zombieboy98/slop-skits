import { street, type Wardrobe } from "./street.ts";
import { rate } from "../sounds.ts";
import { writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { z } from "zod";
export const script = z.object({
  scene: z.enum(["orbit", "deep", "store"]),
  setup: z.string().trim().min(1).max(72),
  punchline: z.string().trim().min(1).max(72),
});
type Track = Wardrobe & {
  seconds: number;
  pcm: Buffer;
  payoff: number;
  reveal: "rice" | "phone" | "fishball" | "receipt" | "none";
  cues: { start: number; end: number; line: string }[];
};
type Script = z.infer<typeof script>;
function caption(line: string) {
  const words = line.replace(/(\S{18})/gu, "$1 ").split(/\s+/);
  const lines = [""];
  for (const word of words) {
    const last = lines.at(-1) ?? "";
    if (last.length + word.length > 19) lines.push(word);
    else lines[lines.length - 1] = (last + " " + word).trim();
  }
  return lines
    .map(
      (l, i) =>
        `<text x="180" y="${44 + i * 26}" font-family="Arial" text-anchor="middle" font-size="22" font-weight="bold" fill="white" stroke="#241941" stroke-width="1">${l.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</text>`,
    )
    .join("");
}
async function* frames(data: Script, track: Track) {
  const water = data.scene === "deep";
  for (let f = 0; f < track.seconds * 18; f++) {
    const t = (f * Math.PI) / 72;
    const bg = `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${water ? "#39dcdc" : "#1d174b"}"/><stop offset="1" stop-color="${water ? "#013065" : "#b47ae9"}"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/>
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
<ellipse cx="-65" cy="97" rx="17" ry="21" fill="#fff5e4"/><ellipse cx="65" cy="97" rx="17" ry="21" fill="#fff5e4"/></g>`;

    const reveal = f >= track.payoff * 18;
    const cue = track.cues.find((c) => f / 18 >= c.start && f / 18 < c.end);
    let text = reveal ? data.punchline : data.setup;
    if (cue) {
      const groups = cue.line.match(/.{1,48}(?:\s|$)|\S{1,48}/gu) ?? [cue.line];
      text =
        groups[
          Math.floor(
            ((f / 18 - cue.start) * groups.length) / (cue.end - cue.start),
          )
        ] ?? cue.line;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 360 640">${data.scene === "store" ? street(t, track, reveal, track.reveal, f / 18 - track.payoff) : bg}${caption(text)}</svg>`;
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
