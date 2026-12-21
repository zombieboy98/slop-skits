import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../server/catalog.ts";
import { comicId } from "../packages/core/src/catalog.ts";

await test("comic dwell and shares never enter playback reports", async () => {
  const db = await catalog(":memory:");
  try {
    const guest = crypto.randomUUID();
    const base = { id: comicId, tab: "Hot", exposure: crypto.randomUUID() };
    const dwell = {
      ...base,
      type: "dwell",
      milliseconds: 1400,
      reason: "skip",
    };
    await db.record(dwell, guest);
    await db.record(dwell, guest);
    await db.record(
      { ...base, exposure: crypto.randomUUID(), type: "share" },
      guest,
    );
    await db.record({ id: comicId, type: "vote", value: "laugh" }, guest);
    await assert.rejects(
      db.record(
        {
          ...base,
          type: "view",
          watched: 1400,
          position: 0,
          loops: 1,
          reason: "skip",
        },
        guest,
      ),
    );
    await assert.rejects(db.record({ ...dwell, milliseconds: -1 }, guest));
    await assert.rejects(db.record({ ...dwell, id: "reel-999" }, guest));
    const reports = await db.reports();
    assert.equal(reports.length, 2);
    assert.ok(
      reports.every(
        (row) => row.views === 0 && row.completion === 0 && row.laughs === 0,
      ),
    );
  } finally {
    db.close();
  }
});

await test("the pilot deduplicates exposure IDs and closes collection after 48 hours", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "comic-"));
  const path = join(dir, "pilot.sqlite");
  const db = await catalog(path);
  const sql = new DatabaseSync(path);
  t.after(() => {
    sql.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const guest = crypto.randomUUID();
  const event = {
    type: "dwell",
    id: comicId,
    exposure: crypto.randomUUID(),
    tab: "Fresh",
    milliseconds: 1900,
    reason: "skip",
  };
  await db.record(event, guest);
  await db.record(event, guest);
  await db.record(
    { ...event, id: "orbit", exposure: crypto.randomUUID() },
    guest,
  );
  await db.record(
    { type: "vote", id: comicId, tab: "Fresh", value: "laugh" },
    guest,
  );
  sql.exec("UPDATE comic_window SET started=started-172800000");
  await db.record({ ...event, exposure: crypto.randomUUID() }, guest);
  assert.equal(sql.prepare("SELECT count(*) n FROM comic_pilot").get()?.n, 3);
  assert.equal(sql.prepare("SELECT count(*) n FROM plays").get()?.n, 0);
});
