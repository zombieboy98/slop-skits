import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  lineup,
  locations,
  rotation,
  sequences,
  writingPlan,
} from "../server/storyboard.ts";
import { database } from "../server/database.ts";
import { sounds, rate, validTiming } from "../server/sounds.ts";
import { frameSvg, performanceAt, render } from "../server/workers/reel.ts";
import { payoffAt, type Skit } from "../server/skit.ts";

const sample: Skit = {
  title: "Preview",
  country: "PH",
  category: "Comedy",
  niche: "Court",
  tags: "preview",
  scene: "court",
  setup: "PRIVATE SETUP",
  punchline: "PRIVATE END",
  palette: "ube",
  outfit: "pambahay",
  reveal: "rice",
  audioId: 1,
  extra: [2],
  seconds: 10,
};
await test("daily and standalone scripts rotate by actual published scene history", async () => {
  const db = await database(":memory:");
  try {
    await db.exec(
      "CREATE TABLE clips(id TEXT,published INTEGER);CREATE TABLE production_scripts(clip TEXT,scene TEXT);INSERT INTO clips VALUES('a',12),('b',13),('c',0);INSERT INTO production_scripts VALUES('a','store'),('b','jeepney'),('c','court')",
    );
    const scenes = await lineup(db, 5);
    assert.equal(new Set(scenes).size, 5);
    assert.equal(scenes.includes("jeepney"), false);
    assert.equal((await lineup(db, 1))[0], "court");
    const large = rotation(["store"], 20);
    assert.equal(new Set(large.slice(0, 8)).size, 8);
    assert.ok(large.every((s, i) => i === 0 || large[i - 1] !== s));
  } finally {
    db.close();
  }
});
await test("structured writing locks scene slots and recording durations without filler dialogue", () => {
  const audio = [
    { id: 1, seconds: 3.2 },
    { id: 2, seconds: 2.9 },
    { id: 3, seconds: 1 },
  ];
  const choices = sequences(audio);
  assert.ok(choices.has("1-2"));
  assert.ok(!choices.has("3") && !choices.has("1-1") && !choices.has("1-3"));
  const plan = writingPlan(audio, ["court", "office"]);
  const slot = { ...sample, sequence: "1-2" };
  assert.throws(() =>
    plan.schema.parse({ court_1: slot, office_2: { ...slot, sequence: "3" } }),
  );
  const result = plan.compile(
    plan.schema.parse({ court_1: slot, office_2: slot }),
  );
  assert.deepEqual(
    result.map((v) => v.scene),
    ["court", "office"],
  );
  assert.ok(result.every((v) => validTiming(v, audio) && v.seconds === 10));
});
await test("subtitles and active mouths follow recorded audio; no silent setup or payoff captions", async () => {
  const db = await database(":memory:");
  try {
    const audio = sounds(db);
    for (const line of ["First recorded line", "Second recorded line"]) {
      const pcm = Buffer.alloc(rate * 6, 12);
      pcm.fill(0, rate * 2, rate * 3);
      await audio.add(
        {
          country: "PH",
          language: "Filipino",
          line,
          source: "https://example.org/sound",
          category: "Comedy",
          niche: "test",
        },
        pcm,
      );
    }
    const track = {
      ...sample,
      ...(await audio.track(sample)),
      payoff: payoffAt(sample.seconds),
    };
    assert.ok((track.cues[0]?.start ?? 99) < 0.5);
    await assert.rejects(
      render(sample, "unused.mp4", {
        ...track,
        pcm: Buffer.alloc(track.pcm.length),
      }),
      /Silent recording/,
    );
    assert.equal(performanceAt(track, 0).text, "");
    assert.equal(performanceAt(track, 1).speaker, 0);
    assert.ok(performanceAt(track, 1).mouth > 0);
    assert.equal(performanceAt(track, 1.5).mouth, 0);
    assert.equal(performanceAt(track, 4).speaker, -1);
    assert.equal(performanceAt(track, 6).speaker, 1);
    assert.match(frameSvg(sample, track, 108), /Second recorded line/);
    for (const scene of rotation([], Object.keys(locations).length)) {
      const script = { ...sample, scene };
      const before = frameSvg(script, track, 0),
        after = frameSvg(script, track, 171);
      assert.doesNotMatch(
        before + after,
        /PRIVATE|recorded line|NaN|undefined/,
      );
      assert.notEqual(before, after);
      if (scene === "news") {
        assert.match(before, /BALITANG PUSA/);
        assert.match(after, /BREAKING MEWS/);
      }
      if (scene === "call") {
        assert.match(before, /overflow="hidden"/);
        assert.match(after, /translate\(151 3/);
      }
      await sharp(Buffer.from(after)).resize(90).png().toBuffer();
    }
  } finally {
    db.close();
  }
});
