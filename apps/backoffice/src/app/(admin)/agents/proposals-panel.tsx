"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { roleByKey } from "@celsius/agents/src/roles";

// What the agents have put up for a person (agent_proposal, open or held),
// with the card's own buttons. A press goes to POST /api/agents/proposals,
// which does the card's work (keep a lesson, undo a promotion, apply a
// review) and records who pressed it.

type Action = { key: string; label: string; primary?: boolean; ask?: string };
type Card = {
  key: string; agent: string; job: string; level: string; status: string; label: string; title: string;
  summary: string; facts: string[]; factsShown?: number; decider: string; actions: Action[]; value?: string;
  attention: "info" | "warn" | "danger"; issues: string[]; since: string;
};

const ATTENTION: Record<Card["attention"], string> = {
  info: "border-line",
  warn: "border-warn-text/40",
  danger: "border-danger-text/50",
};

export function ProposalsPanel() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    fetch("/api/agents/proposals")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        return ((await r.json()) as { proposals: Card[] }).proposals;
      })
      .then((p) => { if (live) setCards(p); })
      .catch(() => { if (live) { setError("Could not load what the agents put up."); setCards([]); } });
    return () => { live = false; };
  }, []);

  const press = async (c: Card, a: Action) => {
    if (a.ask && !window.confirm(a.ask)) return;
    setBusy(`${c.key}:${a.key}`);
    const r = await fetch("/api/agents/proposals", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: c.key, action: a.key }),
    }).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as { done?: string | null; error?: string };
    setBusy(null);
    if (!r?.ok) { setSaid((s) => ({ ...s, [c.key]: body.error ?? "That didn't go through. Try again." })); return; }
    setSaid((s) => ({ ...s, [c.key]: body.done ?? `${a.label}: done` }));
    setCards((cs) => cs?.filter((x) => x.key !== c.key) ?? null);
  };

  if (cards === null) return <div className="py-12 text-center text-sm text-text-3">Loading…</div>;
  return (
    <div>
      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-card bg-danger-soft px-4 py-3 text-sm text-danger-text">
          <AlertTriangle className="h-4 w-4" /> {error}
        </div>
      )}
      {Object.values(said).length > 0 && (
        <p className="mb-3 text-sm text-ok-text">{Object.values(said).at(-1)}</p>
      )}
      {cards.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-line-2 bg-surface px-6 py-12 text-center text-sm text-text-2">
          Nothing waiting on you from the agents.
        </div>
      )}
      <ul className="space-y-2">
        {cards.map((c) => (
          <li key={c.key} className={`rounded-card border bg-surface px-4 py-3 ${ATTENTION[c.attention] ?? "border-line"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm">
                <span className="font-semibold text-text">{c.label}: {c.title}</span>
                <span className="ml-2 text-xs text-text-3">
                  {roleByKey(c.agent)?.name ?? c.agent} · {c.job} · {c.level}{c.status === "held" ? " · held by its checks" : ""}
                </span>
              </div>
              {c.value && <span className="shrink-0 text-sm font-semibold text-text">{c.value}</span>}
            </div>
            <p className="mt-1 text-sm text-text-2">{c.summary}</p>
            {c.facts.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-text-2">
                {c.facts.slice(0, c.factsShown ?? 4).map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            )}
            {c.actions.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {c.actions.map((a) => (
                  <button key={a.key} disabled={busy !== null} onClick={() => void press(c, a)}
                    className={`min-h-9 rounded-ctl px-3 text-sm disabled:opacity-50 ${a.primary ? "bg-text font-semibold text-surface" : "border border-line-2 bg-surface text-text hover:bg-sunken"}`}>
                    {busy === `${c.key}:${a.key}` ? "Working…" : a.label}
                  </button>
                ))}
                <span className="text-xs text-text-3">Decided by {c.decider}</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
