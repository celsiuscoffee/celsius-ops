"use client";

import { useEffect, useState, useCallback, type ComponentType } from "react";
import Link from "next/link";
import {
  Loader2, CheckCircle2, RefreshCw, QrCode,
  Wallet, Store, ChevronDown, ChevronRight,
  ShieldCheck, Eye, EyeOff, Save, Zap,
  CreditCard, FileText, Link2, Info, Landmark, Smartphone, ShoppingBag,
  BookOpen, Receipt, UtensilsCrossed,
} from "lucide-react";

/* ─── Types ─────────────────────────────────────────────────────────────── */

interface OutletSetting {
  store_id: string;
  stripe_account_id: string | null;
  stripe_onboarded: boolean;
  stripe_enabled: boolean;
  rm_merchant_id: string | null;
  rm_client_id: string | null;
  rm_client_secret: string | null;
  rm_private_key: string | null;
  rm_is_production: boolean;
  rm_enabled: boolean;
  bukku_token: string | null;
  bukku_subdomain: string | null;
  bukku_enabled: boolean;
}

interface PaymentGatewayConfig {
  method_id: string;
  enabled: boolean;
  provider: string;
}

type MaybankQrOutlet = {
  payload: string;
  enabled: boolean;
  /** Data URL or https URL of the actual Maybank QR poster image. When
   *  set, the POS customer-display renders the real pink poster instead
   *  of generating a QR from `payload`. */
  image_url?: string | null;
};
type MaybankQrConfig = { enabled: boolean; outlets: Record<string, MaybankQrOutlet> };

/* ─── Static data ───────────────────────────────────────────────────────── */

const STORE_NAMES: Record<string, string> = {
  "shah-alam": "Shah Alam",
  conezion: "Putrajaya",
  tamarind: "Tamarind",
  nilai: "Nilai",
};

type Provider = "stripe" | "revenue_monster" | "ipay88";

const PROVIDERS: { id: Provider; label: string; dot: string }[] = [
  { id: "stripe", label: "Stripe", dot: "bg-[#635BFF]" },
  { id: "revenue_monster", label: "Revenue Monster", dot: "bg-blue-600" },
  { id: "ipay88", label: "iPay88", dot: "bg-amber-500" },
];

/* Brand marks lucide-react doesn't ship (native wallet sheets). */
function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M16.36 1.43c0 1.13-.41 2.2-1.12 3-.79.87-2.06 1.55-3.1 1.47-.13-1.05.42-2.17 1.1-2.92.76-.86 2.12-1.5 3.12-1.55zM20.5 17.04c-.55 1.27-.82 1.84-1.53 2.96-1 1.56-2.4 3.51-4.12 3.53-1.54.01-1.94-1-4.03-.99-2.08.01-2.52 1.01-4.06.99-1.72-.02-3.04-1.78-4.04-3.34-2.78-4.36-3.07-9.47-1.36-12.2.97-1.45 2.5-2.3 3.94-2.3 1.46 0 2.38 1.02 3.59 1.02 1.17 0 1.88-1.02 3.57-1.02 1.28 0 2.64.7 3.61 1.9-3.17 1.74-2.65 6.27.96 7.78z" />
    </svg>
  );
}
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.82-.07-1.6-.21-2.36H12v4.46h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.73z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.95-2.91l-3.88-3a7.18 7.18 0 0 1-10.73-3.77H1.32v3.09A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.34 14.32a7.2 7.2 0 0 1 0-4.63V6.6H1.32a12 12 0 0 0 0 10.82l4.02-3.1z" />
      <path fill="#EA4335" d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.45-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.32 6.6l4.02 3.1A7.18 7.18 0 0 1 12 4.77z" />
    </svg>
  );
}

interface MethodDef {
  id: string;
  name: string;
  Icon: ComponentType<{ className?: string }>;
  tint: string;
  bg: string;
  providers: Provider[];
  defaultProvider: Provider;
}

const METHOD_DEFS: MethodDef[] = [
  // Defaults aligned with the gateway-config defaults in /apps/order:
  // card/fpx/tng/grabpay/boost/shopeepay route through Revenue Monster;
  // apple_pay/google_pay stay on Stripe (only Stripe supports the native
  // platform wallet sheets). Keep this list in sync with apps/order's
  // /api/payments/gateway-config DEFAULT_METHODS + the pickup-native
  // checkout METHOD_LABELS.
  // iPay88 (ADAPTIS hosted page) can take every method; switching a method
  // to it applies on the next checkout — web and all installed app builds.
  // Apple Pay / Google Pay via iPay88 need the pickup-native build that opens
  // them in the system browser (see RmCheckoutModal) before being switched.
  { id: "card",       name: "Credit / Debit Card", Icon: CreditCard,  tint: "text-text-2",   bg: "bg-sunken",  providers: ["revenue_monster", "stripe", "ipay88"], defaultProvider: "revenue_monster" },
  { id: "fpx",        name: "FPX Online Banking",  Icon: Landmark,    tint: "text-blue-700",    bg: "bg-blue-50",    providers: ["revenue_monster", "stripe", "ipay88"], defaultProvider: "revenue_monster" },
  { id: "tng",        name: "TNG eWallet",         Icon: Smartphone,  tint: "text-sky-600",     bg: "bg-sky-50",     providers: ["revenue_monster", "ipay88"],            defaultProvider: "revenue_monster" },
  { id: "boost",      name: "Boost",               Icon: Zap,         tint: "text-rose-500",    bg: "bg-rose-50",    providers: ["revenue_monster", "ipay88"],            defaultProvider: "revenue_monster" },
  { id: "shopeepay",  name: "ShopeePay",           Icon: ShoppingBag, tint: "text-orange-600",  bg: "bg-orange-50",  providers: ["revenue_monster", "ipay88"],            defaultProvider: "revenue_monster" },
  { id: "grabpay",    name: "GrabPay",             Icon: Wallet,      tint: "text-emerald-600", bg: "bg-emerald-50", providers: ["stripe", "revenue_monster", "ipay88"], defaultProvider: "stripe" },
  { id: "duitnow",    name: "DuitNow QR",          Icon: QrCode,      tint: "text-red-600",     bg: "bg-red-50",     providers: ["revenue_monster", "ipay88"],            defaultProvider: "revenue_monster" },
  { id: "apple_pay",  name: "Apple Pay",           Icon: AppleMark,   tint: "text-text",    bg: "bg-sunken",   providers: ["stripe", "ipay88"],                     defaultProvider: "stripe" },
  { id: "google_pay", name: "Google Pay",          Icon: GoogleMark,  tint: "",                 bg: "bg-sunken",   providers: ["stripe", "ipay88"],                     defaultProvider: "stripe" },
];

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function mask(val: string | null) {
  if (!val) return "";
  return val.length <= 8
    ? "--------"
    : `${val.slice(0, 4)}${"*".repeat(Math.min(val.length - 8, 16))}${val.slice(-4)}`;
}

