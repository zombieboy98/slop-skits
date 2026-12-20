import { useEffect, useRef, useState } from "react";
import { ChevronRight, RefreshCw, X } from "lucide-react";
import { z } from "zod";
import "./readiness.css";
const report = z.object({
  checkedAt: z.number(),
  checks: z
    .array(
      z.object({
        name: z.string(),
        detail: z.string(),
        status: z.enum(["pass", "warn", "fail"]),
      }),
    )
    .min(1),
});
export function Readiness({ connected }: { connected: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<z.infer<typeof report>>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!connected) return;
    const controller = new AbortController();
    async function load(force: boolean) {
      setBusy(true);
      try {
        const res = await fetch("/api/readiness", {
          method: "POST",
          signal: controller.signal,
          headers: { "X-Studio-Check": "1", "X-Recheck": force ? "1" : "0" },
        });
        if (!res.ok) throw Error();
        const parsed = report.parse(await res.json());
        if (!controller.signal.aborted) setData(parsed);
      } catch {
        if (!controller.signal.aborted) setData(undefined);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void load(retry > 0);
    const timer = setInterval(() => {
      if (!document.hidden) void load(false);
    }, 60000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [connected, retry]);
  const state = !connected
    ? "offline"
    : busy
      ? "checking"
      : !data
        ? "offline"
        : data.checks.some((c) => c.status === "fail")
          ? "fail"
          : data.checks.some((c) => c.status === "warn")
            ? "warn"
            : "pass";
  const label = {
    checking: "Checking studio",
    offline: "Status unavailable",
    fail: "Needs attention",
    warn: "Setup pending",
    pass: "Studio ready",
  }[state];
  return (
    <>
      <button
        className="studio-light"
        aria-label={"Studio readiness · " + label}
        onClick={() => dialog.current?.showModal()}
      >
        <span className={"lamp " + state} />
        {label}
        <ChevronRight size={14} />
      </button>
      <dialog ref={dialog} className="readiness" aria-label="Studio readiness">
        <div>
          <h2>Studio readiness</h2>
          <button
            aria-label="Dismiss readiness"
            onClick={() => dialog.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        <p role="status">
          {label}
          {data
            ? " · Last check " + new Date(data.checkedAt).toLocaleTimeString()
            : ""}
        </p>
        {data?.checks.map((c) => (
          <div className="check-row" key={c.name}>
            <span
              className={"lamp " + c.status}
              role="img"
              aria-label={
                { pass: "Verified", warn: "Pending", fail: "Failed" }[c.status]
              }
            />
            <div>
              {c.name}
              <p>{c.detail}</p>
            </div>
          </div>
        ))}
        <button
          disabled={busy || !connected}
          onClick={() => setRetry((n) => n + 1)}
        >
          <RefreshCw size={15} />
          Check again
        </button>
      </dialog>
    </>
  );
}
