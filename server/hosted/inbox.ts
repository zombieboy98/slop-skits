import { z } from "zod";
import { database } from "../database.ts";
import { campaignControls } from "../campaign.ts";
import { openInbox, readInbox } from "../store.ts";
import { founderRoute, reply } from "./access.ts";
export default founderRoute(async (req) => {
  if (req.method === "GET") {
    const db = await database(process.env.HQ_DB);
    try {
      const controls = campaignControls(db);
      const [inbox, directions, production, audio] = await Promise.all([
        readInbox(db),
        controls.history(),
        controls.status(),
        db
          .prepare("SELECT 1 FROM slopskits.sounds WHERE length(pcm)>0 LIMIT 1")
          .get(),
      ]);
      return reply(200, { inbox, directions, production, audioReady: !!audio });
    } finally {
      db.close();
    }
  }
  const store = await openInbox(process.env.HQ_DB);
  try {
    const { guided = false, ...input } = z
      .object({ guided: z.boolean().optional() })
      .passthrough()
      .parse(await req.json());
    const id =
      "id" in input
        ? await store.act(input, !guided)
        : await store.add(input, !guided);
    return reply(201, { id });
  } catch {
    return reply(400);
  } finally {
    store.close();
  }
});
