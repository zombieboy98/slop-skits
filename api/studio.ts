import { connection } from "../server/database.ts";
export default {
  async fetch(req: Request) {
    if (req.method !== "GET") return new Response(null, { status: 405 });
    try {
      const [row] = await connection()<
        { data: string; updated: string }[]
      >`SELECT data, updated FROM slopskits.public_studio WHERE id=1`;
      if (row)
        return new Response(row.data, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, s-maxage=5",
            "X-Studio-Online": String(Date.now() - Number(row.updated) < 90000),
          },
        });
    } catch {
      /* The public API never returns database diagnostics. */
    }
    return new Response(null, { status: 503 });
  },
};
