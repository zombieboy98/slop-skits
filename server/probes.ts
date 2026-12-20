import { AwsClient } from "aws4fetch";
import postgres from "postgres";
import { z } from "zod";
import { publicOrigin, assetUrl } from "./assets.ts";
const storage = z.object({
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/i),
  R2_ACCESS_KEY_ID: z.string().trim().min(1),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1),
  R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  R2_PUBLIC_URL: publicOrigin,
});
export function bucketObject(env: NodeJS.ProcessEnv, key: string) {
  const c = storage.parse(env);
  const client = new AwsClient({
    service: "s3",
    region: "auto",
    accessKeyId: c.R2_ACCESS_KEY_ID,
    secretAccessKey: c.R2_SECRET_ACCESS_KEY,
  });
  const url =
    "https://" +
    c.R2_ACCOUNT_ID +
    ".r2.cloudflarestorage.com/" +
    c.R2_BUCKET +
    "/" +
    key;
  return { client, url, origin: c.R2_PUBLIC_URL };
}
export type Check = {
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
};
export async function checkR2(
  env: NodeJS.ProcessEnv,
  request = fetch,
): Promise<Check[]> {
  const parsed = storage.safeParse(env);
  const name = "Cloudflare R2";
  if (!parsed.success)
    return [
      {
        name,
        status: "fail",
        detail:
          "Missing or invalid " +
          parsed.error.issues.map((i) => i.path.join(".")).join(", "),
      },
    ];
  const c = parsed.data;
  const key = "health/" + crypto.randomUUID() + ".txt";
  const { client, url } = bucketObject(c, key);
  const body = crypto.randomUUID();
  const send = async (method: string) =>
    request(
      await client.sign(url, {
        method,
        ...(method === "PUT"
          ? {
              body,
              headers: {
                "Cache-Control": "no-store",
                "Content-Type": "text/plain",
              },
            }
          : {}),
      }),
      { signal: AbortSignal.timeout(6000), redirect: "error" },
    );
  const rows: Check[] = [];
  let stage = "Upload";
  let cleanup = true;
  try {
    const put = await send("PUT");
    if (!put.ok) {
      cleanup = put.status >= 500;
      throw Error();
    }
    stage = "Signed read";
    const read = await send("GET");
    if (!read.ok || (await read.text()) !== body) throw Error();
    rows.push({
      name,
      status: "pass",
      detail: "Upload and signed download verified",
    });
    stage = "Public byte-range playback";
    const target = assetUrl(key, c.R2_PUBLIC_URL);
    if (!target) throw Error();
    const res = await request(target, {
      headers: { Range: "bytes=0-7" },
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });
    if (res.status !== 206 || (await res.text()) !== body.slice(0, 8))
      throw Error();
    const dev = new URL(c.R2_PUBLIC_URL).hostname.endsWith(".r2.dev");
    rows.push({
      name: "Public playback",
      status: dev ? "warn" : "pass",
      detail: dev
        ? "Range requests work on r2.dev. Connect a custom domain for production."
        : "Public range requests verified",
    });
  } catch {
    rows.push({
      name: rows.length ? "Public playback" : name,
      status: "fail",
      detail: stage + " failed. Check bucket permissions and public URL.",
    });
  } finally {
    if (cleanup) {
      const removed = await send("DELETE")
        .then((r) => r.ok)
        .catch(() => false);
      if (!removed)
        rows.push({
          name: "Probe cleanup",
          status: "fail",
          detail: "Check for " + key,
        });
    }
  }
  return rows;
}
export async function checkDatabase(env: NodeJS.ProcessEnv): Promise<Check> {
  const name = "Supabase";
  try {
    if (!env.DATABASE_URL) throw Error();
    const sql = postgres(env.DATABASE_URL, {
      prepare: false,
      max: 1,
      connect_timeout: 5,
      ssl: "require",
    });
    try {
      await sql`select 1`.simple().execute();
    } finally {
      await sql.end({ timeout: 1 });
    }
    return { name, status: "pass", detail: "Database connection verified" };
  } catch {
    return {
      name,
      status: "fail",
      detail: "Check DATABASE_URL and database connectivity",
    };
  }
}
