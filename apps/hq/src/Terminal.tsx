import { TaskIcon } from "./Queue";
import { classify } from "../../../packages/core/src/kinds.ts";
import { TerminalSquare } from "lucide-react";
import type { Task } from "../../../packages/core/src/activity.ts";
import type { Employee } from "./staff";
export function Terminal({
  person,
  tasks,
  connected,
}: {
  person: Employee;
  tasks: Task[];
  connected: boolean;
}) {
  const mine = tasks.filter((t) => t.agent === person.name);
  const groups = [
    {
      label: "Working now",
      rows: mine.filter((t) => t.state === "running"),
      empty: "Idle",
    },
    {
      label: "Up next",
      rows: mine.filter((t) => t.state === "queued"),
      empty: "Queue empty",
    },
    {
      label: "History",
      rows: mine.filter((t) => t.finished !== null),
      empty: "No completed runs yet",
    },
  ];
  return (
    <div className="terminal">
      <div className="prompt" style={{ color: person.color }}>
        <TerminalSquare size={17} /> {person.name.toLowerCase()}@studio ~ $
        status
      </div>
      {!connected && <p>Disconnected · Last known activity</p>}
      {groups.map(({ label, rows, empty }) => (
        <div className="group" key={label}>
          <h3>
            {label} <em>{rows.length}</em>
          </h3>
          {!rows.length && <p>{empty}</p>}
          {rows.map((t) => (
            <div key={t.id} className="entry">
              <div className={"state " + t.state}>
                <TaskIcon task={t} /> {classify(t.agent, t.title)} #{t.id} ·{" "}
                {t.priority} · {t.state} ·{" "}
                {new Date(
                  t.finished ?? t.started ?? t.created,
                ).toLocaleString()}
              </div>
              <div>{t.title}</div>
              {t.ruleVersion && <small>Rules v{t.ruleVersion}</small>}
              {!t.finished && t.stage && <p>{t.stage}</p>}
              {t.commit && t.state === "done" && (
                <div>
                  <a
                    href={
                      "https://github.com/zombieboy98/slop-skits/commit/" +
                      t.commit
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View commit {t.commit.slice(0, 8)} ↗
                  </a>
                </div>
              )}
              {t.artifact && t.state === "done" && (
                <a
                  href={"/api/outputs/" + t.id + "." + t.artifact}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t.artifact === "mp4"
                    ? "Watch video"
                    : t.artifact === "patch"
                      ? "Inspect patch"
                      : "Read memo"}{" "}
                  ↗
                </a>
              )}
              {t.result && (
                <p>
                  {t.result}
                  {t.finished && t.started
                    ? " · " + Math.ceil((t.finished - t.started) / 1000) + "s"
                    : ""}
                </p>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
