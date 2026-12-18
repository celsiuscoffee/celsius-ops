"use client";

// "Confirm it is you" for personal details and payslips (lib/private-unlock.ts).
// On a long ("This is my phone") sign-in the page stays locked until the
// person types their PIN, then opens for 10 minutes on this phone. On a
// 12-hour sign-in nothing is asked and the page shows straight away.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { sessionExpiryHandled } from "@/lib/session-expiry";
import {
  PRIVATE_UNLOCK_MINUTES, PRIVATE_UNLOCK_ROUTE, msUntilLocked, type UnlockResult, type UnlockStatus,
} from "@/lib/private-unlock";

const PIN_LENGTH = 6;

export function PrivateGate({ title, backHref, what, children }: {
  title: string; backHref: string; what: string; children: ReactNode;
}) {
  const [status, setStatus] = useState<UnlockStatus | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    fetch(PRIVATE_UNLOCK_ROUTE, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: UnlockStatus | null) => setStatus(s ?? { needed: true, unlocked: false, until: null, confirmWith: "pin" }))
      .catch(() => setStatus({ needed: true, unlocked: false, until: null, confirmWith: "pin" }));
  }, []);
  useEffect(load, [load]);

  // lock again when the 10 minutes end (the server already has)
  useEffect(() => {
    if (!status?.needed || !status.until) return;
    const t = setTimeout(load, msUntilLocked(status.until) + 250);
    return () => clearTimeout(t);
  }, [status, load]);

  const open = !!status && (!status.needed || status.unlocked);
  useEffect(() => {
    if (status && !open) setTimeout(() => input.current?.focus(), 50);
  }, [status, open, error]);

  if (open) return <>{children}</>;

  const withPassword = status?.confirmWith === "password";
  const noPin = status !== null && status.confirmWith === null;
  const ready = withPassword ? value.length > 0 : value.length === PIN_LENGTH;

  const submit = async (typed: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(PRIVATE_UNLOCK_ROUTE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withPassword ? { password: typed } : { pin: typed }),
      });
      const d = (await res.json().catch(() => ({}))) as UnlockResult;
      if (res.ok && "unlocked" in d) {
        setValue("");
        setStatus((s) => ({ ...(s ?? { needed: true, confirmWith: "pin" }), unlocked: true, until: d.until }) as UnlockStatus);
        return;
      }
      if (sessionExpiryHandled()) return; // a 401: already on its way to the login screen
      if ("signedOut" in d && d.signedOut) { window.location.replace("/login"); return; }
      setError(("error" in d && d.error) || "That did not work. Try again.");
      setValue("");
    } catch {
      setError("No connection. Check your signal, then try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 pb-6">
      <PageHeader title={title} backHref={backHref} />
      {!status ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-text-3" /></div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-text">
              <Lock className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-text">Confirm it is you</p>
              <p className="mt-0.5 text-[13px] text-text-2">
                {what} Type your {withPassword ? "password" : "PIN"} to see them. They stay open on this phone for{" "}
                {PRIVATE_UNLOCK_MINUTES} minutes.
              </p>
            </div>
          </div>
          {noPin ? (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-text">You have no PIN yet. Ask your manager to set one.</p>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); if (ready) void submit(value); }} className="space-y-3">
              <label htmlFor="unlock-value" className="block text-xs font-medium text-text-2">
                {withPassword ? "Your password" : "Your 6-digit PIN"}
              </label>
              <input
                ref={input}
                id="unlock-value"
                type="password"
                inputMode={withPassword ? undefined : "numeric"}
                autoComplete="current-password"
                maxLength={withPassword ? 200 : PIN_LENGTH}
                value={value}
                onChange={(e) => {
                  if (withPassword) { setValue(e.target.value); return; }
                  const v = e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH);
                  setValue(v);
                  // the sixth digit sends it, as on the sign-in screen
                  if (v.length === PIN_LENGTH) void submit(v);
                }}
                className={`h-12 w-full rounded-xl border border-line-2 bg-surface px-3 text-text outline-none focus:border-ink ${withPassword ? "" : "text-center font-mono text-xl tracking-[0.4em]"}`}
              />
              {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
              <Button type="submit" disabled={!ready || busy} className="h-12 w-full bg-ink hover:bg-ink-hover disabled:opacity-50">
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Show my details
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
