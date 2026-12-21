import { configuration, assetUrl } from "../assets.ts";
import { bucketObject } from "../probes.ts";
export async function upload(id: string, body: Buffer) {
  if (!/^comic-[a-f0-9-]{36}$/.test(id)) throw Error("Invalid comic ID");
  const key = "comics/" + id + ".webp";
  const { client, url, origin } = bucketObject(configuration(), key);
  const target = assetUrl(key, origin);
  if (!target) throw Error("Upload failed");
  const put = await client.fetch(url, {
    method: "PUT",
    body: new Uint8Array(body),
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!put.ok) throw Error("Upload failed");
  const check = await fetch(target, {
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  });
  if (!check.ok || !Buffer.from(await check.arrayBuffer()).equals(body))
    throw Error("Comic verification failed");
}
