import { useEffect, useState } from "react";
import { ArrowLeft, Clapperboard, X, ArrowUpRight } from "lucide-react";
import {
  report,
  type Report,
  type Review,
} from "../../../packages/core/src/catalog.ts";
import "./screening.css";
function stats(r: Report) {
  const pct = (n: number) =>
    r.views ? Math.round((100 * n) / r.views) + "%" : "—";
  return [
    ["Plays", r.views],
    ["Viewers", r.viewers],
    ["Avg watch", r.views ? (r.average / 1000).toFixed(1) + "s" : "—"],
    ["Finished", pct(r.completion)],
    ["Skip < 2s", pct(r.early)],
    ["Avg skip", r.skipAt === null ? "—" : (r.skipAt / 1000).toFixed(1) + "s"],
    ["Reached payoff", pct(r.reach)],
    ["😂 Laughs", r.laughs],
    ["😐 Flat", r.flat],
    ["🤔 Unclear", r.unclear],
    [
      "Laugh rate",
      r.exposed ? Math.round((100 * r.laughs) / r.exposed) + "%" : "—",
    ],
  ];
}
function Inspector({
  video: r,
  refresh,
  discuss,
}: {
  video: Report;
  refresh: () => void;
  discuss: (msg: string) => void;
}) {
  const [status, set] = useState("");
  const [end, reveal] = useState(false);
  const [form, update] = useState<Review>({
    id: r.id,
    title: r.title,
    niche: r.niche,
    category: r.category,
    tags: r.tags,
    note: r.note,
    rating: r.rating,
    visible: r.visible,
  });
  async function save(visible: boolean) {
    set("Saving…");
    try {
      const result = await fetch("/api/screening", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, visible }),
      });
      if (!result.ok) throw Error();
      update({ ...form, visible });
      set(visible ? "Saved · On local feed" : "Saved · Private");
      refresh();
    } catch {
      set("Could not save. Check the title, category and niche.");
    }
  }
  return (
    <>
      <div className="review-top">
        <div className="preview">
          <video
            playsInline
            controls
            src={"/api/media/" + r.id + ".mp4"}
            onTimeUpdate={(e) =>
              reveal(e.currentTarget.currentTime >= r.payoffAt)
            }
          />
          <strong>{end ? r.payoff : r.setup}</strong>
        </div>
        <div className="fields">
          <small>
            {r.visible ? "ON FEED" : "PRIVATE DRAFT"} · {r.duration}s
          </small>
          {(["title", "category", "niche", "tags"] as const).map((key) => (
            <label key={key}>
              {key}
              <input
                maxLength={key === "tags" ? 250 : 80}
                value={form[key]}
                onChange={(e) => update({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </div>
      <h3>Optional internal notes</h3>
      <div className="row">
        {(["hot", "not"] as const).map((value) => (
          <button
            key={value}
            aria-pressed={form.rating === value}
            onClick={() =>
              update({ ...form, rating: form.rating === value ? null : value })
            }
          >
            {value === "hot" ? "Hot" : "Not"}
          </button>
        ))}
      </div>
      <textarea
        aria-label="Private founder notes"
        maxLength={2000}
        placeholder="What should Reel change? Only visible in HQ."
        value={form.note}
        onChange={(e) => update({ ...form, note: e.target.value })}
      />
      <div className="row">
        <button
          className="cta"
          disabled={status === "Saving…"}
          onClick={() => void save(form.visible)}
        >
          Save review
        </button>
        <button
          disabled={status === "Saving…"}
          onClick={() => void save(!form.visible)}
        >
          {form.visible ? "Hide from feed" : "Approve for local feed"}
        </button>
      </div>
      <p role="status">{status}</p>
      <h3>Audience signals</h3>
      <div className="metrics">
        {stats(r).map(([key, value]) => (
          <div key={key}>
            {key}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p>
        Payoff at {r.payoffAt}s · {r.recent} viewers watched 2s or more in 24h.
        Founder votes excluded.
      </p>
      <button
        onClick={() =>
          discuss(
            [
              r.title,
              r.category + " / " + r.niche,
              form.note,
              stats(r)
                .map((pair) => pair.join(" "))
                .join(", "),
            ]
              .join("\n")
              .slice(0, 2000),
          )
        }
      >
        Discuss with Pip <ArrowUpRight size={16} />
      </button>
      <h3>Viewer feedback</h3>
      {!r.comments.length && <p>No messages yet.</p>}
      {r.comments.map((c, i) => (
        <article key={i}>
          <small>{new Date(c.created).toLocaleString()}</small>
          <p>{c.message}</p>
        </article>
      ))}
    </>
  );
}
export function Screening({
  close,
  discuss,
}: {
  close: () => void;
  discuss: (msg: string) => void;
}) {
  const [filter, filterBy] = useState("");
  const [rows, set] = useState<Report[]>();
  const [id, select] = useState("");
  const [error, fail] = useState(false);
  const [version, bump] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = report
          .array()
          .parse(await (await fetch("/api/screening")).json());
        if (active) {
          set(data);
          fail(false);
        }
      } catch {
        if (active) fail(true);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [version]);
  const selected = rows?.find((r) => r.id === id);
  return (
    <aside className="screening" aria-label="Screening room">
      <button aria-label="Close" onClick={close}>
        <X />
      </button>
      <small>STUDIO / {selected ? "REVIEW" : "LIBRARY"}</small>
      <h2>Screening room</h2>
      {error && <p>Refresh failed. Retrying…</p>}
      {selected ? (
        <>
          <button onClick={() => select("")}>
            <ArrowLeft size={16} />
            Library
          </button>
          <Inspector
            key={id}
            video={selected}
            refresh={() => bump((n) => n + 1)}
            discuss={discuss}
          />
        </>
      ) : (
        <>
          <p>
            Pip publishes approved production videos automatically. Compare
            audience response here.
          </p>
          <input
            className="filter"
            aria-label="Filter videos"
            placeholder="Search title, category, niche or tag"
            value={filter}
            onChange={(e) => filterBy(e.target.value)}
          />
          {rows &&
            [false, true].map((visible) => {
              const group = rows.filter(
                (r) =>
                  r.visible === visible &&
                  [r.category, r.niche, r.tags, r.title].some((field) =>
                    field.toLowerCase().includes(filter.trim().toLowerCase()),
                  ),
              );
              const plays = group.reduce((n, r) => n + r.views, 0);
              const finishes = group.reduce((n, r) => n + r.completion, 0);
              const avg =
                group.reduce((n, r) => n + r.average * r.views, 0) / plays;
              return (
                <div key={String(visible)}>
                  <h3>
                    {visible ? "On the feed" : "Private drafts"} ·{" "}
                    {group.length}
                  </h3>
                  {plays > 0 && (
                    <p>
                      {plays} plays · {(avg / 1000).toFixed(1)}s average ·{" "}
                      {Math.round((finishes / plays) * 100)}% finished
                    </p>
                  )}
                  {!group.length && <p>Nothing here yet.</p>}
                  {group.map((r) => (
                    <button
                      className="library-item"
                      key={r.id}
                      onClick={() => select(r.id)}
                    >
                      <Clapperboard size={23} />
                      <div>
                        <small>
                          {r.category} / {r.niche}
                        </small>
                        <strong>{r.title}</strong>
                        <span>
                          {r.views} plays · {r.hot} hot · {r.negative} not ·{" "}
                          {r.comments.length} notes
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              );
            })}
        </>
      )}
    </aside>
  );
}
