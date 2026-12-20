import { test } from "node:test";
import assert from "node:assert/strict";
import { httpServer } from "../server/http.ts";
import { once } from "node:events";
import { catalog } from "../server/catalog.ts";
import { videoRoutes } from "../server/videos.ts";
import { review } from "../packages/core/src/catalog.ts";

await test("a stable media link follows domain changes and respects publication", async (t) => {
  const db = await catalog(":memory:");
  const route = videoRoutes(false, db);
  const server = httpServer(async (req, res) => {
    if (!(await route(req, res))) res.writeHead(404).end();
  });
  const prior = process.env.R2_PUBLIC_URL;
  t.after(() => {
    if (prior === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = prior;
    server.close();
    db.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const load = () =>
    fetch("http://127.0.0.1:" + addr.port + "/api/media/deep.mp4", {
      redirect: "manual",
      method: "HEAD",
    });
  await assert.rejects(
    async () =>
      await db.registerUpload("deep", "https://old.example/video.mp4"),
  );
  await assert.rejects(
    async () => await db.registerUpload("deep", "../secret.mp4"),
  );
  await db.registerUpload("deep", "videos/skit #1.mp4");
  for (const origin of ["https://initial.example/", "https://new.example"]) {
    process.env.R2_PUBLIC_URL = origin;
    const response = await load();
    assert.equal(response.status, 307);
    assert.equal(
      response.headers.get("location"),
      new URL(origin).origin + "/videos/skit%20%231.mp4",
    );
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
  const clip = (await db.reports()).find((c) => c.id === "deep");
  await db.save({ ...review.strip().parse(clip), visible: false });
  assert.equal((await load()).status, 404);
  await assert.rejects(
    async () => await db.registerUpload("deep", "video.mp4"),
  );
});
