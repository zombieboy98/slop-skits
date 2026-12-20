import { session, reply } from "./access.ts";
export default {
  async fetch(req: Request) {
    try {
      return await session(req);
    } catch {
      return reply(503);
    }
  },
};
