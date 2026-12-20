import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { session, authorized } from "../server/hosted/access.ts";
import { database } from "../server/database.ts";

await test("hosted sessions require same-origin login, expire, rotate and throttle", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/founder-");
  const path = dir + "/auth.sqlite";
  const password = crypto.randomUUID();
  const origin = "https://example.com";
  const url = origin + "/api/session";
  const before = { ...process.env };
  process.env.HQ_DB = path;
  delete process.env.FOUNDER_PASSWORD;
  t.after(() => {
    process.env = before;
    rmSync(dir, { recursive: true, force: true });
  });
  const login = (body: string = password, source = origin) =>
    session(
      new Request(url, {
        method: "POST",
        headers: { origin: source, "X-Studio-Login": "1" },
        body,
      }),
    );
  assert.equal((await login()).status, 503);
  process.env.FOUNDER_PASSWORD = password;
  assert.equal(
    (await login(password, "https://another.example.com")).status,
    403,
  );
  const response = await login();
  assert.equal(response.status, 204);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert(cookie);
  const req = new Request(url, { headers: { cookie } });
  assert(await authorized(req));
  process.env.FOUNDER_PASSWORD = crypto.randomUUID();
  assert.equal(await authorized(req), false);
  process.env.FOUNDER_PASSWORD = password;
  const db = await database(path);
  await db.exec("UPDATE founder_sessions SET expires=0");
  db.close();
  assert.equal(await authorized(req), false);
  for (let i = 0; i < 8; i++) assert.equal((await login("wrong")).status, 401);
  assert.equal((await login()).status, 429);
});
