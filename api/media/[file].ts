import { assetUrl } from "../../server/assets.ts";
import { catalog } from "../../server/catalog.ts";
export default {
  async fetch(req: Request) {
    if (!["GET", "HEAD"].includes(req.method))
      return new Response(null, { status: 405 });
    const id = new URL(req.url).pathname.match(
      /^\/api\/media\/(deep|orbit|reel-[1-9]\d*)\.mp4$/,
    )?.[1];
    if (!id) return new Response(null, { status: 404 });
    try {
      const db = await catalog(process.env.HQ_DB);
      const key = await db.publishedKey(id);
      const location = key
        ? assetUrl(key)
        : !id.startsWith("reel-") && (await db.visible(id))
          ? "/media/" + id + ".mp4"
          : undefined;
      if (location)
        return new Response(null, {
          status: 307,
          headers: { Location: location, "Cache-Control": "private, no-store" },
        });
      return new Response(null, { status: key ? 503 : 404 });
    } catch {
      return new Response(null, { status: 503 });
    }
  },
};
