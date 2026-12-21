import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { z } from "zod";
import { skit } from "../skit.ts";
import { rate, sounds } from "../sounds.ts";
import { locations } from "../storyboard.ts";
import type { Store } from "../database.ts";
import { configuration } from "../assets.ts";

const root = resolve(".data/voice");
const python = join(root, "venv/bin/python");
export function voiceReady() {
  return [
    "model/config.json",
    "model/tokenizer.json",
    "model/model.safetensors",
    "whisper/config.json",
    "whisper/weights.npz",
    "kuya.wav",
    "filipino.wav",
    "tita.wav",
    "venv/bin/python",
  ].every((f) => existsSync(join(root, f)));
}
export const cast = z.enum(["kuya", "filipino", "tita"]);
export const turn = z.object({
  speaker: z.enum(["A", "B"]),
  line: z
    .string()
    .trim()
    .min(3)
    .max(100)
    // Keep punctuation checks local. Strict schema engines parse nested brackets
    // differently from JavaScript and may reject the whole request.
    .refine(
      (value) => !/[\u005b\u005d(){}<>\r\n]/u.test(value),
      "Dialogue must be spoken text",
    ),
  delivery: z.enum([
    "casual",
    "deadpan",
    "playful",
    "confused",
    "excited",
    "surprised",
    "annoyed",
    "nervous",
  ]),
  pauseMs: z.number().int().min(60).max(1100),
});
export const original = skit
  .omit({ audioId: true, extra: true, seconds: true, performance: true })
  .extend({
    scene: z.enum(Object.keys(locations)),
    set: skit.shape.performance.unwrap().shape.set.unwrap(),
    voiceA: cast,
    voiceB: cast,
    lookA: z.number().int().min(0).max(3),
    lookB: z.number().int().min(0).max(3),
    dialogue: z.array(turn).min(2).max(6),
    effect: z.enum(["none", "ding", "thud", "pop"]),
    memeId: z.number().int().min(0),
  });