function isRmConfigured(o: OutletSetting) {
  return !!(o.rm_client_id && o.rm_client_secret && o.rm_private_key);
}

function isBukkuConfigured(o: OutletSetting) {
  return !!(o.bukku_token && o.bukku_subdomain);
}

/* ─── Credential Field ──────────────────────────────────────────────────── */

function CredField({
  label, placeholder, existing, value, onChange, textarea,
}: {
  label: string; placeholder: string; existing: string | null;
  value: string; onChange: (v: string) => void; textarea?: boolean;
}) {
  const [show, setShow] = useState(false);
  const isSet = !!existing;

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs font-medium text-text-2">{label}</label>
        {isSet && (
          <span className="text-[10px] text-green-600 font-semibold flex items-center gap-0.5">
            <ShieldCheck className="h-3 w-3" />Saved
          </span>
        )}
      </div>
      <div className="relative">
        {textarea ? (
          <textarea
            rows={3}
            placeholder={isSet ? mask(existing) : placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full text-xs border border-line rounded-lg px-3 py-2 font-mono bg-sunken/50 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-ink/40 resize-none transition"
          />
        ) : (
          <input
            type={show ? "text" : "password"}
            placeholder={isSet ? mask(existing) : placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full text-xs border border-line rounded-lg px-3 py-2 pr-9 font-mono bg-sunken/50 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-ink/40 transition"
          />
        )}
        {!textarea && (
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-3 hover:text-text-2 transition">
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Toggle Switch ─────────────────────────────────────────────────────── */

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-green-500" : "bg-line"} ${disabled ? "opacity-50" : "cursor-pointer"}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-surface shadow transition-transform duration-200 mt-0.5 ${checked ? "translate-x-4 ml-0.5" : "translate-x-0.5"}`} />
    </button>
  );
}

/* ─── Info Banner ───────────────────────────────────────────────────────── */

function InfoBanner({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg bg-blue-50/70 border border-blue-100 px-3.5 py-2.5">
      <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
      <p className="text-xs text-blue-700 leading-relaxed">{children}</p>
    </div>
  );
}

/* ─── Status Pill ───────────────────────────────────────────────────────── */

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return ok ? (
    <span className="inline-flex items-center gap-1 text-[10px] bg-green-50 text-green-700 border border-green-200 px-2 py-0.5 rounded-full font-medium">
      <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
      {label}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[10px] bg-sunken text-text-2 border border-line px-2 py-0.5 rounded-full font-medium">
      <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
      {label}
    </span>
  );
}

/* ─── Section Card ──────────────────────────────────────────────────────── */

function SectionCard({
  icon, iconBg, title, subtitle, badge, open, onToggle, children,
}: {
  icon: React.ReactNode; iconBg: string; title: string; subtitle: string;
  badge?: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden">
      <button onClick={onToggle} className="flex items-center justify-between w-full px-5 py-4 hover:bg-sunken/50 transition-colors">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center shrink-0`}>
            {icon}
          </div>
          <div className="text-left">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-text text-sm">{title}</h2>
              {badge}
            </div>
            <p className="text-xs text-text-2 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <ChevronDown className={`h-4 w-4 text-text-3 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="px-5 pb-5 border-t border-line">{children}</div>}
    </section>
  );
}

/* ─── Outlet Card ───────────────────────────────────────────────────────── */

function OutletCard({
  storeId, configured, enabled, onToggle, toggling, defaultOpen, children,
}: {
  storeId: string; configured: boolean; enabled: boolean;
  onToggle: (v: boolean) => void; toggling: boolean;
  defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const name = STORE_NAMES[storeId] ?? storeId;

  return (
    <div className={`rounded-lg border transition-colors ${enabled ? "border-line bg-surface" : "border-line bg-sunken/50"}`}>
      <div className="flex items-center justify-between px-4 py-3">
        <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
          <Store className="h-4 w-4 text-text-3 shrink-0" />
          <span className="text-sm font-medium text-text truncate">{name}</span>
          <StatusPill ok={configured} label={configured ? "Configured" : "Not set"} />
          <ChevronDown className={`h-3.5 w-3.5 text-text-3 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
        </button>
        <Toggle checked={enabled} onChange={onToggle} disabled={toggling} />
      </div>
      {open && <div className="px-4 pb-4 border-t border-line pt-3">{children}</div>}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Main Component
   ═══════════════════════════════════════════════════════════════════════════ */

export default function IntegrationsPage() {
  const [outlets, setOutlets] = useState<OutletSetting[]>([]);
  const [outletsLoading, setOutletsLoading] = useState(true);
  const [pgConfig, setPgConfig] = useState<PaymentGatewayConfig[]>([]);
  const [pgLoading, setPgLoading] = useState(true);
  const [pgSaving, setPgSaving] = useState<string | null>(null);

  // Section open/close
  const [paymentOpen, setPaymentOpen] = useState(true);
  const [rmOpen, setRmOpen] = useState(false);
  const [bukkuOpen, setBukkuOpen] = useState(false);

  // Per-outlet RM form state
  const [rmForms, setRmForms] = useState<Record<string, { merchant_id: string; client_id: string; client_secret: string; private_key: string; is_production: boolean }>>({});
  const [rmSaving, setRmSaving] = useState<string | null>(null);
  const [rmMsg, setRmMsg] = useState<Record<string, string>>({});

  // Per-outlet Bukku form state
  const [bukkuForms, setBukkuForms] = useState<Record<string, { token: string; subdomain: string }>>({});
  const [bukkuSaving, setBukkuSaving] = useState<string | null>(null);
  const [bukkuMsg, setBukkuMsg] = useState<Record<string, string>>({});

  const [toggling, setToggling] = useState<string | null>(null);

  // Maybank static QR (app_settings 'maybank_qr' blob) + config sync.
  const [qr, setQr] = useState<MaybankQrConfig>({ enabled: false, outlets: {} });
  const [qrOpen, setQrOpen] = useState(false);
  const [qrSaving, setQrSaving] = useState(false);
  const [qrDragging, setQrDragging] = useState<string | null>(null); // storeId being dragged over
  const [qrMsg, setQrMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // SMS gateway provider toggle (app_settings.sms_provider)
  const [smsProvider, setSmsProvider] = useState<string>("");
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsSaving, setSmsSaving] = useState(false);
  const [smsMsg, setSmsMsg] = useState<string | null>(null);

  // Login-code channel (app_settings.otp_channel) + WhatsApp template status
  const [otpChannel, setOtpChannel] = useState<"sms" | "whatsapp">("sms");
  const [waOtp, setWaOtp] = useState<{ configured: boolean; template: string; status: string | null; rejectedReason?: string | null; error?: string } | null>(null);
  const [waOtpBusy, setWaOtpBusy] = useState(false);
  const [waOtpMsg, setWaOtpMsg] = useState<string | null>(null);

  /* ── Load ──────────────────────────────────────────────────────────────── */

  const loadOutlets = useCallback(async () => {
    setOutletsLoading(true);
    try {
      const res = await fetch("/api/pickup/integrations/outlets");
      const data = await res.json();
      setOutlets(data);
      const rmInit: typeof rmForms = {};
      const bukkuInit: typeof bukkuForms = {};
      (data as OutletSetting[]).forEach((o) => {
        rmInit[o.store_id] = { merchant_id: "", client_id: "", client_secret: "", private_key: "", is_production: o.rm_is_production ?? false };
        bukkuInit[o.store_id] = { token: "", subdomain: o.bukku_subdomain ?? "" };
      });
      setRmForms(rmInit);
      setBukkuForms(bukkuInit);
    } catch { /* ignore */ }
    setOutletsLoading(false);
  }, []);

  const loadPgConfig = useCallback(async () => {
    setPgLoading(true);
    try {
      const res = await fetch("/api/pickup/integrations/payment-gateway");
      const data = await res.json();
      setPgConfig(data);
    } catch { /* ignore */ }
    setPgLoading(false);
  }, []);

  const loadQr = useCallback(async () => {
    try {
      const res = await fetch("/api/settings?key=maybank_qr");
      const data = await res.json();
      if (data && typeof data === "object") {
        setQr({ enabled: !!data.enabled, outlets: data.outlets ?? {} });
      }
    } catch { /* ignore */ }
  }, []);

  const loadSmsProvider = useCallback(async () => {
    try {
      const res = await fetch("/api/settings?key=sms_provider");
      const data = await res.json();
      if (typeof data === "string" && data) setSmsProvider(data);
    } catch { /* ignore */ }
  }, []);

  const loadOtpChannel = useCallback(async () => {
    try {
      const res = await fetch("/api/settings?key=otp_channel");
      const data = await res.json();
      setOtpChannel(data === "whatsapp" ? "whatsapp" : "sms");
    } catch { /* ignore */ }
    try {
      const res = await fetch("/api/settings/whatsapp-otp");
      if (res.ok) setWaOtp(await res.json());
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { loadOutlets(); loadPgConfig(); loadQr(); loadSmsProvider(); loadOtpChannel(); }, [loadOutlets, loadPgConfig, loadQr, loadSmsProvider, loadOtpChannel]);

  /* ── Maybank QR + config sync ──────────────────────────────────────────── */

  async function saveQr(next: MaybankQrConfig) {
    setQr(next);
    setQrSaving(true);
    setQrMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "maybank_qr", value: next }),
      });
      if (!res.ok) throw new Error();
      setQrMsg("Saved");
    } catch {
      setQrMsg("Save failed");
    }
    setQrSaving(false);
  }

  /* ── SMS gateway provider toggle ───────────────────────────────────────── */

  async function saveSmsProvider(next: string) {
    setSmsProvider(next);
    setSmsSaving(true);
    setSmsMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "sms_provider", value: next }),
      });
      if (!res.ok) throw new Error();
      setSmsMsg("Saved");
    } catch {
      setSmsMsg("Save failed");
    }
    setSmsSaving(false);
  }

  async function saveOtpChannel(next: "sms" | "whatsapp") {
    const prev = otpChannel;
    setOtpChannel(next);
    setWaOtpBusy(true);
    setWaOtpMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "otp_channel", value: next }),
      });
      if (!res.ok) throw new Error();
      setWaOtpMsg("Saved");
    } catch {
      setOtpChannel(prev);
      setWaOtpMsg("Save failed");
    }
    setWaOtpBusy(false);
  }

  async function submitOtpTemplate() {
    setWaOtpBusy(true);
    setWaOtpMsg(null);
    try {
      const res = await fetch("/api/settings/whatsapp-otp", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Submit failed");
      setWaOtpMsg("Sent to Meta for approval");
      await loadOtpChannel();
    } catch (e) {
      setWaOtpMsg(e instanceof Error ? e.message : "Submit failed");
    }
    setWaOtpBusy(false);
  }

  /** Read a File as a data: URL. We store the Maybank poster image
   *  directly inside the app_settings JSON blob (rather than spinning
   *  up a storage bucket): only 3 images, ~150-200KB each, and the
   *  Realtime subscription on app_settings already wires updates
   *  straight through to the POS customer-display. */
  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }

  async function uploadQrImage(storeId: string, file: File) {
    if (!file.type.startsWith("image/")) {
      setQrMsg("Please pick an image file (PNG / JPG).");
      return;
    }
    // Hard cap — keeps the JSON blob small enough for Realtime delivery.
    if (file.size > 1_500_000) {
      setQrMsg("Image is too large — keep it under 1.5 MB.");
      return;
    }
    const dataUrl = await fileToDataUrl(file);
    const oc = qr.outlets[storeId] ?? { payload: "", enabled: false };
    await saveQr({
      ...qr,
      outlets: { ...qr.outlets, [storeId]: { ...oc, image_url: dataUrl, enabled: true } },
    });
  }

  async function clearQrImage(storeId: string) {
    const oc = qr.outlets[storeId] ?? { payload: "", enabled: false };
    await saveQr({
      ...qr,
      outlets: { ...qr.outlets, [storeId]: { ...oc, image_url: null } },
    });
  }

  async function syncConfig() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "pickup_config_version", value: Date.now() }),
      });
      if (!res.ok) throw new Error();
      setSyncMsg("Synced — POS displays and the order app will pick up the latest config.");
    } catch {
      setSyncMsg("Sync failed — try again.");
    }
    setSyncing(false);
  }

  /* ── Payment methods ───────────────────────────────────────────────────── */

  function getConfig(methodId: string): PaymentGatewayConfig {
    const def = METHOD_DEFS.find((m) => m.id === methodId);
    return pgConfig.find((c) => c.method_id === methodId) ?? { method_id: methodId, enabled: true, provider: def?.defaultProvider ?? "stripe" };
  }

  async function toggleEnabled(methodId: string, enabled: boolean) {
    setPgSaving(methodId);
    setPgConfig((prev) => {
      const exists = prev.find((c) => c.method_id === methodId);
      if (exists) return prev.map((c) => (c.method_id === methodId ? { ...c, enabled } : c));
      const def = METHOD_DEFS.find((m) => m.id === methodId);
      return [...prev, { method_id: methodId, enabled, provider: def?.defaultProvider ?? "stripe" }];
    });
    await fetch("/api/pickup/integrations/payment-gateway", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method_id: methodId, enabled }),
    });
    setPgSaving(null);
  }

  async function changeProvider(methodId: string, provider: Provider) {
    setPgSaving(methodId + "_provider");
    setPgConfig((prev) => {
      const exists = prev.find((c) => c.method_id === methodId);
      if (exists) return prev.map((c) => (c.method_id === methodId ? { ...c, provider } : c));
      return [...prev, { method_id: methodId, enabled: true, provider }];
    });
    await fetch("/api/pickup/integrations/payment-gateway", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method_id: methodId, provider }),
    });
    setPgSaving(null);
  }

  /* ── Save RM ───────────────────────────────────────────────────────────── */

  async function saveRm(storeId: string) {
    setRmSaving(storeId);
    setRmMsg((m) => ({ ...m, [storeId]: "" }));
    const form = rmForms[storeId];
    const outlet = outlets.find((o) => o.store_id === storeId)!;

    const payload = {
      merchant_id: form.merchant_id || outlet.rm_merchant_id || undefined,
      client_id: form.client_id || outlet.rm_client_id || undefined,
      client_secret: form.client_secret || outlet.rm_client_secret || undefined,
      private_key: form.private_key || outlet.rm_private_key || undefined,
      is_production: form.is_production,
    };

    const res = await fetch(`/api/pickup/integrations/outlets/${storeId}/revenue-monster`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      setRmMsg((m) => ({ ...m, [storeId]: "Saved" }));
      await loadOutlets();
      setTimeout(() => setRmMsg((m) => ({ ...m, [storeId]: "" })), 2500);
    } else {
      const d = await res.json();
      setRmMsg((m) => ({ ...m, [storeId]: d.error ?? "Error saving" }));
    }
    setRmSaving(null);
  }

  /* ── Save Bukku ────────────────────────────────────────────────────────── */

  async function saveBukku(storeId: string) {
    setBukkuSaving(storeId);
    setBukkuMsg((m) => ({ ...m, [storeId]: "" }));
    const form = bukkuForms[storeId];
    const outlet = outlets.find((o) => o.store_id === storeId)!;

    const payload = {
      token: form.token || outlet.bukku_token || undefined,
      subdomain: form.subdomain || outlet.bukku_subdomain || undefined,
    };

    const res = await fetch(`/api/pickup/integrations/outlets/${storeId}/bukku`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      setBukkuMsg((m) => ({ ...m, [storeId]: "Saved" }));
      await loadOutlets();
      setTimeout(() => setBukkuMsg((m) => ({ ...m, [storeId]: "" })), 2500);
    } else {
      const d = await res.json();
      setBukkuMsg((m) => ({ ...m, [storeId]: d.error ?? "Error saving" }));
    }
    setBukkuSaving(null);
  }

  /* ── Toggle integration per outlet ────────────────────────────────────── */

  async function toggleIntegration(storeId: string, field: "rm_enabled" | "bukku_enabled" | "stripe_enabled", value: boolean) {
    setToggling(`${storeId}_${field}`);
    setOutlets((prev) => prev.map((o) => (o.store_id === storeId ? { ...o, [field]: value } : o)));
    await fetch("/api/pickup/integrations/outlets", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId, field, value }),
    });
    setToggling(null);
  }

  /* ── Computed stats ────────────────────────────────────────────────────── */

  const enabledMethods = METHOD_DEFS.filter((m) => getConfig(m.id).enabled).length;
  const rmConfiguredCount = outlets.filter(isRmConfigured).length;
  const bukkuConfiguredCount = outlets.filter(isBukkuConfigured).length;

  /* ─── Render ─────────────────────────────────────────────────────────── */

  if (outletsLoading && pgLoading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="h-6 w-6 animate-spin text-text-3" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6 px-4 pt-6 pb-10 md:px-8">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold leading-[30px] tracking-[-0.01em] text-text">Integrations</h1>
          <p className="text-sm text-text-2 mt-0.5">Payment gateways, accounting, and connected services</p>
        </div>
        <button
          onClick={() => { loadOutlets(); loadPgConfig(); }}
          className="flex items-center gap-1.5 text-sm text-text-2 hover:text-text transition-colors rounded-lg px-3 py-1.5 hover:bg-sunken"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${outletsLoading || pgLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* ── Status Overview ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Payment Methods", value: `${enabledMethods}/${METHOD_DEFS.length}`, sub: "active", color: "bg-brand-soft text-brand-text" },
          { label: "Revenue Monster", value: `${rmConfiguredCount}/${outlets.length}`, sub: "outlets", color: "bg-blue-50 text-blue-600" },
          { label: "Bukku", value: `${bukkuConfiguredCount}/${outlets.length}`, sub: "outlets", color: "bg-purple-50 text-purple-600" },
          { label: "StoreHub", value: "Legacy", sub: "archive only", color: "bg-sunken text-text-2" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface p-3.5">
            <p className="text-[11px] font-medium text-text-2 uppercase tracking-wider">{s.label}</p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-lg font-bold text-text">{s.value}</span>
              <span className="text-xs text-text-3">{s.sub}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── SMS Gateway ─────────────────────────────────────────────────── */}
      <SectionCard
        icon={<Smartphone className="h-5 w-5 text-emerald-600" />}
        iconBg="bg-emerald-50"
        title="SMS Gateway"
        subtitle="Choose which provider sends OTP and marketing SMS"
        badge={
          <span className="text-[10px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
            {smsProvider === "smsniaga" ? "SMS Niaga"
              : smsProvider === "sms123" ? "SMS123"
              : smsProvider === "console" ? "Console (dev)"
              : "Env default"}
          </span>
        }
        open={smsOpen}
        onToggle={() => setSmsOpen(!smsOpen)}
      >
        <div className="mt-4 space-y-3">
          <p className="text-xs text-text-2">
            Switches the active gateway for OTP and loyalty blasts instantly — no redeploy. Applies
            everywhere via <code className="text-[11px] bg-sunken px-1 py-0.5 rounded">app_settings.sms_provider</code>.
          </p>
          <div className="grid gap-2">
            {[
              { id: "smsniaga", label: "SMS Niaga", note: "manage.smsniaga.com · sender CELSIUSCOFFEE · RM0.10/SMS" },
              { id: "sms123", label: "SMS123", note: "sms123.net · legacy provider" },
              { id: "console", label: "Console (dev)", note: "Logs to server console — no SMS sent" },
            ].map((opt) => {
              const active = smsProvider === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => saveSmsProvider(opt.id)}
                  disabled={smsSaving}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors disabled:opacity-60 ${active ? "border-emerald-500 bg-emerald-50/50" : "border-line bg-surface hover:bg-sunken"}`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-text">{opt.label}</div>
                    <div className="text-xs text-text-2 truncate">{opt.note}</div>
                  </div>
                  {active && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                </button>
              );
            })}
          </div>
          {!smsProvider && (
            <p className="text-[11px] text-amber-600">
              No override set — using the <code className="text-[11px] bg-sunken px-1 py-0.5 rounded">SMS_PROVIDER</code> env var as default.
            </p>
          )}
          {smsMsg && <p className="text-xs text-text-2">{smsMsg}</p>}

          {/* Login and redeem codes: WhatsApp first, SMS fallback */}
          <div className="border-t border-line pt-4 space-y-3">
            <div>
              <div className="text-sm font-medium text-text">Login codes</div>
              <p className="text-xs text-text-2">
                How customers get their login and redeem codes. With WhatsApp on, a code that fails
                on WhatsApp, or a resend within 10 minutes, goes by SMS.
              </p>
            </div>
            <div className="grid gap-2">
              {([
                { id: "sms", label: "SMS only", note: "Every code goes through the SMS gateway above" },
                { id: "whatsapp", label: "WhatsApp first", note: `Template ${waOtp?.template ?? "celsius_login_code"} · SMS as fallback` },
              ] as const).map((opt) => {
                const active = otpChannel === opt.id;
                const blocked = opt.id === "whatsapp" && waOtp?.status !== "APPROVED";
                return (
                  <button
                    key={opt.id}
                    onClick={() => saveOtpChannel(opt.id)}
                    disabled={waOtpBusy || (blocked && !active)}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors disabled:opacity-60 ${active ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-sunken"}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-text">{opt.label}</div>
                      <div className="text-xs text-text-2 truncate">{opt.note}</div>
                    </div>
                    {active && <CheckCircle2 className="h-4 w-4 text-brand-text shrink-0" />}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-2">
              <span>
                Template:{" "}
                {!waOtp ? "checking…"
                  : !waOtp.configured ? "WhatsApp is not set up in Office"
                  : waOtp.status === "APPROVED" ? "approved by Meta"
                  : waOtp.status === "PENDING" ? "waiting for Meta"
                  : waOtp.status === "REJECTED" ? `rejected by Meta${waOtp.rejectedReason ? ` (${waOtp.rejectedReason})` : ""}`
                  : waOtp.status === "NOT_SUBMITTED" ? "not sent to Meta yet"
                  : waOtp.error ? `can't check (${waOtp.error})`
                  : (waOtp.status ?? "unknown").toLowerCase()}
              </span>
              {waOtp?.configured && (waOtp.status === "NOT_SUBMITTED" || waOtp.status === "REJECTED") && (
                <button
                  onClick={submitOtpTemplate}
                  disabled={waOtpBusy}
                  className="rounded-md border border-line bg-surface px-2.5 py-1 font-medium text-text hover:bg-sunken disabled:opacity-60"
                >
                  Send template to Meta
                </button>
              )}
            </div>
            {waOtpMsg && <p className="text-xs text-text-2">{waOtpMsg}</p>}
          </div>
        </div>
      </SectionCard>

      {/* ── Payment Methods ─────────────────────────────────────────────── */}
      <SectionCard
        icon={<Wallet className="h-5 w-5 text-brand-text" />}
        iconBg="bg-brand-soft"
        title="Payment Methods"
        subtitle="Enable methods and choose which gateway processes each one"
        badge={<span className="text-[10px] bg-brand-soft text-brand-text px-2 py-0.5 rounded-full font-medium">{enabledMethods} active</span>}
        open={paymentOpen}
        onToggle={() => setPaymentOpen(!paymentOpen)}
      >
        <div className="mt-4 space-y-4">
          {/* Provider legend */}
          <div className="flex gap-4">
            {PROVIDERS.map((p) => (
              <div key={p.id} className="flex items-center gap-1.5 text-xs text-text-2">
                <span className={`w-2.5 h-2.5 rounded-full ${p.dot}`} />
                {p.label}
              </div>
            ))}
          </div>

          {/* Method rows */}
          <div className="rounded-lg border border-line divide-y divide-line overflow-hidden">
            {METHOD_DEFS.map((method) => {
              const cfg = getConfig(method.id);
              const saving = pgSaving === method.id || pgSaving === method.id + "_provider";
              return (
                <div key={method.id} className={`flex items-center justify-between px-4 py-3 transition-colors ${cfg.enabled ? "bg-surface" : "bg-sunken/50"}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <Toggle
                      checked={cfg.enabled}
                      onChange={(v) => toggleEnabled(method.id, v)}
                      disabled={saving}
                    />
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${method.bg}`}>
                      <method.Icon className={`h-4 w-4 ${method.tint}`} />
                    </span>
                    <span className={`text-sm font-medium transition-colors ${cfg.enabled ? "text-text" : "text-text-3"}`}>{method.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {method.providers.length > 1 ? (
                      <div className="flex rounded-lg border border-line overflow-hidden">
                        {method.providers.map((p) => {
                          const active = cfg.provider === p;
                          const prov = PROVIDERS.find((pr) => pr.id === p)!;
                          return (
                            <button
                              key={p}
                              onClick={() => changeProvider(method.id, p)}
                              disabled={saving}
                              className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                active
                                  ? "bg-gray-900 text-white"
                                  : "bg-surface text-text-2 hover:bg-sunken"
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-surface" : prov.dot}`} />
                              {prov.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="flex items-center gap-1.5 text-[11px] text-text-3 font-medium px-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${PROVIDERS.find((p) => p.id === method.providers[0])?.dot}`} />
                        {PROVIDERS.find((p) => p.id === method.providers[0])?.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </SectionCard>

      {/* ── Maybank QR (static, manual staff confirm) ───────────────────── */}
      <SectionCard
        icon={<QrCode className="h-5 w-5 text-emerald-600" />}
        iconBg="bg-emerald-50"
        title="Maybank QR"
        subtitle="Static DuitNow QR per outlet — staff confirm payment before the order is released"
        badge={<StatusPill ok={qr.enabled} label={qr.enabled ? "Live" : "Off"} />}
        open={qrOpen}
        onToggle={() => setQrOpen(!qrOpen)}
      >
        <div className="mt-4 space-y-4">
          {/* Master enable */}
          <div className="flex items-center justify-between rounded-lg border border-line px-4 py-3">
            <div className="pr-4">
              <div className="text-sm font-medium text-text">Show Maybank QR at checkout</div>
              <div className="text-xs text-text-2 mt-0.5">
                When on, customers can pay by scanning the outlet&apos;s Maybank QR. The order waits as
                <span className="font-medium"> pending</span> until staff confirm payment and release it to the kitchen.
              </div>
            </div>
            <Toggle checked={qr.enabled} onChange={(v) => saveQr({ ...qr, enabled: v })} disabled={qrSaving} />
          </div>

          {/* Per-outlet QR images + payloads.
              The IMAGE (uploaded Maybank poster) is the preferred path —
              the customer-display renders the exact pink poster the
              customer would see at the counter. The merchant-id payload
              is a legacy fallback for outlets without an uploaded image. */}
          <div className="rounded-lg border border-line divide-y divide-line overflow-hidden">
            {outlets.map((o) => {
              const sid = o.store_id;
              const oc = qr.outlets[sid] ?? { payload: "", enabled: false, image_url: null };
              const hasImage = !!oc.image_url;
              const hasAny = hasImage || !!oc.payload;
              return (
                <div key={sid} className="px-4 py-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Store className="h-4 w-4 text-text-3 shrink-0" />
                      <span className="text-sm font-medium text-text truncate">{STORE_NAMES[sid] ?? sid}</span>
                      <StatusPill
                        ok={hasAny}
                        label={hasImage ? "Image set" : oc.payload ? "Payload set" : "No QR"}
                      />
                    </div>
                    <Toggle
                      checked={oc.enabled}
                      onChange={(v) => saveQr({ ...qr, outlets: { ...qr.outlets, [sid]: { ...oc, enabled: v } } })}
                      disabled={qrSaving}
                    />
                  </div>

                  <div className="flex items-start gap-3">
                    {/* Preview tile — shows the live image (or placeholder). */}
                    <div className="shrink-0 w-20 h-28 rounded-lg border border-line bg-sunken overflow-hidden flex items-center justify-center">
                      {hasImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={oc.image_url ?? ""}
                          alt={`${STORE_NAMES[sid] ?? sid} Maybank QR`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <QrCode className="h-6 w-6 text-text-3" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-text-2 mb-1">
                          Poster image (preferred)
                        </span>
                        <div className="flex items-center gap-2">
                          <label
                            onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setQrDragging(sid); }}
                            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setQrDragging(sid); }}
                            onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setQrDragging(null); }}
                            onDrop={async (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setQrDragging(null);
                              const f = e.dataTransfer.files?.[0];
                              if (f) await uploadQrImage(sid, f);
                            }}
                            className={`inline-flex items-center gap-1.5 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-colors ${
                              qrDragging === sid ? "bg-emerald-700 ring-2 ring-emerald-400" : "bg-emerald-600 hover:bg-emerald-700"
                            }`}
                          >
                            <Save className="h-3 w-3" />
                            {qrDragging === sid ? "Drop image" : hasImage ? "Replace" : "Upload"}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (f) await uploadQrImage(sid, f);
                                e.target.value = "";
                              }}
                            />
                          </label>
                          {hasImage && (
                            <button
                              type="button"
                              onClick={() => clearQrImage(sid)}
                              className="text-[11px] text-text-2 hover:text-rose-600"
                            >
                              Remove
                            </button>
                          )}
                          <span className="text-[10px] text-text-3">PNG / JPG, ≤1.5 MB</span>
                        </div>
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-text-2 mb-1">
                          Merchant ID fallback (optional)
                        </span>
                        <input
                          type="text"
                          value={oc.payload}
                          onChange={(e) => setQr({ ...qr, outlets: { ...qr.outlets, [sid]: { ...oc, payload: e.target.value } } })}
                          onBlur={() => saveQr(qr)}
                          placeholder="e.g. MBBQR1671618"
                          className="w-full rounded-lg border border-line px-3 py-1.5 text-xs font-mono text-text outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sync */}
          <div className="flex items-center justify-between gap-4 rounded-lg border border-line bg-sunken px-4 py-3">
            <div className="text-xs text-text-2">
              {qrMsg && <span className="mr-2 font-medium text-emerald-600">{qrMsg}</span>}
              Push the latest QR + payment config to the POS displays and the order app.
            </div>
            <button
              onClick={syncConfig}
              disabled={syncing}
              className="flex shrink-0 items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {syncing ? "Syncing…" : "Sync now"}
            </button>
          </div>
          {syncMsg && <p className="text-xs text-text-2">{syncMsg}</p>}
        </div>
      </SectionCard>

      {/* ── Revenue Monster (per outlet) ───────────────────────────────── */}
      <SectionCard
        icon={<Zap className="h-5 w-5 text-blue-600" />}
        iconBg="bg-blue-50"
        title="Revenue Monster"
        subtitle="Per-outlet merchant credentials for payment processing"
        badge={<StatusPill ok={rmConfiguredCount === outlets.length} label={`${rmConfiguredCount}/${outlets.length} configured`} />}
        open={rmOpen}
        onToggle={() => setRmOpen(!rmOpen)}
      >
        <div className="mt-4 space-y-3">
          <InfoBanner>
            Revenue Monster processes FPX, TNG, GrabPay, Boost, ShopeePay, and credit/debit card
            payments. Each outlet needs its own merchant credentials from the Revenue Monster dashboard.
          </InfoBanner>

          <div className="space-y-2">
            {outlets.map((outlet) => (
              <OutletCard
                key={outlet.store_id}
                storeId={outlet.store_id}
                configured={isRmConfigured(outlet)}
                enabled={outlet.rm_enabled}
                onToggle={(v) => toggleIntegration(outlet.store_id, "rm_enabled", v)}
                toggling={toggling === `${outlet.store_id}_rm_enabled`}
              >
                {rmForms[outlet.store_id] && (
                  <div className="space-y-3">
                    <CredField label="Merchant ID" placeholder="Enter merchant ID" existing={outlet.rm_merchant_id} value={rmForms[outlet.store_id].merchant_id} onChange={(v) => setRmForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], merchant_id: v } }))} />
                    <CredField label="Client ID" placeholder="Enter client ID" existing={outlet.rm_client_id} value={rmForms[outlet.store_id].client_id} onChange={(v) => setRmForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], client_id: v } }))} />
                    <CredField label="Client Secret" placeholder="Enter client secret" existing={outlet.rm_client_secret} value={rmForms[outlet.store_id].client_secret} onChange={(v) => setRmForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], client_secret: v } }))} />
                    <CredField label="Private Key" placeholder="Paste RSA private key" existing={outlet.rm_private_key} value={rmForms[outlet.store_id].private_key} onChange={(v) => setRmForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], private_key: v } }))} textarea />

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rmForms[outlet.store_id].is_production}
                          onChange={(e) => setRmForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], is_production: e.target.checked } }))}
                          className="rounded border-line-2"
                        />
                        <span className="text-text-2">Production mode</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {rmMsg[outlet.store_id] && (
                          <span className={`text-xs font-medium flex items-center gap-1 ${rmMsg[outlet.store_id] === "Saved" ? "text-green-600" : "text-red-500"}`}>
                            {rmMsg[outlet.store_id] === "Saved" && <CheckCircle2 className="h-3 w-3" />}
                            {rmMsg[outlet.store_id]}
                          </span>
                        )}
                        <button
                          onClick={() => saveRm(outlet.store_id)}
                          disabled={rmSaving === outlet.store_id}
                          className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50 transition-colors"
                        >
                          {rmSaving === outlet.store_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                          Save Credentials
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </OutletCard>
            ))}
          </div>
        </div>
      </SectionCard>

      {/* ── Bukku Accounting (per outlet) ──────────────────────────────── */}
      <SectionCard
        icon={<BookOpen className="h-5 w-5 text-purple-600" />}
        iconBg="bg-purple-50"
        title="Bukku Accounting"
        subtitle="Automated invoicing for pickup orders and inventory purchases"
        badge={<StatusPill ok={bukkuConfiguredCount === outlets.length} label={`${bukkuConfiguredCount}/${outlets.length} configured`} />}
        open={bukkuOpen}
        onToggle={() => setBukkuOpen(!bukkuOpen)}
      >
        <div className="mt-4 space-y-3">
          <InfoBanner>
            Bukku syncs with both <strong>Pickup</strong> (auto-creates sales invoices when orders are completed)
            and <strong>Procurement</strong> (links supplier purchase orders to accounting).
            Each outlet has its own Bukku subdomain and API token.
          </InfoBanner>

          <div className="space-y-2">
            {outlets.map((outlet) => (
              <OutletCard
                key={outlet.store_id}
                storeId={outlet.store_id}
                configured={isBukkuConfigured(outlet)}
                enabled={outlet.bukku_enabled}
                onToggle={(v) => toggleIntegration(outlet.store_id, "bukku_enabled", v)}
                toggling={toggling === `${outlet.store_id}_bukku_enabled`}
              >
                {bukkuForms[outlet.store_id] && (
                  <div className="space-y-3">
                    <CredField label="API Token" placeholder="Enter Bukku API token" existing={outlet.bukku_token} value={bukkuForms[outlet.store_id].token} onChange={(v) => setBukkuForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], token: v } }))} />
                    <div>
                      <label className="text-xs font-medium text-text-2 mb-1.5 block">Subdomain</label>
                      <div className="flex items-center gap-0">
                        <input
                          type="text"
                          placeholder={outlet.bukku_subdomain || "e.g. celsius-shah-alam"}
                          value={bukkuForms[outlet.store_id].subdomain}
                          onChange={(e) => setBukkuForms((f) => ({ ...f, [outlet.store_id]: { ...f[outlet.store_id], subdomain: e.target.value } }))}
                          className="flex-1 text-xs border border-line rounded-l-lg px-3 py-2 bg-sunken/50 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-ink/40 transition"
                        />
                        <span className="text-xs text-text-3 border border-l-0 border-line rounded-r-lg px-3 py-2 bg-sunken whitespace-nowrap">.bukku.my</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {bukkuMsg[outlet.store_id] && (
                        <span className={`text-xs font-medium flex items-center gap-1 ${bukkuMsg[outlet.store_id] === "Saved" ? "text-green-600" : "text-red-500"}`}>
                          {bukkuMsg[outlet.store_id] === "Saved" && <CheckCircle2 className="h-3 w-3" />}
                          {bukkuMsg[outlet.store_id]}
                        </span>
                      )}
                      <button
                        onClick={() => saveBukku(outlet.store_id)}
                        disabled={bukkuSaving === outlet.store_id}
                        className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50 transition-colors"
                      >
                        {bukkuSaving === outlet.store_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                        Save Credentials
                      </button>
                    </div>
                  </div>
                )}
              </OutletCard>
            ))}
          </div>
        </div>
      </SectionCard>

      {/* ── StoreHub POS ─────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
            <Receipt className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-text text-sm">StoreHub POS</h2>
              <StatusPill ok={false} label="Retired" />
            </div>
            <p className="text-xs text-text-2 mt-0.5">Legacy POS — fully replaced by the native POS for catalogue, sales, and loyalty. Kept read-only for historical sales reporting (the <code>storehub_sales</code> archive); no longer syncing.</p>
          </div>
        </div>
      </section>

      {/* ── GrabFood (delivery partner) ──────────────────────────────────── */}
      <GrabFoodCard />
    </div>
  );
}

