import { useState } from "react";
import { LockKeyhole, X } from "lucide-react";
import type { Impact } from "../../../packages/core/src/studio.ts";

export function Login({
  history,
  close,
  enter,
}: {
  close: () => void;
  history: boolean;
  enter: () => void;
}) {
  const [status, set] = useState("");
  async function login(form: HTMLFormElement) {
    const body = new FormData(form).get("password");
    if (typeof body !== "string") return;
    form.reset();
    set("Checking…");
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "X-Studio-Login": "1" },
        body,
      });
      if (res.ok) {
        enter();
        return;
      }
      set(
        res.status === 429
          ? "Too many attempts. Try again in a minute."
          : res.status === 503
            ? "Founder access is not configured."
            : "Incorrect password.",
      );
    } catch {
      set("Unable to connect to HQ.");
    }
  }
  return (
    <aside className="login" aria-label="Founder sign in">
      <button aria-label="Cancel sign in" onClick={close}>
        <X size={16} />
      </button>
      <LockKeyhole color="#ffcb68" />
      <h2>{history ? "Full task history" : "Message Pip"}</h2>
      <p>
        {history
          ? "Sign in as founder to see task titles, results and failure details."
          : "Founder access is required to direct the team. Everyone can follow the work and rate skits on the feed."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void login(e.currentTarget);
        }}
      >
        <label>
          Founder password
          <input
            autoFocus
            type="password"
            name="password"
            autoComplete="current-password"
            maxLength={1024}
            required
          />
        </label>
        <button className="cta" disabled={status === "Checking…"}>
          {history ? "Unlock history" : "Unlock Pip"}
        </button>
        <p role="status">{status}</p>
      </form>
    </aside>
  );
}

export function Audience({ data, close }: { data: Impact; close: () => void }) {
  const n = data.current;
  return (
    <aside className="audience" aria-label="Audience impact">
      <button aria-label="Close impact" onClick={close}>
        <X size={16} />
      </button>
      <small>STUDIO / PUBLIC LOG</small>
      <h2>Audience impact</h2>
      <p>
        Every batch starts with Pip checking the latest skits. Your votes, watch
        time and feedback help shape the next experiment.
      </p>
      <div className="signals">
        {[
          ["Plays", n.views],
          ["Finished", n.completed],
          ["Early skips", n.early],
          ["😂 Laughs", n.laughs],
          ["😐 Flat", n.flat],
          ["🤔 Unclear", n.unclear],
          ["Comments", n.comments],
        ].map(([label, value]) => (
          <div key={label}>
            <strong>{value}</strong>
            {label}
          </div>
        ))}
      </div>
      <h3>What Pip decided</h3>
      {!data.decisions.length && (
        <p>
          No production decisions yet. Pip’s first plan will appear here after
          the team reviews the audience signals.
        </p>
      )}
      {data.decisions.map((d) => (
        <article key={d.created}>
          <small>{new Date(d.created).toLocaleString()}</small>
          <p>
            Pip reviewed {d.views} plays, {d.laughs} laughs, {d.flat} flat
            reactions, {d.unclear} unclear reactions and {d.comments} messages.
          </p>
          <p>
            {d.completed} finished · {d.early} skipped early
          </p>
          <small>{d.influence}</small>
          <h3>{d.experiment}</h3>
          {d.published} published
        </article>
      ))}
      <a className="floor-link" href="/home">
        Watch and rate skits →
      </a>
    </aside>
  );
}
