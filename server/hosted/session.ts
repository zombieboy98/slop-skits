import { forRequest } from "../database.ts";
import { session, reply } from "./access.ts";
export default {
  async fetch(req: Request) {
    try {
      return await forRequest(() => session(req));
    } catch {
      return reply(503);
    }
  },
};
