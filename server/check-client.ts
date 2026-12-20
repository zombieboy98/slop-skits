import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { configuration } from "./assets.ts";
const env = configuration();
const privateKeys = [
  "YOUTUBE_API_KEY",
  "FOUNDER_PASSWORD",
  "DATABASE_URL",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_ACCOUNT_ID",
];
const blocked = privateKeys
  .flatMap((name) => [name, env[name]])
  .filter((v): v is string => !!v && v.length >= 8);
if (env.DATABASE_URL) {
  try {
    const password = new URL(env.DATABASE_URL).password;
    if (password.length >= 8)
      blocked.push(password, decodeURIComponent(password));
  } catch {
    throw Error("Invalid database configuration");
  }
}
for (const app of ["hq", "feed"]) {
  const root = join("apps", app, "dist");
  for (const file of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!file.isFile()) continue;
    const bytes = readFileSync(join(file.parentPath, file.name));
    if (blocked.some((value) => bytes.includes(value)))
      throw Error("Server-only configuration detected in " + app + " build");
  }
}
console.log("Checked both browser builds for server-only configuration");
