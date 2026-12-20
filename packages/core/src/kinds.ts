import { z } from "zod";
export const kind = z.enum([
  "Analysis",
  "Research",
  "Deployment",
  "Testing",
  "Development",
  "Production",
  "Planning",
]);
export type Kind = z.infer<typeof kind>;
export function classify(owner: string, title: string): Kind {
  if (
    owner === "Pip" &&
    ["Analyze audience feedback", "Plan skits from viewer feedback"].includes(
      title,
    )
  )
    return "Analysis";
  if (owner === "Pip") return "Planning";
  if (
    owner === "Byte" &&
    /^(build|implement|add|fix|create|update|design|automate|enable|give|show|replace|improve|refactor|make|change|remove|move|integrate|support|redesign)\b/i.test(
      title,
    )
  )
    return "Development";
  if (
    /\b(deploy\w*|publish\w*|push to|release|migrate|migration|rollback)\b/i.test(
      title,
    )
  )
    return "Deployment";
  if (/\b(analy[sz]\w*|metrics|report|retention|analytics)\b/i.test(title))
    return "Analysis";
  if (/\b(research|investigate|benchmark|survey)\b/i.test(title))
    return "Research";
  if (/\b(tests?|testing|verify|qa|checks?|lint|typecheck)\b/i.test(title))
    return "Testing";
  return owner === "Reel"
    ? "Production"
    : owner === "Byte"
      ? "Development"
      : "Analysis";
}
