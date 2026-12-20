import { useState } from "react";
import { History, Radio } from "lucide-react";
import type {
  ProductionStatus,
  Versions,
} from "../../../packages/core/src/production.ts";

export function Direction({
  audioReady,
  history,
  current,
  connected,
}: {
  audioReady: boolean;
  history: Versions;
  current: ProductionStatus;
  connected: boolean;
}) {
  const [draft, edit] = useState("");
  const [count, size] = useState("5");
  const [daily, repeat] = useState(false);
  const [status, set] = useState("");
  const latest = history[0];
  const disabled = !connected || status === "Saving…";
  const running = current && (!current.complete || current.daily);
  async function send(input: { action: string; [key: string]: unknown }) {
    set("Saving…");
    try {
      const res = await fetch("/api/production", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Control": "1",
        },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw Error();
      if (input.action === "save") edit("");
      set("Saved");
    } catch {
      set("Could not save. Check the latest direction and production status.");
    }
  }
  return (
    <div className="direction">
      <h3>Company direction</h3>
      {latest ? (
        <>
          <small>
            ACTIVE · V{latest.id} ·{" "}
            {new Date(latest.created).toLocaleDateString()}
          </small>
          <p>{latest.message}</p>
        </>
      ) : (
        <p>
          Tell Pip who the videos are for, what should make them funny and what
          to avoid.
        </p>
      )}
      <textarea
        disabled={disabled}
        aria-label="Company direction"
        maxLength={2000}
        placeholder={
          latest ? "Give Pip a new direction…" : "Your direction for Pip…"
        }
        value={draft}
        onChange={(e) => {
          edit(e.target.value);
          set("");
        }}
      />
      <button
        disabled={disabled || !draft.trim()}
        onClick={() => void send({ action: "save", message: draft })}
      >
        Save direction
      </button>
      {history.length > 1 && (
        <details>
          <summary>
            <History size={15} /> Direction history ({history.length})
          </summary>
          {history.map((v) => (
            <div key={v.id}>
              <small>
                V{v.id} · {new Date(v.created).toLocaleString()}
                {v.restored ? " · restored from V" + v.restored : ""}
              </small>
              <p>{v.message}</p>
              {v !== latest && (
                <button
                  disabled={disabled || !!draft.trim()}
                  onClick={() =>
                    void send({ action: "restore", version: v.id })
                  }
                >
                  Restore v{v.id}
                </button>
              )}
            </div>
          ))}
        </details>
      )}
      <h3>Video production</h3>
      {!audioReady && (
        <p>
          Waiting for a recording. Add a file in Audio library. A queued batch
          will wait for audio before using AI runs.
        </p>
      )}
      {current ? (
        <>
          <small>
            {current.paused ? "PAUSED" : current.daily ? "DAILY" : "ONE BATCH"}{" "}
            · {current.published}/{current.count} published · {current.rejected}{" "}
            rejected
          </small>
          <p>{current.status}</p>
          {current.daily && !current.paused && current.nextRun && (
            <p>
              Next analysis ·{" "}
              {new Date(current.nextRun).toLocaleDateString("en-PH", {
                timeZone: "Asia/Manila",
                month: "short",
                day: "numeric",
              })}{" "}
              at 9 PM PHT. Pip reviews performance before Reel writes{" "}
              {current.count} skits.
            </p>
          )}
          {running && latest?.message !== current.message && (
            <p>
              New direction saved. The current batch keeps its original brief.
              Pause and replace it to change course now.
            </p>
          )}
          {running && (
            <button
              disabled={disabled}
              onClick={() =>
                void send({ action: current.paused ? "resume" : "pause" })
              }
            >
              {current.paused ? "Resume batch" : "Pause production"}
            </button>
          )}
        </>
      ) : (
        <p>Idle. Saving direction alone won’t start production.</p>
      )}
      {latest && (!running || current?.paused) && (
        <>
          <label>
            Videos per batch{" "}
            <input
              aria-label="Videos per batch"
              type="number"
              min={1}
              max={20}
              value={count}
              onChange={(e) => size(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={daily}
              onChange={(e) => repeat(e.target.checked)}
            />{" "}
            Schedule daily · 9 PM PHT
          </label>
          <p>
            Pip reviews scripts. Reel uploads approved videos to public R2 and
            posts them to the feed. Keep HQ running.
          </p>
          <button
            className="cta"
            disabled={
              disabled ||
              !!draft.trim() ||
              !Number.isInteger(Number(count)) ||
              Number(count) < 1 ||
              Number(count) > 20
            }
            onClick={() =>
              void send({
                action: "start",
                version: latest.id,
                count: Number(count),
                daily,
              })
            }
          >
            <Radio size={16} />
            {running
              ? "Replace paused batch"
              : daily
                ? "Schedule production"
                : "Start production"}
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
