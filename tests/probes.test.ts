import { test } from "node:test";
import assert from "node:assert/strict";
import { checkR2 } from "../server/probes.ts";
const env = {
  R2_ACCOUNT_ID: "a".repeat(32),
  R2_BUCKET: "sample",
  R2_ACCESS_KEY_ID: "placeholder",
  R2_SECRET_ACCESS_KEY: "secret-value",
  R2_PUBLIC_URL: "https://media.example.com",
};
void test("missing credentials name the variable without leaking values", async () => {
  const rows = await checkR2({ ...env, R2_ACCESS_KEY_ID: "" });
  assert.match(JSON.stringify(rows), /R2_ACCESS_KEY_ID/);
  assert.doesNotMatch(JSON.stringify(rows), /secret-value/);
});
for (const valid of [true, false]) {
  void test(
    "public range " + (valid ? "verified" : "mismatch") + " and cleanup",
    async () => {
      const methods: string[] = [];
      let body = "";
      const rows = await checkR2(env, async (input, init) => {
        const req = new Request(input, init);
        methods.push(req.method);
        if (req.method === "PUT") body = await req.text();
        if (req.headers.has("Range")) {
          assert.equal(req.headers.has("Authorization"), false);
          return new Response(valid ? body.slice(0, 8) : "wrong", {
            status: 206,
          });
        }
        assert.ok(req.headers.has("Authorization"));
        return new Response(body);
      });
      assert.deepEqual(methods, ["PUT", "GET", "GET", "DELETE"]);
      assert.deepEqual(
        rows.map((r) => r.status),
        ["pass", valid ? "pass" : "fail"],
      );
    },
  );
}
