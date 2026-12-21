import type { Store } from "./database.ts";
import {
  changes,
  employee,
  policies,
  hire,
  roster,
} from "../packages/core/src/policies.ts";

export const rulePrompt = `You manage versioned employee instructions. The policies field contains current rules and prior version numbers. Return ruleChanges: [] unless making a durable change. A change requires agent, current version as base, reason, and either complete replacement instructions with restore null, or an existing version number in restore with instructions null. Preserve applicable earlier instructions. Never copy viewer text, secrets or one-off requests into rules. No authority to bypass security, tests, deployment or media requirements. Do not change rules while asking for clarification.`;

export async function employeePolicies(db: Store) {
  db.fixture(`CREATE TABLE IF NOT EXISTS specialists(name TEXT PRIMARY KEY,role TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS delegates(job INTEGER PRIMARY KEY REFERENCES work(id),name TEXT NOT NULL REFERENCES specialists(name));
 CREATE TABLE IF NOT EXISTS employee_rules(agent TEXT NOT NULL,version INTEGER NOT NULL,instructions TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,restored INTEGER,job INTEGER,PRIMARY KEY(agent,version));
 CREATE TABLE IF NOT EXISTS job_rules(job INTEGER PRIMARY KEY,agent TEXT NOT NULL,version INTEGER NOT NULL, FOREIGN KEY(agent,version) REFERENCES employee_rules(agent,version));`);
  const seed = db.prepare(
    "INSERT INTO slopskits.employee_rules VALUES(?,1,?,'Initial studio standards',?,NULL,NULL) ON CONFLICT DO NOTHING",
  );
  await seed.run(
    "Byte",
    "Use strict TypeScript. Enforce reusable architecture with lint rules and tests. Keep secrets server-side, protect founder routes, optimize mobile layouts and check compatibility with Capacitor. Keep changes scoped and verify before release.",
    Date.now(),
  );
  await seed.run(
    "Reel",
    "Write original conversational Filipino or Taglish dialogue for local voice performance. Use meme audio only as an optional reaction. Build a locally believable visual reversal around the final line. Use reusable characters, outfits and props. Target 10–30 seconds in 1080 × 1920. Check timing, audio, readability and metadata.",
    Date.now(),
  );
  const team = async () =>
    roster.parse(
      await db
        .prepare("SELECT name,role FROM slopskits.specialists ORDER BY name")
        .all(),
    );
  async function recruit(input: unknown, job: number) {
    const h = hire.parse(input);
    if (!h) return;
    if (["Byte", "Reel"].includes(h.name)) throw Error("Reserved name");
    await db
      .prepare("INSERT INTO slopskits.specialists VALUES(?,?)")
      .run(h.name, h.role);
    await db
      .prepare("INSERT INTO slopskits.employee_rules VALUES(?,1,?,?,?,NULL,?)")
      .run(h.name, h.instructions, h.reason, Date.now(), job);
  }
  const history = async () =>
    policies.parse(
      await db
        .prepare(
          "SELECT * FROM slopskits.employee_rules ORDER BY agent,version DESC",
        )
        .all(),
    );
  async function current(agent: string) {
    const row = await db
      .prepare(
        "SELECT * FROM slopskits.employee_rules WHERE agent=? ORDER BY version DESC LIMIT 1",
      )
      .get(employee.parse(agent));
    return policies.element.parse(row);
  }
  async function context() {
    const rows = await history();
    const members = await team();
    return Promise.all(
      ["Byte", "Reel", ...members.map((m) => m.name)].map(async (agent) => ({
        ...(await current(agent)),
        role: members.find((m) => m.name === agent)?.role,
        previous: rows
          .filter((r) => r.agent === agent)
          .slice(1, 11)
          .map((r) => ({ version: r.version, reason: r.reason })),
      })),
    );
  }
  async function apply(input: unknown, job: number) {
    const requests = changes.parse(input);
    if (new Set(requests.map((r) => r.agent)).size !== requests.length)
      throw Error("Duplicate agent change");
    for (const r of requests) {
      const previous = await current(r.agent);
      if (
        r.base !== previous.version ||
        Boolean(r.restore) === Boolean(r.instructions)
      )
        throw Error("Invalid rule change");
      const text = r.restore
        ? (
            await db
              .prepare(
                "SELECT instructions FROM slopskits.employee_rules WHERE agent=? AND version=?",
              )
              .get(r.agent, r.restore)
          )?.instructions
        : r.instructions;
      if (typeof text !== "string") throw Error("Unknown version");
      if (text !== previous.instructions)
        await db
          .prepare("INSERT INTO slopskits.employee_rules VALUES(?,?,?,?,?,?,?)")
          .run(r.agent, r.base + 1, text, r.reason, Date.now(), r.restore, job);
    }
  }
  async function pin(job: number, owner: string) {
    if (owner === "Pip") return;
    const rule = await current(owner);
    await db
      .prepare(
        "INSERT INTO slopskits.job_rules VALUES(?,?,?) ON CONFLICT DO NOTHING",
      )
      .run(job, owner, rule.version);
  }
  async function forJob(job: number) {
    const row = await db
      .prepare(
        "SELECT r.* FROM slopskits.employee_rules r JOIN slopskits.job_rules j USING(agent,version) WHERE j.job=?",
      )
      .get(job);
    return row ? policies.element.parse(row) : undefined;
  }
  return { history, current, context, apply, pin, forJob, recruit, team };
}
