import { z } from "zod";
import { useState } from "react";
import { GitCommitHorizontal, ArrowUpRight, Clock3 } from "lucide-react";
import { TaskIcon } from "./Queue";
import { classify } from "../../../packages/core/src/kinds.ts";
import {
  canRetryByte,
  type Task,
} from "../../../packages/core/src/activity.ts";
import type { Employee } from "./staff";
import "./activity.css";

const stamp = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});
function duration(t: Task) {
  if (!t.finished || !t.started) return "";
  const s = Math.max(1, Math.ceil((t.finished - t.started) / 1000));
  return s < 60 ? s + "s" : Math.floor(s / 60) + "m " + (s % 60) + "s";
}
function outcome(t: Task) {
  if (t.state !== "done")
    return {
      queued: "Queued",
      running: "Working",
      failed: "Failed",
      interrupted: "Interrupted",
      merged: "Merged",
    }[t.state];
  if (t.commit) return "Pushed";
  if (t.result === "Checklist only · no deployment") return "Checklist";
  if (t.artifact === "txt") return "Memo";
  if (t.artifact === "patch") return "Patch only";
  if (t.artifact === "mp4" && t.title.startsWith("Render and publish · "))
    return "Published";
  return "Done";
}
function Entry({
  task: t,
  local,
  retry,
}: {
  task: Task;
  local: boolean;
  retry: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [next, setNext] = useState<number>();
  const [error, setError] = useState("");
  async function retryJob() {
    if (
      pending ||
      !window.confirm(
        "Retry Byte #" +
          t.id +
          " with the original brief? If checks pass, Byte will push to main and deploy.",
      )
    )
      return;
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryByte: t.id }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.status === 409)
        return setError("Retry unavailable. Check the latest run.");
      if (!res.ok) throw Error();
      setNext(
        z.object({ id: z.number().int().positive() }).parse(await res.json())
          .id,
      );
    } catch {
      setError("Retry unconfirmed. Check the queue before trying again.");
    } finally {
      setPending(false);
    }
  }
  const date = new Date(t.finished ?? t.started ?? t.created);
  const status = outcome(t);
  const detail = t.result?.replace(
    " failed · review before retry",
    " failed. No further diagnostic was recorded.",
  );
  const failed = t.state === "failed" || t.state === "interrupted";
  const note = failed
    ? detail || t.stage || "No diagnostic was recorded."
    : t.stage && t.state === "running"
      ? t.stage
      : detail;
  const artifact = local && t.artifact && t.state === "done";
  return (
    <div className="entry">
      <div className="run-meta">
        <TaskIcon task={t} />
        {classify(t.agent, t.title)} <span>#{t.id}</span>
        <span
          className={
            "state " +
            t.state +
            (status === "Checklist" ||
            status === "Patch only" ||
            status === "Memo"
              ? " note"
              : "")
          }
        >
          {status}
        </span>
      </div>
      <h4>{t.title}</h4>
      {note &&
        (note.length > 220 ? (
          <details>
            <summary>{note.slice(0, 140)}…</summary>
            <p>{note}</p>
          </details>
        ) : (
          <p className={failed ? "issue" : ""}>{note}</p>
        ))}
      {t.agent === "Byte" &&
        t.state === "done" &&
        !t.commit &&
        !note?.match(/no deployment|no verified commit/i) && (
          <p>No verified commit recorded.</p>
        )}
      {t.commit && t.state === "done" && (
        <a
          href={"https://github.com/zombieboy98/slop-skits/commit/" + t.commit}
          target="_blank"
          rel="noopener noreferrer"
        >
          <GitCommitHorizontal size={16} />
          View commit {t.commit.slice(0, 8)} <ArrowUpRight size={14} />
        </a>
      )}
      {artifact && !t.commit && (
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
      {next ? (
        <p role="status">Retried as #{next}</p>
      ) : (
        retry && (
          <>
            <button
              className="retry-byte"
              disabled={pending}
              onClick={() => void retryJob()}
            >
              {pending ? "Queuing…" : "Retry #" + t.id}
            </button>
            {error && (
              <p role="alert" className="issue">
                {error}
              </p>
            )}
          </>
        )
      )}
      <div className="run-time">
        <time dateTime={date.toISOString()}>{stamp.format(date)}</time>
        {duration(t) && (
          <span>
            <Clock3 size={12} />
            {duration(t)}
          </span>
        )}
        <span>{t.priority} priority</span>
      </div>
    </div>
  );
}
export function Terminal({
  person,
  founder,
  tasks,
  connected,
  local,
}: {
  person: Employee;
  founder: boolean;
  tasks: Task[];
  connected: boolean;
  local: boolean;
}) {
  const [filter, setFilter] = useState("All");
  const mine = tasks.filter((t) => t.agent === person.name);
  const active = mine.filter((t) => t.state === "running");
  const pending = mine.filter((t) => t.state === "queued");
  const history = mine.filter((t) => t.finished !== null);
  const filters: Record<string, Task[]> = {
    All: history,
    Failed: history.filter(
      (t) => t.state === "failed" || t.state === "interrupted",
    ),
  };
  if (person.name === "Byte")
    filters.Commits = history.filter((t) => t.commit && t.state === "done");
  function entries(rows: Task[]) {
    return rows.map((t) => (
      <Entry
        key={t.id}
        task={t}
        local={local}
        retry={
          founder &&
          canRetryByte(t) &&
          !mine.some((other) => other.id > t.id && other.title === t.title)
        }
      />
    ));
  }
  return (
    <div className="terminal">
      <div className="prompt">
        <span style={{ color: person.color }}>
          {person.name} ·{" "}
          {connected ? (active.length ? "Working" : "Idle") : "Offline"}
        </span>
        <span>{pending.length} queued</span>
      </div>
      {!connected && <p>Disconnected · Last known activity</p>}
      {entries(active)}
      {pending.length > 0 && (
        <details open>
          <summary>Up next · {pending.length}</summary>
          {entries(pending)}
        </details>
      )}
      <div className="activity-title">
        <h3>History</h3>
        <span>Manila time</span>
      </div>
      <div className="run-filters">
        {Object.entries(filters).map(([key, list]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {key} {list.length}
          </button>
        ))}
      </div>
      {entries(filters[filter] ?? history)}
      {!filters[filter]?.length && (
        <p>
          {filter === "Commits"
            ? "No verified GitHub commits yet."
            : filter === "Failed"
              ? "No failed or interrupted tasks."
              : "No finished tasks yet."}
        </p>
      )}
    </div>
  );
}
