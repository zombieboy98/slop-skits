import type { Clip, Tab } from "../../../packages/core/src/catalog.ts";
import { send } from "./clips";
export function observe(
  video: HTMLVideoElement,
  clip: Clip,
  tab: Tab,
  select: () => void,
) {
  let visible = false,
    manual = false,
    dialog = false,
    watched = 0,
    loops = 0,
    position = 0;
  function sample() {
    const next = video.currentTime;
    if (visible && next > position && !video.seeking)
      watched += next - position;
    position = next;
  }
  function flush(reason: "exit" | "hidden" | "skip" | "tab") {
    sample();
    if (watched > 0.001)
      void send({
        type: "view",
        id: clip.id,
        tab,
        exposure: crypto.randomUUID(),
        watched: Math.round(watched * 1000),
        position: Math.round(position * 1000),
        loops,
        reason,
      }).catch(() => {});
    watched = 0;
    loops = 0;
  }
  function update() {
    if (visible && !manual && !dialog && !document.hidden)
      void video.play().catch(() => {});
    else video.pause();
  }
  function ended() {
    sample();
    loops++;
    video.currentTime = 0;
    position = 0;
    update();
  }
  function hide() {
    if (document.hidden) {
      flush("hidden");
      video.pause();
    } else update();
  }
  function exit() {
    flush("exit");
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      const active = (entry?.intersectionRatio ?? 0) >= 0.65;
      if (active === visible) return;
      if (active) {
        select();
        position = video.currentTime;
      } else {
        flush("skip");
        manual = false;
        video.currentTime = 0;
        position = 0;
      }
      visible = active;
      update();
    },
    { threshold: 0.65 },
  );
  observer.observe(video);
  video.addEventListener("timeupdate", sample);
  video.addEventListener("ended", ended);
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", exit);
  return {
    toggle() {
      manual = !video.paused;
      update();
    },
    feedback(open: boolean) {
      dialog = open;
      update();
    },
    dispose() {
      observer.disconnect();
      flush("tab");
      visible = false;
      video.pause();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", exit);
      video.removeEventListener("timeupdate", sample);
      video.removeEventListener("ended", ended);
    },
  };
}
