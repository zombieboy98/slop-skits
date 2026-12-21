/// <reference types="vite/client" />
import { pollVisible } from "../../../packages/core/src/poll.ts";
import {
  policies,
  roster,
  type Policies,
} from "../../../packages/core/src/policies.ts";
import { Sounds } from "./Sounds";
import { Login, Audience } from "./Access";
import { impact, type Impact } from "../../../packages/core/src/studio.ts";
import { Direction } from "./Direction";
import {
  productionStatus,
  versions,
  type ProductionStatus,
  type Versions,
} from "../../../packages/core/src/production.ts";
import { Readiness } from "./Readiness";
import { Screening } from "./Screening";
import { Clapperboard } from "lucide-react";
import { Queue, TaskIcon } from "./Queue";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bot,
  Inbox as Tray,
  Minus,
  Plus,
  Scan,
  Send,
  X,
  MousePointer2,
  MessagesSquare,
} from "lucide-react";
import "@fontsource-variable/space-grotesk";
import { inbox, type Inbox } from "../../../packages/core/src/contracts.ts";
import { staff, type Employee } from "./staff";
import type { mount } from "./view";
import "./style.css";
import { Terminal } from "./Terminal";
import { Brief } from "./Brief";
import { tasks, type Task } from "../../../packages/core/src/activity.ts";
import { z } from "zod";
const hosted = import.meta.env.MODE === "hosted";
const snapshot = z.object({
  policies,
  audioReady: z.boolean(),
  production: productionStatus,
  directions: versions,
  inbox,
  tasks,
  budget: z.string(),
});
const spectator = z.object({
  team: roster,
  tasks,
  impact,
  time: z.string().default("--:--"),
});
function App() {
  const [rules, setRules] = useState<Policies>([]);
  const [team, setTeam] = useState<Employee[]>([]);
  const [audioReady, setAudioReady] = useState(false);
  const [founder, unlock] = useState(false);
  const [login, promptLogin] = useState(false);
  const [audience, report] = useState<Impact>();
  const [panel, showImpact] = useState(false);
  const [time, setTime] = useState("--:--");
  const [synced, inboxReady] = useState(false);
  const submissionKey = useRef<{ message: string; token: string } | null>(null);
  function resetPrivate(preserveDraft = false) {
    inboxReady(false);
    setRules([]);
    unlock(false);
    talk(false);
    show(false);
    select(undefined);
    setJobs([]);
    setHistory([]);
    setCampaign(null);
    update([]);
    if (!preserveDraft) {
      edit("");
      submissionKey.current = null;
    }
    setBudget("");
    set("");
    guide(false);
  }
  function enter() {
    unlock(true);
    promptLogin(false);
    if (person) return;
    select(pm);
    talk(true);
  }
  async function lock() {
    resetPrivate();
    await fetch("/api/session", {
      method: "DELETE",
      headers: { "X-Studio-Login": "1" },
    });
  }
  const [campaign, setCampaign] = useState<ProductionStatus>(null);
  const [history, setHistory] = useState<Versions>([]);
  const [screen, show] = useState(false);
  const [budget, setBudget] = useState("");
  const [jobs, setJobs] = useState<Task[]>([]);
  const [chat, talk] = useState(false);
  const [ready, loaded] = useState(false);
  function inspect(p: Employee) {
    showImpact(false);
    promptLogin(false);
    show(false);
    select(p);
    talk(false);
  }
  function message() {
    showImpact(false);
    select(undefined);
    if (!founder) {
      promptLogin(true);
      return;
    }
    show(false);
    select(pm);
    talk(true);
  }
  const el = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mount> | null>(null);
  const [person, select] = useState<Employee>();
  const [rows, update] = useState<Inbox>([]);
  const [offline, stale] = useState(false);
  const [connected, connect] = useState(false);
  const [error, fail] = useState(false);
  const [draft, edit] = useState("");
  const [status, set] = useState("");
  const [guided, guide] = useState(false);
  const members = useMemo(() => [...staff, ...team], [team]);
  const pm = staff[0];
  useEffect(() => {
    if (ready) scene.current?.setTime(time);
  }, [time, ready]);
  useEffect(() => {
    if (ready)
      scene.current?.working(
        new Set(
          connected
            ? jobs.filter((t) => t.state === "running").map((t) => t.agent)
            : [],
        ),
      );
  }, [jobs, connected, ready]);
  useEffect(() => {
    let alive = true;
    void import("./view")
      .then(({ mount }) => {
        if (alive && el.current) {
          scene.current = mount(el.current, inspect, members);
          loaded(true);
        }
      })
      .catch(() => fail(true));
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        select(undefined);
        show(false);
        promptLogin(false);
        showImpact(false);
      }
    }
    window.addEventListener("keydown", escape);
    return () => {
      alive = false;
      scene.current?.dispose();
      scene.current = null;
      loaded(false);
      window.removeEventListener("keydown", escape);
    };
  }, [members]);
  useEffect(() => {
    function receive(data: unknown, online: boolean) {
      const d = spectator.parse(data);
      setTime(d.time);
      report(d.impact);
      setTeam((old) =>
        old.length === d.team.length &&
        old.every(
          (member, i) =>
            member.name === d.team[i]?.name && member.role === d.team[i]?.role,
        )
          ? old
          : d.team.map((r, i) => ({
              ...r,
              x: 10 + i * 5,
              color: ["#96caff", "#bba2ff", "#9be594"][i % 3] ?? "#96caff",
              detail:
                r.role + " · Reports findings and recommendations to Pip.",
            })),
      );
      if (hosted) connect(online);
      if (!founder) {
        setJobs(d.tasks);
        setBudget("Public activity · private briefs hidden");
        connect(online);
      }
    }
    if (hosted)
      return pollVisible(
        "/api/studio",
        8000,
        (body, response) => {
          const online = response.headers.get("X-Studio-Online") === "true";
          stale(!online);
          receive(body, online);
        },
        () => {
          stale(false);
          connect(false);
        },
      );
    const events = new EventSource("/api/studio");
    events.onmessage = (e) => receive(JSON.parse(String(e.data)), true);
    events.onerror = () => {
      if (!founder) connect(false);
    };
    return () => events.close();
  }, [founder]);
  useEffect(() => {
    if (!founder) return;
    if (hosted) {
      const privateData = snapshot.pick({
        tasks: true,
        inbox: true,
        directions: true,
        production: true,
        audioReady: true,
      });
      return pollVisible(
        "/api/inbox",
        4000,
        (body) => {
          const data = privateData.parse(body);
          setJobs(data.tasks);
          setBudget("Founder activity");
          setAudioReady(data.audioReady);
          setCampaign(data.production);
          setHistory(data.directions);
          update(data.inbox);
          inboxReady(true);
        },
        (status) => {
          inboxReady(false);
          if (status === 401 || status === 403) {
            resetPrivate(true);
            promptLogin(true);
          }
        },
      );
    }
    const events = new EventSource("/api/inbox");
    events.onmessage = (e) => {
      const data = snapshot.parse(JSON.parse(String(e.data)));
      setRules(data.policies);
      setAudioReady(data.audioReady);
      setCampaign(data.production);
      setHistory(data.directions);
      update(data.inbox);
      setJobs(data.tasks);
      setBudget(data.budget);
      connect(true);
    };
    events.addEventListener("expired", () => resetPrivate());
    events.onerror = () => {
      connect(false);
      resetPrivate();
    };
    return () => events.close();
  }, [founder]);
  const saving = status === "Saving…" || status === "Retrying save…";
  async function submit() {
    set("Saving…");
    try {
      if (submissionKey.current?.message !== draft)
        submissionKey.current = { message: draft, token: crypto.randomUUID() };
      const body = JSON.stringify({
        message: draft,
        guided,
        ...(hosted ? { token: submissionKey.current.token } : {}),
      });
      const send = () =>
        fetch("/api/inbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(16000),
        });
      let res = await send().catch(() => null);
      if (hosted && (!res || res.status >= 500)) {
        set("Retrying save…");
        res = await send();
      }
      if (!res) throw Error();
      if (hosted && (res.status === 401 || res.status === 403)) {
        resetPrivate(true);
        promptLogin(true);
        return;
      }
      if (!res.ok) throw Error();
      submissionKey.current = null;
      edit("");
      set(hosted && !guided ? "Queued for Pip" : "Discussion started");
    } catch {
      set("Save unconfirmed. Your draft is here. Retry when connected.");
    }
  }
  return (
    <main>
      <header>
        <strong>
          <Bot size={26} /> SlopSkits <b>HQ</b>
        </strong>
        <a className="floor-link" href={hosted ? "/" : "/home"}>
          Home
        </a>
        <button
          className="impact-button"
          disabled={!audience}
          onClick={() => {
            select(undefined);
            show(false);
            promptLogin(false);
            showImpact(true);
          }}
        >
          <span
            aria-hidden="true"
            className={"lamp " + (connected ? "pass" : "warn")}
          />
          Audience impact
        </button>
        {founder && (
          <>
            {!hosted && (
              <button
                onClick={() => {
                  select(undefined);
                  showImpact(false);
                  show(true);
                }}
              >
                <Clapperboard size={17} /> Screening room
              </button>
            )}
            <button onClick={message}>
              <Tray size={17} /> Inbox{" "}
              <b>
                {rows.length}
                {rows.length === 100 ? "+" : ""}
              </b>
            </button>
            <button onClick={() => void lock()}>Lock</button>
          </>
        )}
      </header>
      {panel && audience && (
        <Audience data={audience} close={() => showImpact(false)} />
      )}
      {login && (
        <Login
          history={!!person}
          close={() => promptLogin(false)}
          enter={enter}
        />
      )}
      <Queue
        members={members}
        jobs={jobs}
        inspect={inspect}
        budget={
          connected
            ? budget
            : offline
              ? "Studio offline · Last known activity"
              : "Reconnecting…"
        }
      />
      <section>
        <small>
          FLOOR 01 &nbsp; / &nbsp;{" "}
          {connected
            ? "LIVE ACTIVITY"
            : offline
              ? "STUDIO OFFLINE"
              : "RECONNECTING"}
        </small>
        <h1>Studio floor</h1>
        {founder && !hosted && <Readiness connected={connected} />}
      </section>
      <div className="world" ref={el}>
        {members.map((p) => {
          const running =
            connected &&
            jobs.find((t) => t.agent === p.name && t.state === "running");
          return (
            <button
              className={running ? "tag busy" : "tag resting"}
              key={p.name}
              aria-label={
                p.name +
                " · " +
                p.role +
                " · " +
                (!connected ? "Offline" : running ? running.title : "Idle")
              }
              onClick={() => inspect(p)}
            >
              {running ? (
                <span className="job active" title={running.title}>
                  <TaskIcon task={running} />
                  <span>{running.title}</span>
                </span>
              ) : connected ? (
                <span className="sleep" aria-hidden="true">
                  <em>z</em>
                  <em>z</em>
                  <em>Z</em>
                </span>
              ) : (
                "…"
              )}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="error">
          3D view unavailable. Enable WebGL to see the studio.
        </p>
      )}
      <footer>
        <span>
          <MousePointer2 size={16} /> Click a desk · Drag to orbit
        </span>
        <button className="cta" onClick={message}>
          <MessagesSquare size={18} /> Message PM
        </button>
        <nav>
          <button
            aria-label="Zoom out"
            onClick={() => scene.current?.zoom(0.83)}
          >
            <Minus />
          </button>
          <button aria-label="Zoom in" onClick={() => scene.current?.zoom(1.2)}>
            <Plus />
          </button>
          <button
            aria-label="Reset view"
            onClick={() => scene.current?.reset()}
          >
            <Scan />
          </button>
        </nav>
      </footer>
      {founder && screen && (
        <Screening
          close={() => show(false)}
          discuss={(msg) => {
            edit(msg);
            set("");
            message();
          }}
        />
      )}
      {person && !login && (
        <aside
          key={person.name + String(chat)}
          className={chat ? "" : "desk-panel"}
          aria-label={person.role}
        >
          <button aria-label="Close" onClick={() => select(undefined)}>
            <X />
          </button>
          <Bot color={person.color} size={42} />
          <h2>{person.name}</h2>
          <small>{person.role}</small>
          <p>{person.detail}</p>
          {founder && chat ? (
            <>
              {!hosted && <Sounds />}
              <details className="direction-toggle">
                <summary>Company direction & production</summary>
                <Direction
                  audioReady={audioReady}
                  history={history}
                  current={campaign}
                  connected={hosted ? synced : connected}
                />
              </details>
              <h3>Brainstorm with Pip</h3>
              <label>
                <input
                  type="checkbox"
                  checked={guided}
                  onChange={(e) => guide(e.target.checked)}
                />{" "}
                Guided interview · no PM calls
              </label>
              <p>
                {hosted
                  ? !synced
                    ? "Waiting for the private inbox…"
                    : connected
                      ? "Pip connected"
                      : "Studio offline. Messages wait for Pip to reconnect."
                  : connected
                    ? "Local sync connected"
                    : "Reconnecting…"}{" "}
                · Pip decides what to prioritize and queues accepted work.
                Suggestions do not launch a public batch.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <textarea
                  aria-label="Founder request"
                  placeholder="What should we explore?"
                  value={draft}
                  maxLength={2000}
                  disabled={saving}
                  onChange={(e) => {
                    edit(e.target.value);
                    set("");
                  }}
                />
                <button className="cta" disabled={!draft.trim() || saving}>
                  <Send size={16} /> Start discussion
                </button>
              </form>
              <p role="status">{status}</p>
              {rows.map((r) => (
                <Brief key={r.id} row={r} guided={guided} />
              ))}{" "}
            </>
          ) : (
            <>
              {founder && !hosted && person.name !== "Pip" && (
                <details className="direction-toggle">
                  <summary>Standing instructions & history</summary>
                  {rules
                    .filter((r) => r.agent === person.name)
                    .map((r, i) => (
                      <div key={r.version}>
                        <small>
                          {i === 0 ? "ACTIVE · " : ""}V{r.version} ·{" "}
                          {new Date(r.created).toLocaleDateString()}
                          {r.restored ? " · restored from V" + r.restored : ""}
                        </small>
                        <p>{r.instructions}</p>
                        <p>{r.reason}</p>
                        {i > 0 && (
                          <button
                            onClick={() => {
                              edit(
                                "Consider restoring " +
                                  r.agent +
                                  "’s standing instructions to version " +
                                  r.version +
                                  ". Explain whether that still makes sense.",
                              );
                              message();
                            }}
                          >
                            Suggest restoring v{r.version}
                          </button>
                        )}
                      </div>
                    ))}
                </details>
              )}
              {!founder && (
                <button
                  className="history-login"
                  onClick={() => promptLogin(true)}
                >
                  Unlock full history
                </button>
              )}
              <Terminal
                founder={founder}
                local={!hosted}
                person={person}
                tasks={jobs}
                connected={connected}
              />
              <button className="cta" onClick={message}>
                {person === pm ? "Open founder inbox" : "Request work via Pip"}
              </button>
            </>
          )}
        </aside>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
