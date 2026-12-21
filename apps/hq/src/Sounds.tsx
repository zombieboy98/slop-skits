import { useState } from "react";
import {
  recording,
  type Recording,
} from "../../../packages/core/src/sounds.ts";
export function Sounds() {
  const [rows, show] = useState<Recording[]>([]);
  const [query, search] = useState("");
  const [status, set] = useState("");
  async function load() {
    const res = await fetch("/api/sounds");
    if (!res.ok) throw Error();
    show(recording.array().parse(await res.json()));
  }
  async function add(form: HTMLFormElement) {
    set("Saving…");
    try {
      const res = await fetch("/api/sounds", {
        method: "POST",
        headers: { "X-Studio-Control": "1" },
        body: new FormData(form),
      });
      if (!res.ok) throw Error();
      form.reset();
      await load();
      set("Library updated");
    } catch {
      set("Check the link, fields and file. Use an audible clip under 25 MB.");
    }
  }
  return (
    <details
      className="direction-toggle sounds"
      onToggle={(e) => {
        if (e.currentTarget.open)
          void load().catch(() => set("Library unavailable"));
      }}
    >
      <summary>Audio library</summary>
      <p>
        Echo saves original voiceovers here. You can also add recordings for
        short reactions. Only cleared audio IDs enabled on the worker can be
        used as accents.
      </p>
      <details>
        <summary>Add a sound</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
        >
          {(
            [
              "line",
              "source",
              "language",
              "country",
              "category",
              "niche",
            ] as const
          ).map((field) => (
            <label key={field}>
              {field === "source" ? "Source link" : field}
              <input
                name={field}
                type={field === "source" ? "url" : "text"}
                maxLength={
                  {
                    line: 240,
                    source: 1500,
                    country: 2,
                    language: 80,
                    category: 80,
                    niche: 80,
                  }[field]
                }
                defaultValue={field === "country" ? "PH" : ""}
                required
              />
            </label>
          ))}
          <label>
            Recording · first 30s
            <input type="file" name="file" accept="audio/*,video/mp4" />
          </label>
          <button disabled={status === "Saving…"}>Save sound</button>
        </form>
      </details>
      <p role="status">{status}</p>
      <input
        aria-label="Search audio"
        placeholder="Search lines, language, tags or links"
        type="search"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {rows.length === 0 && <p>No recordings yet.</p>}
      {rows
        .filter((r) =>
          Object.values(r)
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .map((r) => (
          <div key={r.id}>
            <p>{r.line}</p>
            <small>
              {r.language} · {r.country} · {r.category} / {r.niche} · {r.uses}{" "}
              uses
            </small>
            <p>
              {r.source.startsWith("https://slop-skits.vercel.app/#echo-") ? (
                "Local voiceover"
              ) : (
                <a href={r.source} target="_blank" rel="noreferrer">
                  Source ↗
                </a>
              )}{" "}
              · #{r.id} · {r.seconds ? r.seconds.toFixed(1) + "s" : "Link only"}
            </p>
          </div>
        ))}
    </details>
  );
}
