import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
export function httpServer(
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
) {
  return createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    });
  });
}