export type Draft = z.infer<typeof original>;
type Line = z.infer<typeof turn> & { voice: z.infer<typeof cast> };
const execute = promisify(execFile);
let queue = Promise.resolve();
export function perform(lines: Line[]) {
  const run = queue.then(async () => {
    if (!voiceReady()) throw Error("Voice unavailable");
    const dir = await mkdtemp(join(tmpdir(), "echo-"));
    try {
      await writeFile(join(dir, "script.json"), JSON.stringify(lines), {
        mode: 0o600,
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        for (const mode of ["record", "check"]) {
          try {
            await execute(
              python,
              [resolve("server/workers/voice.py"), dir, mode, String(attempt)],
              {
                timeout: 600000,
                env: {
                  HOME: process.env.HOME,
                  PATH: process.env.PATH,
                  HF_HUB_OFFLINE: "1",
                  HF_HUB_DISABLE_TELEMETRY: "1",
                  TOKENIZERS_PARALLELISM: "false",
                },
              },
            );
          } catch (error) {
            throw Error(
              mode === "record"
                ? "Voice recording failed"
                : "Voice transcription failed",
              { cause: error },
            );
          }
        }
        if (lines.every((_, i) => existsSync(join(dir, i + ".pcm"))))
          return await Promise.all(
            lines.map((_, i) => readFile(join(dir, i + ".pcm"))),
          );
      }
      throw Error("Voice check failed");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  queue = run.then(
    () => {},
    () => {},
  );
  return run;
}
export async function accents(db: Store) {
  const allowed = new Set(
    (configuration().ECHO_MEME_IDS ?? "").split(",").map(Number),
  );
  const recent = await db
    .prepare(
      "SELECT sound FROM slopskits.extra_sounds JOIN slopskits.clips ON clip=id WHERE published>0 ORDER BY published DESC LIMIT 12",
    )
    .all();
  return (await sounds(db).list()).filter(
    (r) =>
      allowed.has(r.id) &&
      r.seconds > 0 &&
      r.seconds <= 2.5 &&
      !r.source.startsWith("https://slop-skits.vercel.app/#echo-") &&
      !recent.some((row) => row.sound === r.id),
  );
}
export async function produce(
  db: Store,
  drafts: Draft[],
  record = perform,
  memes: Awaited<ReturnType<typeof accents>> = [],
) {
  const library = sounds(db);
  const result = [];
  const used = new Set<number>();
  const known = new Set((await library.list()).map((r) => normalize(r.line)));

  for (const draft of drafts) {
    const lines = draft.dialogue.map((t) => ({
      ...t,
      voice: t.speaker === "A" ? draft.voiceA : draft.voiceB,
    }));
    if (
      draft.voiceA === draft.voiceB ||
      new Set(lines.map((l) => l.speaker)).size < 2
    )
      throw Error("Invalid cast");
    for (const { line } of lines) {
      const text = normalize(line);
      if (text.length > 12 && known.has(text)) throw Error("Repeated dialogue");
      known.add(text);
    }
    const pcm = await record(lines);
    if (pcm.length !== lines.length) throw Error("Voice check failed");
    const beats = lines.map((l, i) => ({
      speaker: l.speaker === "A" ? 0 : 1,
      pauseMs: i ? l.pauseMs : 120,
    }));
    let duration = 0,
      payoff = 0;
    for (const [i, buffer] of pcm.entries()) {
      duration += (beats[i]?.pauseMs ?? 0) / 1000;
      payoff = duration;
      duration += buffer.length / (rate * 2);
    }
    if (duration < 6 || duration > 29.6) throw Error("Voice duration");
    const meme = memes.find(
      (r) =>
        r.id === draft.memeId &&
        !used.has(r.id) &&
        r.seconds <= duration * 0.25 &&
        duration + r.seconds + 0.75 <= 30,
    );
    if (meme) {
      used.add(meme.id);
      beats.push({ speaker: -1, pauseMs: 350 });
      duration += 0.35 + meme.seconds;
    }
    const video = await db.atomic(async () => {
      const ids = await saveTakes(db, lines, pcm, draft.niche);
      if (meme) ids.push(meme.id);
      return skit.parse({
        ...draft,
        audioId: ids[0],
        extra: ids.slice(1),
        seconds: Math.max(10, Math.ceil(duration + 0.4)),
        performance: {
          beats,
          payoff,
          effect: draft.effect,
          looks: [draft.lookA, draft.lookB],
          set: draft.set,
        },
      });
    });
    result.push(video);
  }
  return result;
}

function normalize(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

async function saveTakes(
  db: Store,
  lines: Line[],
  pcm: Buffer[],
  niche: string,
) {
  const library = sounds(db);
  const ids: number[] = [];
  for (const [i, line] of lines.entries()) {
    const buffer = pcm[i];
    if (!buffer?.length) throw Error("Voice check failed");
    const source =
      "https://slop-skits.vercel.app/#echo-" +
      line.voice +
      "-" +
      crypto.randomUUID();
    const id = await library.add(
      {
        line: line.line,
        source,
        language: "Filipino / Taglish",
        country: "PH",
        category: "Original voiceover",
        niche,
      },
      buffer,
    );
    ids.push(Number(id));
  }
  return ids;
}

export async function recordLibrary(
  db: Store,
  lines: Line[],
  record = perform,
) {
  const known = new Set(
    (await sounds(db).list()).map((r) => normalize(r.line)),
  );
  const fresh = lines.filter((l) => {
    const key = normalize(l.line);
    if (!key || known.has(key)) return false;
    known.add(key);
    return true;
  });
  if (!fresh.length) throw Error("Repeated dialogue");
  const buffers = await record(fresh);
  return db.atomic(() => saveTakes(db, fresh, buffers, "Echo audition"));
}
