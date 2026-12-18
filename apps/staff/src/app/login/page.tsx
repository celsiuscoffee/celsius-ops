"use client";

import { useState, useRef, useEffect } from "react";
/* eslint-disable @next/next/no-img-element */
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ArrowLeft } from "lucide-react";
import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/session-expiry";
import { OWN_PHONE_DAYS, OWN_PHONE_STORAGE_KEY, SHARED_PHONE_HOURS, ownPhoneFromStorage } from "@/lib/stay-signed-in";

type LoginMode = "username" | "pin";
type OutletOption = { id: string; name: string };

const PIN_LENGTH = 6;

export default function LoginPage() {
  // Crew sign in with their PIN, so the PIN pad is the first screen; managers
  // tap "Manager sign-in" under it (one tap less for everyone else).
  const [mode, setMode] = useState<LoginMode>("pin");
  // "This is my phone" (lib/stay-signed-in.ts): on unless this device was set
  // to "not my phone" before. Crew stay signed in 30 days; managers 12 hours.
  const [ownPhone, setOwnPhone] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState<string[]>(Array(PIN_LENGTH).fill(""));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [outletId, setOutletId] = useState("");
  // Where to go after signing in, and whether we got here because a session
  // died mid-shift. Read off window rather than useSearchParams so this page
  // still prerenders without a Suspense boundary.
  const [next, setNext] = useState(DEFAULT_AFTER_LOGIN);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safeNextPath(params.get("next")));
    setExpired(params.get("reason") === "expired");
    setOwnPhone(ownPhoneFromStorage(localStorage.getItem(OWN_PHONE_STORAGE_KEY)));
  }, []);

  const toggleOwnPhone = (v: boolean) => {
    setOwnPhone(v);
    try { localStorage.setItem(OWN_PHONE_STORAGE_KEY, v ? "1" : "0"); } catch { /* private mode */ }
  };

  // Fetch outlets on mount
  useEffect(() => {
    fetch("/api/outlets")
      .then((r) => r.json())
      .then((data) => {
        const list: OutletOption[] = data.outlets || data || [];
        setOutlets(list);
        const saved = localStorage.getItem("staff_outlet_id");
        if (saved && list.some((o) => o.id === saved)) {
          setOutletId(saved);
        } else if (list.length === 1) {
          setOutletId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mode === "pin") setTimeout(() => pinRefs.current[0]?.focus(), 100);
  }, [mode]);

  const handleUsernameLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Login failed"); return; }
      window.location.href = next;
    } catch { setError("Connection error. Please try again."); }
    finally { setLoading(false); }
  };

  const handlePinChange = (index: number, value: string) => {
    if (value.length > 1) {
      const digits = value.replace(/\D/g, "").slice(0, PIN_LENGTH);
      const newPin = [...pin];
      for (let i = 0; i < digits.length && index + i < PIN_LENGTH; i++) newPin[index + i] = digits[i];
      setPin(newPin);
      pinRefs.current[Math.min(index + digits.length, PIN_LENGTH - 1)]?.focus();
      if (newPin.every((d) => d !== "")) submitPin(newPin.join(""));
      return;
    }
    const digit = value.replace(/\D/g, "");
    const newPin = [...pin];
    newPin[index] = digit;
    setPin(newPin);
    if (digit && index < PIN_LENGTH - 1) pinRefs.current[index + 1]?.focus();
    if (digit && index === PIN_LENGTH - 1 && newPin.every((d) => d !== "")) submitPin(newPin.join(""));
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === "Backspace" && !pin[index] && index > 0) pinRefs.current[index - 1]?.focus();
  };

  const submitPin = async (code: string) => {
    if (!outletId) {
      setError("Select outlet first");
      setPin(Array(PIN_LENGTH).fill(""));
      pinRefs.current[0]?.focus();
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: code, outletId, ownPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid PIN");
        setPin(Array(PIN_LENGTH).fill(""));
        pinRefs.current[0]?.focus();
        return;
      }
      localStorage.setItem("staff_outlet_id", outletId);
      // A PIN HR issued is a handover value — send them straight to replacing
      // it. Middleware enforces this too, so skipping here only costs a hop.
      window.location.href = data.mustChangePin ? "/change-pin" : next;
    } catch { setError("Connection error. Please try again."); }
    finally { setLoading(false); }
  };

  const goBack = () => {
    setMode("pin");
    setPin(Array(PIN_LENGTH).fill(""));
    setPassword("");
    setError("");
  };

  const subtitle = {
    username: "Manager sign-in",
    pin: "Enter your 6-digit staff PIN",
  }[mode];

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <img src="/images/celsius-logo-sm.jpg" alt="Celsius Coffee" width={56} height={56} className="mx-auto rounded-xl" />
          <h1 className="mt-4 font-heading text-xl font-bold text-text">Celsius Staff</h1>
          <p className="mt-1 text-sm text-text-2">Outlet operations</p>
          <p className="mt-1 text-xs text-text-3">{subtitle}</p>
        </div>

        {expired && (
          <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-center text-xs text-warn-text">
            Your shift session timed out — sign in again to carry on. Anything
            you were part-way through saving needs doing again.
          </p>
        )}

        {mode === "username" && (
          <form onSubmit={handleUsernameLogin} className="space-y-4">
            <button type="button" onClick={goBack} className="flex items-center gap-1 text-xs text-text-2 hover:text-text">
              <ArrowLeft className="h-3 w-3" />Back
            </button>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-2">Username</label>
              <Input type="text" placeholder="Enter username" value={username} onChange={(e) => setUsername(e.target.value)}
                className="border-line-2 bg-surface text-text placeholder:text-text-3" autoFocus autoComplete="username" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-2">Password</label>
              <Input type="password" placeholder="Enter password" value={password} onChange={(e) => setPassword(e.target.value)}
                className="border-line-2 bg-surface text-text placeholder:text-text-3" autoComplete="current-password" />
            </div>
            {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
            <Button type="submit" disabled={loading || !username.trim() || !password} className="w-full bg-ink hover:bg-ink-hover disabled:opacity-50">
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Sign In
            </Button>
          </form>
        )}

        {mode === "pin" && (
          <div className="space-y-4">
            <select
              value={outletId}
              onChange={(e) => setOutletId(e.target.value)}
              className="w-full rounded-xl border border-line-2 bg-surface px-3 py-2.5 text-sm text-text outline-none focus:border-ink"
            >
              <option value="" disabled>Choose your outlet</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
            <div className="flex justify-center gap-2">
              {pin.map((digit, i) => (
                <input key={i} ref={(el) => { pinRefs.current[i] = el; }} type="password" inputMode="numeric" maxLength={1} value={digit}
                  onChange={(e) => handlePinChange(i, e.target.value)} onKeyDown={(e) => handlePinKeyDown(i, e)}
                  className="h-12 w-12 rounded-xl border border-line-2 bg-surface text-center text-xl font-bold text-text outline-none focus:border-ink focus:ring-1 focus:ring-text" />
              ))}
            </div>
            {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
            {loading && <div className="flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-text-2" /></div>}
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line-2 bg-surface px-3 py-2.5">
              <input
                type="checkbox"
                checked={ownPhone}
                onChange={(e) => toggleOwnPhone(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[var(--ink,#1f1f1f)]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-text">This is my phone</span>
                <span className="block text-xs text-text-3">
                  {ownPhone
                    ? `Stay signed in for ${OWN_PHONE_DAYS} days. Your payslips and personal info still ask for your PIN.`
                    : `For a shared phone: signed out after ${SHARED_PHONE_HOURS} hours.`}
                </span>
              </span>
            </label>
            <button
              type="button"
              onClick={() => { setMode("username"); setError(""); }}
              className="block w-full py-2 text-center text-xs font-medium text-text-2 underline-offset-2 hover:underline"
            >
              Manager sign-in
            </button>
          </div>
        )}

        <p className="mt-6 text-center text-xs text-text-3">
          Contact admin if you don&apos;t have access
        </p>
      </div>
    </div>
  );
}
