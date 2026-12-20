import { mkdirSync } from "node:fs";
import { httpServer } from "./http.ts";
import { createServer as vite } from "vite";
import { catalog } from "./catalog.ts";
import { videoRoutes } from "./videos.ts";
mkdirSync(".data", { recursive: true });
const route = videoRoutes(false, await catalog(process.env.HQ_DB));
const port = Number(process.env.FEED_PORT ?? 4792);
const host = "127.0.0.1:" + port;
const app = httpServer(async (req, res) => {
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== "http://" + host)
  ) {
    res.writeHead(403).end();
    return;
  }
  if (req.url === "/studio") {
    res
      .writeHead(302, {
        Location:
          "http://127.0.0.1:" + Number(process.env.HQ_PORT ?? 4791) + "/",
      })
      .end();
    return;
  }
  if (await route(req, res)) return;
  if (req.url?.startsWith("/api/")) {
    res.writeHead(404).end();
    return;
  }
  frontend.middlewares(req, res);
});
const frontend = await vite({
  root: "apps/feed",
  server: {
    middlewareMode: true,
    hmr: { server: app },
    fs: {
      strict: true,
      allow: [".", "../../packages/core", "../../node_modules"],
      deny: [
        ".env",
        ".env.*",
        "**/.env*",
        "**/.data/**",
        "**/*.sqlite*",
        "**/*.pem",
        "**/*.key",
        "**/.git/**",
      ],
    },
  },
});
app.listen(port, "127.0.0.1", () => console.log("SlopSkits http://" + host));
