import {
  ChartNoAxesCombined,
  Search,
  Rocket,
  FlaskConical,
  CodeXml,
  Clapperboard,
  ClipboardList,
  ChevronRight,
} from "lucide-react";
import { classify, type Kind } from "../../../packages/core/src/kinds.ts";
import type { Task } from "../../../packages/core/src/activity.ts";
import type { Employee } from "./staff";
const icons = {
  Analysis: ChartNoAxesCombined,
  Research: Search,
  Deployment: Rocket,
  Testing: FlaskConical,
  Development: CodeXml,
  Production: Clapperboard,
  Planning: ClipboardList,
} satisfies Record<Kind, typeof Search>;
export function TaskIcon({ task }: { task: Task }) {
  const type = classify(task.agent, task.title);
  const Icon = icons[type];
  return <Icon size={16} aria-label={type} role="img" />;
}
export function Queue({
  members,
  jobs,
  inspect,
  budget,
}: {
  members: Employee[];
  jobs: Task[];
  inspect: (agent: Employee) => void;
  budget: string;
}) {
  const pending = jobs.filter((t) => t.state === "queued");
  return (
    <details className="queue" open={pending.length > 0}>
      <summary
        aria-label={`Pending queue, ${pending.length} ${pending.length === 1 ? "task" : "tasks"} waiting`}
      >
        <ClipboardList size={18} /> Pending <b>{pending.length}</b>
        <ChevronRight size={16} />
      </summary>
      <div className="cards">
        {pending.length === 0 && <p>No pending assignments</p>}
        {pending.map((t) => {
          const agent = members.find((a) => a.name === t.agent);
          return (
            agent && (
              <button key={t.id} onClick={() => inspect(agent)}>
                <TaskIcon task={t} />
                <div>
                  <small style={{ color: agent.color }}>
                    {agent.name} · {classify(t.agent, t.title)} · {t.priority} ·
                    #{t.id}
                  </small>
                  {t.title}
                  {t.stage && <small>{t.stage}</small>}
                </div>
              </button>
            )
          );
        })}
      </div>
      <p>{budget}</p>
    </details>
  );
}
