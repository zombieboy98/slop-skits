import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";

export function configuration() {
  return {
    ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}),
    ...process.env,
  };
}

export const publicOrigin = z
  .url()
  .refine((value) => /^https:\/\/[a-z0-9.-]+\/?$/i.test(value));
export const objectKey = z
  .string()
  .max(1024)
  .refine((key) =>
    key
      .split("/")
      .every(
        (part) =>
          part !== "" && part !== "." && part !== ".." && !/[\\:]/.test(part),
      ),
  );

export function assetUrl(key: string, origin = configuration().R2_PUBLIC_URL) {
  const base = publicOrigin.safeParse(origin);
  const path = objectKey.safeParse(key);
  if (!base.success || !path.success) return;
  return new URL(
    path.data.split("/").map(encodeURIComponent).join("/"),
    base.data,
  ).href;
}
