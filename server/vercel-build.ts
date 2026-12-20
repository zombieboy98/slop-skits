import { cpSync, mkdirSync, copyFileSync } from "node:fs";
const target = "apps/feed/dist";
cpSync("apps/hq/dist", target + "/studio", { recursive: true });
mkdirSync(target + "/media", { recursive: true });
for (const name of ["orbit", "deep"])
  copyFileSync(
    "media/examples/" + name + ".mp4",
    target + "/media/" + name + ".mp4",
  );
