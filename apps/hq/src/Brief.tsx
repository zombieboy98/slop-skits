import { classify } from "../../../packages/core/src/kinds.ts";
import { useState } from "react";
import type { Inbox } from "../../../packages/core/src/contracts.ts";
export function Brief({
  row,
  guided,
}: {
  row: Inbox[number];
  guided: boolean;
}) {
  const [text, edit] = useState("");
  const [status, set] = useState("");
  const { id, revision, thread, message } = row;
  const { turns, reply, pending, approved } = thread;
  async function act(approve: boolean, answer = text) {
    set("Saving…");
    try {
      const res = await fetch("/api/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          revision,
          guided,
          ...(approve ? { approve: true } : { answer }),
        }),
      });
      if (!res.ok) throw Error();
      edit("");
      set("");
    } catch {
      set("Request changed or unavailable. Check and retry.");
    }
  }
  return (
    <article>
      <small>
        BRIEF #{id} ·{" "}
        {approved
          ? reply.plan.length
            ? "Queued"
            : "Policy saved"
          : pending
            ? "Pip is reviewing…"
            : reply.question
              ? "Needs input"
              : thread.source === "codex"
                ? "Pip replied"
                : "Guided plan"}
      </small>
      <p>{message}</p>
      {turns.map((turn, i) => (
        <div key={i}>
          <b>Pip</b>
          <p>{turn.question}</p>
          <b>You</b>
          <p>{turn.answer}</p>
        </div>
      ))}
      {!pending && (
        <>
          <small>
            {thread.source === "codex"
              ? "PIP · CODEX"
              : "PIP · GUIDED QUESTIONS"}
          </small>
          {!reply.question && (
            <h3>{approved ? "Pip’s plan" : "Pip’s decision"}</h3>
          )}
          <p>{reply.question || reply.brief}</p>
          {!approved && reply.question && (
            <div className="answers">
              {reply.choices.map((answer, i) => (
                <button
                  key={i}
                  disabled={status === "Saving…"}
                  onClick={() => void act(false, answer)}
                >
                  {answer}
                </button>
              ))}
            </div>
          )}
          {reply.hire && (
            <p>
              New specialist · {reply.hire.name} · {reply.hire.role}
            </p>
          )}
          {reply.ruleChanges.map((r) => (
            <p key={r.agent}>
              {r.agent} ·{" "}
              {r.restore ? "Restored v" + r.restore : "Updated rules"} ·{" "}
              {r.reason}
            </p>
          ))}
          {reply.plan.map((t, i) => (
            <p key={i}>
              {i + 1}. <b>{t.priority}</b> {t.owner} ·{" "}
              {classify(t.owner, t.title)} · {t.title}
            </p>
          ))}
          {!approved && (
            <>
              <textarea
                aria-label={"Reply to Pip #" + id}
                placeholder={
                  reply.question
                    ? "Or write your own answer…"
                    : "Request changes…"
                }
                maxLength={2000}
                value={text}
                onChange={(e) => edit(e.target.value)}
              />
              <button
                disabled={!text.trim() || status === "Saving…"}
                onClick={() => void act(false)}
              >
                Reply to Pip
              </button>
              {!reply.question && thread.source === "local" && (
                <button
                  className="cta"
                  disabled={!!text.trim() || status === "Saving…"}
                  onClick={() => void act(true)}
                >
                  Approve & queue
                </button>
              )}
              <p role="status">{status}</p>
            </>
          )}
        </>
      )}
    </article>
  );
}
