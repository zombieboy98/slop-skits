import { build } from "vite";
import { cpSync, mkdirSync, copyFileSync } from "node:fs";
const target = "apps/feed/dist";
cpSync("apps/hq/dist", target + "/studio", { recursive: true });
mkdirSync(target + "/media", { recursive: true });
for (const name of ["orbit", "deep"])
  copyFileSync(
    "media/examples/" + name + ".mp4",
    target + "/media/" + name + ".mp4",
  );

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