/* ─── GrabFood card ─────────────────────────────────────────────────────── */
/** Hub entry for the GrabFood integration. The real config (outlet ↔ Grab
 *  merchantID linkage, recent orders, env/cred status) lives at
 *  /settings/integrations/grab. Here we just probe /api/integrations/grab to
 *  show a configured/not-connected pill and link through. */
function GrabFoodCard() {
  const [state, setState] = useState<{ loaded: boolean; configured: boolean; linkedOutlets: number }>({
    loaded: false, configured: false, linkedOutlets: 0,
  });
  useEffect(() => {
    fetch("/api/integrations/grab", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) { setState({ loaded: true, configured: false, linkedOutlets: 0 }); return; }
        const linked = Array.isArray(d.outlets) ? d.outlets.filter((o: { grabMerchantId?: string | null }) => !!o.grabMerchantId).length : 0;
        setState({ loaded: true, configured: !!d.configured, linkedOutlets: linked });
      })
      .catch(() => setState({ loaded: true, configured: false, linkedOutlets: 0 }));
  }, []);
  return (
    <Link
      href="/settings/integrations/grab"
      className="block rounded-xl border border-line bg-surface shadow-sm overflow-hidden px-5 py-4 hover:bg-sunken/50 transition-colors"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center shrink-0">
          <UtensilsCrossed className="h-5 w-5 text-green-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-text text-sm">GrabFood</h2>
            {state.loaded && (
              state.configured
                ? <StatusPill ok={true} label={state.linkedOutlets > 0 ? `${state.linkedOutlets} outlet${state.linkedOutlets === 1 ? "" : "s"} linked` : "Configured · no outlet linked"} />
                : <StatusPill ok={false} label="Not configured" />
            )}
          </div>
          <p className="text-xs text-text-2 mt-0.5">
            Inbound orders + outbound menu sync via Grab Partner API. Manage outlet linkage, view recent Grab orders, and run integration health checks.
          </p>
        </div>
        <ChevronRight className="h-4 w-4 text-text-3 shrink-0" />
      </div>
    </Link>
  );
}
