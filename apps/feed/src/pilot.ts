import {
  comicId,
  type Clip,
  type Tab,
} from "../../../packages/core/src/catalog.ts";
import { send } from "./clips";

const pilot = {
  id: comicId,
  title: "Baon reveal",
  niche: "Komiks · Lunch break",
} as const;
export type FeedItem = Clip | typeof pilot;

export function insertPilot(videos: Clip[]): FeedItem[] {
  if (videos.length < 2) return videos;
  const result: FeedItem[] = [...videos];
  result.splice(1, 0, pilot);
  return result;
}

export function trackDwell(
  element: HTMLElement,
  id: string,
  tab: Tab,
  select: () => void,
) {
  let visible = false;
  let blocked = false;
  let start: number | undefined;
  let elapsed = 0;
  function pause() {
    if (start !== undefined) elapsed += performance.now() - start;
    start = undefined;
  }
  function resume() {
    if (visible && !blocked && !document.hidden) start ??= performance.now();
  }
  function flush(reason: "skip" | "hidden" | "exit" | "tab") {
    pause();
    const milliseconds = Math.min(3600000, Math.round(elapsed));
    elapsed = 0;
    if (milliseconds > 0)
      void send({
        type: "dwell",
        id,
        tab,
        milliseconds,
        exposure: crypto.randomUUID(),
        reason,
      }).catch(() => {});
  }
  function visibility() {
    if (document.hidden) flush("hidden");
    else resume();
  }
  function exit() {
    flush("exit");
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      const active = (entry?.intersectionRatio ?? 0) >= 0.65;
      if (active === visible) return;
      visible = active;
      if (active) {
        select();
        resume();
      } else flush("skip");
    },
    { threshold: 0.65 },
  );
  observer.observe(element);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", exit);
  window.addEventListener("pageshow", resume);
  return {
    feedback(open: boolean) {
      blocked = open;
      if (open) pause();
      else resume();
    },
    dispose() {
      observer.disconnect();
      flush("tab");
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", exit);
      window.removeEventListener("pageshow", resume);
    },
  };
}
