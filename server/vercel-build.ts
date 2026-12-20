import { build } from "vite";
import { cpSync } from "node:fs";
const target = "apps/feed/dist";
cpSync("apps/hq/dist", target + "/studio", { recursive: true });
// Keep the Node entrypoints and their imports runnable as plain ESM on Vercel.
await build({
  configFile: false,
  envDir: false,
  build: {
    ssr: true,
    target: "node24",
    outDir: "server/dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        inbox: "server/hosted/inbox.ts",
        session: "server/hosted/session.ts",
        production: "server/hosted/production.ts",
        feed: "server/hosted/feed.ts",
        studio: "server/hosted/studio.ts",
        media: "server/hosted/media.ts",
      },
      output: {
        entryFileNames: "[name].mjs",
        chunkFileNames: "[name]-[hash].mjs",
      },
    },
  },
});
