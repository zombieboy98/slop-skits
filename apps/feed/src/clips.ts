import type { FeedEvent } from "../../../packages/core/src/catalog.ts";
import { openGuest } from "./guest";
export const guest = openGuest(
  () => localStorage,
  () => crypto.randomUUID(),
);
export async function send(event: FeedEvent) {
  const res = await fetch("/api/feed", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Guest": guest.id },
    body: JSON.stringify(event),
    keepalive: true,
  });
  if (!res.ok) throw Error("Unable to save");
}
