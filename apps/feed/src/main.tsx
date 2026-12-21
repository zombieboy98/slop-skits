/// <reference types="vite/client" />
import { pollVisible } from "../../../packages/core/src/poll.ts";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ListVideo,
  BookOpen,
  Building2,
  ArrowUp,
  ArrowDown,
  Flame,
  TrendingUp,
  Sparkles,
  Play,
  MessageCircle,
  Send,
  X,
  AudioLines,
  Volume2,
  VolumeX,
} from "lucide-react";
import "@fontsource-variable/space-grotesk";
import {
  reactions,
  comicId,
  publicClip,
  rank,
  type Tab,
  type Clip,
} from "../../../packages/core/src/catalog.ts";
import { guest, send } from "./clips";
import { observe } from "./watch";
import { Comic } from "./Comic";
import { insertPilot, trackDwell, type FeedItem } from "./pilot";
import "./style.css";
const filters = [
  { name: "Hot", Icon: Flame },
  { name: "Trending", Icon: TrendingUp },
  { name: "Fresh", Icon: Sparkles },
] as const;
function Skit({
  browsing,
  clip,
  index,
  tab,
  focus,
  muted,
  sound,
}: {
  browsing: boolean;
  clip: FeedItem;
  index: number;
  tab: Tab;
  focus: (i: number) => void;
  muted: boolean;
  sound: () => void;
}) {
  const comic = !("duration" in clip);
  const card = useRef<HTMLElement>(null);
  const dwell = useRef<ReturnType<typeof trackDwell> | null>(null);
  const media = useRef<HTMLVideoElement>(null);
  const control = useRef<ReturnType<typeof observe> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [paused, pause] = useState(true);
  const [ending, reveal] = useState(false);
  const [text, edit] = useState("");
  const [status, set] = useState("");
  const [saving, busy] = useState(false);
  const [vote, choose] = useState(() => guest.read(clip.id));
  const select = useEffectEvent(() => focus(index));
  useEffect(() => {
    if (!media.current) return;
    const watcher = observe(media.current, clip.id, tab, select);
    control.current = watcher;
    return () => watcher.dispose();
  }, [clip.id, tab]);
  useEffect(() => {
    if (!card.current || index > 2) return;
    const tracker = trackDwell(card.current, clip.id, tab, () => {
      if (comic) select();
    });
    dwell.current = tracker;
    return () => {
      tracker.dispose();
      dwell.current = null;
    };
  }, [clip.id, tab, index, comic]);
  useEffect(() => {
    control.current?.feedback(browsing);
    dwell.current?.feedback(browsing);
  }, [browsing, index]);
  async function share() {
    const url = new URL(location.href);
    url.hash = clip.id;
    try {
      const native = typeof navigator.share === "function";
      if (native) {
        await navigator.share({ title: clip.title, url: url.href });
      } else {
        await navigator.clipboard.writeText(url.href);
        set("Link copied");
      }
      void send({
        type: native ? "share" : "copy",
        id: clip.id,
        tab,
        exposure: crypto.randomUUID(),
      }).catch(() => {});
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        set("Share unavailable");
    }
  }
  async function rate(value: (typeof reactions)[number]["id"]) {
    const next = value === vote ? null : value;
    busy(true);
    set("");
    try {
      await send({
        type: "vote",
        id: clip.id,
        value: next,
        ...(index <= 2 && { tab }),
      });
      choose(next);
      guest.vote(clip.id, next ?? "");
    } catch {
      set("Vote failed. Try again.");
    } finally {
      busy(false);
    }
  }
  async function comment() {
    busy(true);
    try {
      await send({ type: "comment", id: clip.id, message: text });
      edit("");
      set("Feedback sent");
      dialog.current?.close();
    } catch {
      set("Could not send. Please retry.");
    } finally {
      busy(false);
    }
  }
  return (
    <article
      ref={card}
      id={clip.id}
      className={comic ? "comic" : clip.id.startsWith("reel-") ? "baked" : ""}
      aria-label={clip.title}
    >
      {comic ? (
        <Comic />
      ) : (
        <button
          className="screen"
          aria-label={paused ? "Play" : "Pause"}
          onClick={() => control.current?.toggle()}
        >
          <video
            muted={muted}
            playsInline
            preload="none"
            src={"/api/media/" + clip.id + ".mp4"}
            ref={media}
            onError={() => set("Video unavailable")}
            onPlay={() => pause(false)}
            onPause={() => pause(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              reveal(v.currentTime >= clip.duration / 2);
              v.parentElement?.style.setProperty(
                "--time",
                String(v.currentTime / clip.duration),
              );
            }}
          />
          <strong>{ending ? clip.payoff : clip.setup}</strong>
          {paused && <Play className="play" size={58} fill="white" />}
        </button>
      )}
      {clip.id.startsWith("reel-") && (
        <button
          className="sound"
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={sound}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
      )}
      <div className="info">
        <small>
          {comic ? (
            "KOMIKS"
          ) : (
            <>
              AI SKIT <i /> {clip.duration}s
            </>
          )}
        </small>
        <h2>{clip.title}</h2>
        <span>{comic ? clip.niche : clip.category + " · " + clip.niche}</span>
        <div className="votes">
          {reactions.map(({ id, emoji, label }) => (
            <button
              className="reaction"
              key={id}
              aria-pressed={vote === id}
              aria-label={label}
              disabled={saving}
              onClick={() => void rate(id)}
            >
              <span aria-hidden="true">{emoji}</span>
              {label}
            </button>
          ))}
          {index <= 2 && (
            <button
              className="reaction more"
              aria-label="Share"
              onClick={() => void share()}
            >
              <Send />
              Share
            </button>
          )}
          {!comic && (
            <button
              className="reaction more"
              aria-label="Feedback"
              onClick={() => {
                set("");
                control.current?.feedback(true);
                dwell.current?.feedback(true);
                dialog.current?.showModal();
              }}
            >
              <MessageCircle />
              Feedback
            </button>
          )}
        </div>
        {status && <output>{status}</output>}
      </div>
      <dialog
        ref={dialog}
        aria-label="Private feedback"
        onClose={() => {
          control.current?.feedback(false);
          dwell.current?.feedback(false);
        }}
      >
        <button
          className="close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <small>FEEDBACK</small>
        <h2>{clip.title}</h2>
        <p>What worked? What fell flat? Only the studio sees your message.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void comment();
          }}
        >
          <textarea
            aria-label="Message"
            required
            maxLength={600}
            value={text}
            onChange={(e) => edit(e.target.value)}
            placeholder="Tell us what you thought…"
          />
          <button className="submit" disabled={!text.trim() || saving}>
            <Send size={18} /> Send feedback
          </button>
          {status && <p role="status">{status}</p>}
        </form>
      </dialog>
    </article>
  );
}
function Playlist({
  clips,
  current,
  jump,
}: {
  clips: FeedItem[];
  current: number;
  jump: (i: number) => void;
}) {
  return (
    <div className="playlist">
      {clips.map((clip, i) => (
        <button
          key={clip.id}
          aria-current={current === i}
          onClick={() => jump(i)}
        >
          <div className="placeholder">
            {clip.id === comicId ? <BookOpen /> : <Play />}
          </div>
          <div>
            <small>
              {current === i ? (
                <>
                  <AudioLines size={13} /> SELECTED
                </>
              ) : (
                "#" + (i + 1)
              )}
            </small>
            <h3>{clip.title}</h3>
            <span>{clip.niche}</span>
          </div>
        </button>
      ))}
    </div>
  );
}
function Feed() {
  const menu = useRef<HTMLDialogElement>(null);
  const [browsing, browse] = useState(false);
  const [tab, change] = useState<Tab>("Hot");
  const [clips, load] = useState<FeedItem[]>();
  const [error, fail] = useState(false);
  const [current, focus] = useState(0);
  const [muted, mute] = useState(true);
  const [version, bump] = useState(0);
  const list = useRef<HTMLElement>(null);
  const initialLink = useRef(location.hash.slice(1));
  const reposition = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (reposition.current !== null && list.current) {
      list.current.scrollTo({
        top: reposition.current * list.current.clientHeight,
        behavior: "instant",
      });
    }
    reposition.current = null;
  }, [clips]);
  const receive = useEffectEvent((data: unknown) => {
    const ranked = rank(publicClip.array().parse(data), tab);
    // Keep the watched portion stable and update the upcoming queue in rank order.
    const remaining = new Map(ranked.map((c) => [c.id, c]));
    const prefix: Clip[] = [];
    for (const old of clips?.slice(0, current + 1) ?? []) {
      if (old.id === comicId) continue;
      const fresh = remaining.get(old.id);
      if (fresh) {
        prefix.push(fresh);
        remaining.delete(old.id);
      }
    }
    const next = insertPilot([...prefix, ...remaining.values()]);
    const selected = clips?.[current];
    const index = selected ? next.findIndex((c) => c.id === selected.id) : 0;
    const linked = next.findIndex((item) => item.id === initialLink.current);
    initialLink.current = "";
    const target =
      linked >= 0
        ? linked
        : index < 0
          ? Math.max(0, Math.min(prefix.length, next.length - 1))
          : index;
    if (target !== current) {
      reposition.current = target;
      focus(target);
    }
    fail(false);
    load(next);
  });
  const unavailable = useEffectEvent(() => {
    if (!clips) fail(true);
  });
  useEffect(
    () => pollVisible("/api/feed", 30000, receive, unavailable),
    [tab, version],
  );
  function switchTo(next: Tab) {
    focus(0);
    load(undefined);
    fail(false);
    change(next);
    bump((n) => n + 1);
  }
  function jump(i: number) {
    menu.current?.close();
    const el = list.current;
    if (el)
      el.scrollTo({
        top: i * el.clientHeight,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <>
      <header>
        <div className="brand">
          <img src="/192.png" width="34" height="34" alt="" />
          SlopSkits
        </div>
        <nav aria-label="Rank videos">
          {filters.map(({ name, Icon }) => (
            <button
              aria-pressed={tab === name}
              key={name}
              onClick={() => switchTo(name)}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </nav>
        <button
          className="browse"
          aria-label="Browse skits"
          disabled={!clips?.length}
          onClick={() => {
            browse(true);
            menu.current?.showModal();
          }}
        >
          <ListVideo size={23} />
        </button>
        <a
          className="studio-link"
          href={import.meta.env.MODE === "hosted" ? "/studio/" : "/studio"}
          aria-label="Visit Studio"
        >
          <Building2 size={18} />
          Studio
        </a>
      </header>
      {error ? (
        <button className="retry" onClick={() => switchTo(tab)}>
          Feed unavailable · Retry
        </button>
      ) : !clips?.length ? (
        <p>{clips ? "No skits on the feed yet." : "Loading skits…"}</p>
      ) : (
        <>
          <main key={tab} ref={list} tabIndex={0} aria-label="AI comedy feed">
            {clips.map((clip, i) => (
              <Skit
                browsing={browsing}
                key={clip.id}
                clip={clip}
                index={i}
                tab={tab}
                focus={focus}
                muted={muted}
                sound={() => mute(!muted)}
              />
            ))}
          </main>
          <aside>
            <div className="count">
              {tab} skits{" "}
              <span>
                {current + 1} / {clips.length}
              </span>
            </div>
            <Playlist clips={clips} current={current} jump={jump} />
            <div className="arrows">
              <button
                aria-label="Previous skit"
                disabled={!current}
                onClick={() => jump(current - 1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label="Next skit"
                disabled={current === clips.length - 1}
                onClick={() => jump(current + 1)}
              >
                <ArrowDown />
              </button>
            </div>
          </aside>
          <dialog
            ref={menu}
            className="menu"
            aria-label="Skits"
            onClose={() => browse(false)}
          >
            <button
              className="close"
              aria-label="Close list"
              onClick={() => menu.current?.close()}
            >
              <X />
            </button>
            <h2>{tab} skits</h2>
            {browsing && (
              <Playlist clips={clips} current={current} jump={jump} />
            )}
          </dialog>
        </>
      )}
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<Feed />);
