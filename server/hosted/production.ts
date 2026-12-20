import { database } from "../database.ts";
import { campaignControls } from "../campaign.ts";
import { founderRoute, reply } from "./access.ts";
export default founderRoute(async (req) => {
  if (req.method !== "POST") return reply(405);
  if (req.headers.get("x-studio-control") !== "1") return reply(403);
  const db = await database(process.env.HQ_DB);
  try {
    await campaignControls(db).command(await req.json());
    return reply(204);
  } catch {
    return reply(400);
  } finally {
    db.close();
  }
});
