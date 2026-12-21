import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "../server/database.ts";
import { sounds, rate, validTiming } from "../server/sounds.ts";
import { produce, recordLibrary, original } from "../server/workers/voice.ts";
import { performanceAt, frameSvg } from "../server/workers/reel.ts";
import { skit } from "../server/skit.ts";
const draft = original.parse({
  scene: "location",
  set: { name: "Kainan & Co", time: "sunset", place: "counter" },
  setup: "A son wants to treat his dad",
  punchline: "Dad deducted it from his allowance",
  title: "Ako na!",
  niche: "Family",
  tags: "lunch",
  country: "PH",
  category: "Comedy",
  outfit: "jersey",
  palette: "mango",
  reveal: "receipt",
  voiceA: "kuya",
  voiceB: "tita",
  lookA: 0,
  lookB: 1,
  memeId: 0,
  effect: "ding",
  dialogue: [
    {
      speaker: "B",
      line: "Bayad na yan, anak.",
      delivery: "playful",
      pauseMs: 100,
    },
    {
      speaker: "B",
      line: "Galing sa baon mo.",
      delivery: "deadpan",
      pauseMs: 650,
    },
    {
      speaker: "A",
      line: "Kaya pala kulang!",
      delivery: "surprised",
      pauseMs: 400,
    },
  ],
});
const audio = () =>
  Promise.resolve(draft.dialogue.map(() => Buffer.alloc(rate * 2 * 3, 18)));
await test("originals need no catalog, preserve casting and fire the payoff with the last line", async (t) => {
  const db = await database(":memory:");
  t.after(() => db.close());
  const [video] = await produce(db, [draft], audio);
  const v = skit.parse(JSON.parse(JSON.stringify(video)));
  assert.ok(v.performance);
  const soundsDb = sounds(db);
  assert.ok(validTiming(v, await soundsDb.list()));
  assert.equal((await soundsDb.list()).length, 3);
  const track = {
    ...v,
    ...(await soundsDb.track(v)),
    payoff: v.performance.payoff,
  };
  assert.equal(track.cues[2]?.start, v.performance.payoff);
  assert.equal(performanceAt(track, 1).speaker, 1);
  assert.equal(performanceAt(track, 3.4).speaker, -1);
  assert.equal(performanceAt(track, 4).speaker, 1);
  assert.equal(performanceAt(track, 8).speaker, 0);
  assert.match(frameSvg(v, track, 0), /KAINAN &amp; CO/);
  await assert.rejects(produce(db, [draft], audio), /Repeated dialogue/);
});
await test("one cleared meme can follow the punchline, with no character lip sync", async (t) => {
  const db = await database(":memory:");
  t.after(() => db.close());
  const lib = sounds(db);
  await lib.add(
    {
      line: "Ha!",
      source: "https://example.org/ha",
      country: "PH",
      language: "Filipino",
      category: "Meme",
      niche: "Funny",
    },
    Buffer.alloc(rate * 2, 18),
  );
  const [v] = await produce(
    db,
    [{ ...draft, memeId: 1 }],
    audio,
    await lib.list(),
  );
  assert.ok(v?.performance);
  const track = { ...v, ...(await lib.track(v)), payoff: v.performance.payoff };
  const last = track.cues.at(-1);
  assert.ok(last && last.start > track.payoff);
  assert.equal(last.line, "Ha!");
  assert.equal(performanceAt(track, last.start + 0.1).speaker, -1);
});
await test("Echo saves only distinct takes and refuses failed or missing audio", async (t) => {
  const db = await database(":memory:");
  t.after(() => db.close());
  const lines = draft.dialogue.map((l) => ({ ...l, voice: draft.voiceA }));
  await assert.rejects(
    recordLibrary(db, lines, () => Promise.resolve([Buffer.alloc(100)])),
    /Voice check/,
  );
  assert.equal((await sounds(db).list()).length, 0);
  assert.equal(
    (await recordLibrary(db, [...lines, ...lines], audio)).length,
    3,
  );
  await assert.rejects(recordLibrary(db, lines, audio), /Repeated/);
});

await test("Reel and Echo enforce spoken text locally without sending bracket patterns to the model", async () => {
  const { turn } = await import("../server/workers/voice.ts");
  const { z } = await import("zod");
  const line = turn.shape.line;
  assert.equal(z.toJSONSchema(line).pattern, undefined);
  assert.equal(
    line.parse("Ba't naman kita bibigyan ng discount?"),
    "Ba't naman kita bibigyan ng discount?",
  );
  for (const text of [
    "[laughs] Oo",
    "Uh (pause)",
    "A\nB...",
    "<speech>",
    "{effect}",
  ])
    assert.equal(line.safeParse(text).success, false);
  assert.doesNotMatch(JSON.stringify(z.toJSONSchema(original)), /\^\[\^\[/);
});
