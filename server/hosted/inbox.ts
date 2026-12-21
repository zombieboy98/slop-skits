import { readTasks } from "../work.ts";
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
      const [inbox, directions, production, audio, tasks] = await Promise.all([
        readInbox(db),
        controls.history(),
        controls.status(),
        db
          .prepare("SELECT 1 FROM slopskits.sounds WHERE length(pcm)>0 LIMIT 1")
          .get(),
        readTasks(db),
      ]);
      return reply(200, {
        inbox,
        directions,
        production,
        tasks,
        audioReady: !!audio,
      });
    } finally {
      db.close();
    }
  }
  const store = await openInbox(process.env.HQ_DB);
  try {
    const {
      guided = false,
      token,
      ...input
    } = z
      .object({ guided: z.boolean().optional(), token: z.uuid().optional() })
      .passthrough()
      .parse(await req.json());
    if ("retryByte" in input) {
      const id = await store.work.retryByte(
        z.number().int().positive().parse(input.retryByte),
      );
      return id ? reply(201, { id }) : reply(409);
    }
    const id =
      "id" in input
        ? await store.act(input, !guided)
        : await store.add(input, !guided, token);
    return reply(201, { id });
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError) return reply(400);
    if (
      e instanceof Error &&
      ["Stale discussion", "Conflicting submission"].includes(e.message)
    )
      return reply(409);
    return reply(503);
  } finally {
    store.close();
  }
});
