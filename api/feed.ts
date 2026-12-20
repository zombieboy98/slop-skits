import { catalog } from "../server/catalog.ts";
import { z } from "zod";
const headers = { "Cache-Control": "no-store" };
export default {
  async fetch(req: Request) {
    try {
      const db = await catalog(process.env.HQ_DB);
      if (req.method === "GET")
        return Response.json(await db.feed(), { headers });
      if (req.method !== "POST") return new Response(null, { status: 405 });
      if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
        return new Response(null, { status: 415 });
      const body = await req.text();
      if (body.length > 16000) return new Response(null, { status: 413 });
      await db.record(JSON.parse(body), req.headers.get("x-guest") ?? "");
      return new Response(null, { status: 204, headers });
    } catch (e) {
      const invalid =
        req.method === "POST" &&
        (e instanceof SyntaxError ||
          e instanceof z.ZodError ||
          (e instanceof Error && e.message === "Unavailable"));
      return new Response(null, { status: invalid ? 400 : 503, headers });
    }
  },
};
