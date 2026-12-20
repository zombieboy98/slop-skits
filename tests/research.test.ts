import { test } from "node:test";
import assert from "node:assert/strict";

import {
  audienceSample,
  excerpts,
  youtubeResearch,
} from "../server/research.ts";

await test("concrete moments outrank generic reactions without suppressing criticism", () => {
  assert.deepEqual(
    excerpts(
      [
        "😂😂",
        "HAHAHAHA",
        "nice one",
        "@someone 0:08 yung tingin niya 😂",
        "0:08 YUNG TINGIN NIYA!",
        "Confusing ending https://example.com",
      ],
      2,
    ),
    ["0:08 yung tingin niya 😂", "Confusing ending"],
  );
});

await test("include older popular clips once, excluding hidden and tiny samples", () => {
  const reports = Array.from({ length: 16 }, (_, i) => ({
    id: String(i),
    visible: i !== 0,
    exposed: i === 1 ? 4 : 20,
    published: i,
    laughs: 16 - i,
    comments: Array.from({ length: 10 }, (_, n) => ({
      message: "the pause " + n,
      created: n,
    })),
  }));
  const sample = audienceSample(reports);
  assert.equal(sample.length, 14);
  assert.deepEqual(
    sample
      .filter((r) => r.popular)
      .map((r) => r.report.id)
      .sort(),
    ["2", "3", "4", "5"],
  );
  assert.ok(sample.every((r) => r.feedback.length === (r.popular ? 6 : 2)));
});

await test("external research is optional, bounded, and tolerates inaccessible threads", async () => {
  let count = 0;
  const request: typeof fetch = (input, init) =>
    Promise.resolve(respond(input, init));
  function respond(input: Parameters<typeof fetch>[0], init?: RequestInit) {
    count++;
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(new Headers(init?.headers).get("X-Goog-Api-Key"), "secret");
    assert.ok(!url.href.includes("secret"));
    if (url.pathname.endsWith("/search")) {
      assert.equal(url.searchParams.get("order"), "viewCount");
      return Response.json({
        items: ["12345678901", "12345678902"].map((videoId) => ({
          id: { videoId },
          snippet: { title: "Test" },
        })),
      });
    }
    if (url.searchParams.get("videoId") === "12345678901")
      return new Response(null, { status: 403 });
    return Response.json({
      items: [
        {
          snippet: {
            topLevelComment: {
              snippet: {
                textDisplay: "Yung mukha niya 😂",
                authorDisplayName: "private",
              },
            },
          },
        },
      ],
    });
  }
  assert.equal((await youtubeResearch(undefined, request)).status, "disabled");
  assert.equal(count, 0);
  const result = await youtubeResearch("secret", request);
  assert.equal(count, 3);
  assert.equal(result.videos.length, 1);
  assert.equal(result.videos[0]?.searchRank, 2);
  assert.doesNotMatch(JSON.stringify(result), /private|secret/);
  assert.equal(
    (await youtubeResearch("secret", () => Promise.reject(Error("network"))))
      .status,
    "unavailable",
  );
});
