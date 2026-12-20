import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { connection, database, type Store } from "./database.ts";
import { catalog } from "./catalog.ts";
import { openInbox } from "./store.ts";
import { production } from "./production.ts";

const tables = [
  "requests",
  "discussions",
  "work",
  "runs",
  "priorities",
  "deliveries",
  "queue_changes",
  "specialists",
  "delegates",
  "employee_rules",
  "job_rules",
  "studio_tokens",
  "directions",
  "clips",
  "draft_media",
  "video_assets",
  "votes",
  "comments",
  "plays",
  "sounds",
  "soundtrack",
  "extra_sounds",
  "production",
  "production_scripts",
  "studio_decisions",
  "single_releases",
];
const generated = new Set([
  "requests",
  "work",
  "sounds",
  "directions",
  "studio_decisions",
]);
const simulation = Error("Rollback rehearsal");
async function transfer(db: Store, source: DatabaseSync) {
  const marker = await db
    .prepare(
      "INSERT INTO slopskits.imports(source) VALUES('hq-v1') ON CONFLICT DO NOTHING",
    )
    .run();
  if (!marker.changes) throw Error("Studio was already imported");
  let count = 0;
  for (const table of tables) {
    const rows = source.prepare("SELECT * FROM " + table).all();
    const target = "slopskits." + table;
    if (await db.prepare("SELECT 1 FROM " + target + " LIMIT 1").get())
      throw Error("Nonempty target " + table);
    if (!rows.length) continue;
    const columns = Object.keys(rows[0] ?? {});
    if (columns.some((k) => !/^\w+$/.test(k))) throw Error("Unexpected field");
    const names = columns.map((k) => '"' + k + '"').join(",");
    for (let offset = 0; offset < rows.length; offset += 100) {
      const batch = rows.slice(offset, offset + 100);
      const params = batch
        .map(() => "(" + columns.map(() => "?").join(",") + ")")
        .join(",");
      const values = batch.flatMap((row) =>
        columns.map((k) => {
          const v = row[k];
          return v instanceof Uint8Array ? Buffer.from(v) : (v ?? null);
        }),
      );
      await db
        .prepare("INSERT INTO " + target + "(" + names + ") VALUES " + params)
        .run(...values);
    }
    if (generated.has(table))
      await db
        .prepare(
          "SELECT setval(pg_get_serial_sequence('" +
            target +
            "','id'), max(id)) FROM " +
            target,
        )
        .get();
    if (
      (await db.prepare("SELECT count(*) n FROM " + target).get())?.n !==
      rows.length
    )
      throw Error("Count mismatch " + table);
    count += rows.length;
  }
  return count;
}
async function migrate(rehearse: boolean) {
  const source = new DatabaseSync(".data/hq.sqlite", { readOnly: true });
  const db = await database();
  try {
    source.exec("BEGIN");
    if (source.prepare("SELECT 1 FROM work WHERE state='running'").get())
      throw Error("Wait for active workers");
    await db.atomic(async () => {
      if (rehearse) {
        if (
          (
            await db
              .prepare("SELECT to_regnamespace('slopskits') AS existing")
              .get()
          )?.existing
        )
          throw Error("Schema already exists");
        await db.exec(
          readFileSync("supabase/migrations/20261220090000_studio.sql", "utf8"),
        );
      }
      const count = await transfer(db, source);
      const studio = await openInbox();
      const floor = await production(undefined);
      const feed = await catalog();
      const tracks = await floor.audio.list();
      for (const a of tracks) if (a.seconds > 0) await floor.audio.read(a.id);
      console.log({
        records: count,
        tasks: (await studio.work.list()).length,
        inbox: (await studio.list()).length,
        directions: (await floor.history()).length,
        sounds: tracks.length,
        clips: (await feed.reports()).length,
        public: (await feed.feed()).length,
        views: (await floor.audienceImpact()).current.views,
      });
      if (rehearse) {
        const id = await studio.work.assign(
          "Byte",
          "Check import",
          "Temporary test",
        );
        const claimed = await studio.work.claim(id, "test", false);
        if (!claimed || claimed.brief !== "Temporary test")
          throw Error("Worker pickup failed");
        await studio.work.finish(id, 0);
        await studio.add({ message: "Test a founder request" });
        const example = (await feed.feed())[0];
        if (example)
          await feed.record(
            { type: "vote", value: "laugh", id: example.id },
            crypto.randomUUID(),
          );
        await studio.work.pendingTasks();
        console.log(
          "Verified task pickup, completion, founder request and feedback",
        );
        throw simulation;
      }
    });
  } finally {
    source.close();
    await connection().end({ timeout: 2 });
  }
}
if (import.meta.main) {
  await migrate(!process.argv.includes("--apply")).catch((e: unknown) => {
    if (e === simulation) {
      console.log("Import validated and rolled back");
      return;
    }
    console.error(
      e instanceof Error ? e.message.slice(0, 240) : "Import failed",
    );
    process.exitCode = 1;
  });
}
