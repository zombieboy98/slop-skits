import { publicOutcome } from "./outcomes.ts";
import type { Task } from "../packages/core/src/activity.ts";
import { classify } from "../packages/core/src/kinds.ts";
const labels = {
  Analysis: "Analyze audience data",
  Development: "Develop software",
  Testing: "Test the app",
  Deployment: "Production deployment",
  Research: "Research ideas",
  Planning: "Review a brief",
  Production: "Produce a skit",
};
export function publicJob(t: Task): Task {
  const kind = classify(t.agent, t.title);
  let title = labels[kind];
  if (t.agent === "Pip" && t.title === "Plan skits from viewer feedback")
    title = "Analyze audience feedback";
  if (t.agent === "Pip" && t.title === "Review scripts for publication")
    title = "Review scripts for publication";
  if (t.agent === "Reel" && t.title === "Write batch scripts")
    title = "Write batch scripts";
  if (t.agent === "Reel" && t.title.startsWith("Render and publish · "))
    title = "Render and publish a skit";
  if (t.agent === "Byte" && kind === "Development") {
    if (/\becho\b/i.test(t.title)) title = "Echo’s Studio workspace";
    else if (/\baudio\b/i.test(t.title)) title = "Audio library and discovery";
    else if (/\b(zzz|blocked)\b/i.test(t.title))
      title = "Agent waiting indicators";
    else if (/\b(history|commit)\b/i.test(t.title))
      title = "Task history and commits";
    else if (/\b(studio|floor)\b/i.test(t.title)) title = "Studio floor";
    else if (/\b(feed|playback)\b/i.test(t.title)) title = "Video feed";
  }
  return {
    id: t.id,
    agent: t.agent,
    state: t.state,
    created: t.created,
    started: t.started,
    finished: t.finished,
    title,
    priority: t.priority,
    commit: t.commit,
    result: publicOutcome(t),
    stage: null,
    artifact: null,
  };
}
