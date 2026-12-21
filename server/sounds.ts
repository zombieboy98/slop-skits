import type { Skit } from "./workers/editorial.ts";
import type { Store } from "./database.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IncomingMessage } from "node:http";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { sound, recording } from "../packages/core/src/sounds.ts";
export const rate = 24000;
export function sounds(db: Store) {
  db.fixture(`CREATE TABLE IF NOT EXISTS sounds(id INTEGER PRIMARY KEY,line TEXT,source TEXT,language TEXT,country TEXT,category TEXT,niche TEXT,pcm BLOB,UNIQUE(line,source));
 CREATE TABLE IF NOT EXISTS extra_sounds(clip TEXT REFERENCES clips(id),position INTEGER,sound INTEGER REFERENCES sounds(id),PRIMARY KEY(clip,position));
 CREATE TABLE IF NOT EXISTS soundtrack(clip TEXT PRIMARY KEY REFERENCES clips(id),sound INTEGER REFERENCES sounds(id),country TEXT,outfit TEXT,palette TEXT);`);
  const all = db.prepare(
    "SELECT id,line,source,language,country,category,niche,coalesce(length(pcm),0)/48000.0 seconds,((SELECT count(*) FROM slopskits.soundtrack WHERE sound=sounds.id)+(SELECT count(*) FROM slopskits.extra_sounds WHERE sound=sounds.id)) uses FROM slopskits.sounds ORDER BY uses,id DESC",
  );
  return {
    list: async () => recording.array().parse(await all.all()),
    ready: async () =>
      Boolean(
        await db
          .prepare("SELECT 1 FROM slopskits.sounds WHERE length(pcm)>0 LIMIT 1")
          .get(),
      ),
    async track(video: Skit) {
      const available = await this.list();
      if (!validTiming(video, available))
        throw Error("Missing or overlapping sound");
      const clips = await Promise.all(
        [video.audioId, ...video.extra].map(async (id) => ({
          pcm: await this.read(id),
          line: available.find((a) => a.id === id)?.line ?? "",
        })),
      );
      const pcm = Buffer.alloc(video.seconds * rate * 2);
      const spare = pcm.length - clips.reduce((n, c) => n + c.pcm.length, 0);
      let at = Math.min(Math.round(rate * 0.35) * 2, Math.floor(spare / 6) * 2);
      const gap = Math.floor((spare - at) / (2 * clips.length)) * 2;
      const cues = clips.map((c, i) => {
        const beat = video.performance?.beats[i];
        if (beat)
          at = (i ? at : 0) + Math.round((beat.pauseMs * rate) / 1000) * 2;
        const start = at / (rate * 2);
        c.pcm.copy(pcm, at);
        at += c.pcm.length;
        const end = at / (rate * 2);
        if (!beat) at += gap;
        return { start, end, line: c.line, speaker: beat?.speaker ?? i % 2 };
      });
      const act = video.performance;
      if (act && act.effect !== "none") {
        const start = Math.round(act.payoff * rate);
        for (let i = 0; i < rate * 0.35 && start + i < pcm.length / 2; i++) {
          const t = i / rate;
          const hz =
            act.effect === "ding"
              ? 1046
              : act.effect === "pop"
                ? 340 + 950 * t
                : 96 - 88 * t;
          const volume = act.effect === "ding" ? 8 : 24;
          const sample =
            Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * volume) * 3200;
          const offset = (start + i) * 2;
          pcm.writeInt16LE(
            Math.max(
              -32768,
              Math.min(32767, Math.round(pcm.readInt16LE(offset) + sample)),
            ),
            offset,
          );
        }
      }
      return { pcm, cues };
    },
    async read(id: number) {
      const pcm = (
        await db.prepare("SELECT pcm FROM slopskits.sounds WHERE id=?").get(id)
      )?.pcm;
      if (!(pcm instanceof Uint8Array) || !pcm.length)
        throw Error("Recording unavailable");
      return Buffer.from(pcm);
    },
    async add(input: unknown, pcm: Buffer | null) {
      const r = sound.parse(input);
      const added = await db
        .prepare(
          "INSERT INTO slopskits.sounds(line,source,language,country,category,niche,pcm) VALUES(?,?,?,?,?,?,?) ON CONFLICT(line,source) DO UPDATE SET pcm=excluded.pcm,language=excluded.language,country=excluded.country,category=excluded.category,niche=excluded.niche WHERE sounds.pcm IS NULL RETURNING id",
        )
        .run(r.line, r.source, r.language, r.country, r.category, r.niche, pcm);
      return (
        added.lastInsertRowid ||
        Number(
          (
            await db
              .prepare(
                "SELECT id FROM slopskits.sounds WHERE line=? AND source=?",
              )
              .get(r.line, r.source)
          )?.id,
        )
      );
    },
  };
}
export async function decodeAudio(file: File) {
  const folder = await mkdtemp(join(tmpdir(), "skits-audio-"));
  try {
    const path = join(folder, "source");
    await writeFile(path, new Uint8Array(await file.arrayBuffer()));
    const { stdout } = await promisify(execFile)(
      ffmpeg.path,
      [
        "-v",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "wav,mp3,mov,matroska,webm,ogg,aac,flac",
        "-i",
        path,
        "-map",
        "0:a:0",
        "-t",
        "30",
        "-ac",
        "1",
        "-ar",
        String(rate),
        "-f",
        "s16le",
        "pipe:1",
      ],
      { encoding: "buffer", maxBuffer: 1500000, timeout: 15000 },
    );
    let energy = 0;
    for (let i = 0; i < stdout.length; i += 2)
      energy += stdout.readInt16LE(i) ** 2;
    if (stdout.length < rate || energy / (stdout.length / 2) < 10000)
      throw Error("Empty audio");
    return stdout;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
export async function importSound(
  req: IncomingMessage,
  library: ReturnType<typeof sounds>,
) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    if (!Buffer.isBuffer(chunk)) throw Error();
    size += chunk.length;
    if (size > 25 * 1024 * 1024) throw Error();
    chunks.push(chunk);
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { "Content-Type": req.headers["content-type"] ?? "" },
  }).formData();
  const meta = sound.parse(Object.fromEntries(form));
  const file = form.get("file");
  await library.add(
    meta,
    file instanceof File && file.size ? await decodeAudio(file) : null,
  );
}

export function validTiming(
  v: Skit,
  library: { id: number; seconds: number }[],
) {
  const ids = [v.audioId, ...v.extra];
  if (
    v.performance &&
    (v.performance.beats.length !== ids.length ||
      v.performance.payoff >= v.seconds)
  )
    return false;
  return (
    ids.reduce(
      (total, id) =>
        total +
        (library.find((r) => r.id === id && r.seconds > 0)?.seconds ??
          Infinity),
      0,
    ) +
      (v.performance
        ? v.performance.beats.reduce((total, b) => total + b.pauseMs / 1000, 0)
        : v.extra.length) <=
    v.seconds
  );
}
