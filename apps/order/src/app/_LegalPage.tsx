import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const LEGAL_UPDATED = "4 December 2026";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="bg-white text-[#160800] min-h-screen pb-[calc(env(safe-area-inset-bottom,0px)+24px)]">
      <header
        className="bg-[#160800] text-white px-4 pb-3 flex items-center gap-3"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
      >
        <Link href="/account" className="-ml-1 p-1 active:opacity-60" aria-label="Back">
          <ArrowLeft size={20} color="#FFFFFF" />
        </Link>
        <h1 className="font-peachi font-bold text-[22px]">{title}</h1>
      </header>

      <div className="px-5 py-5 flex flex-col" style={{ gap: 20 }}>
        <div>
          <h2 className="font-peachi font-bold text-xl" style={{ color: "#1A0200" }}>
            {title}
          </h2>
          <p className="text-xs mt-1" style={{ color: "#6B6B6B" }}>
            Last updated: {LEGAL_UPDATED}
          </p>
        </div>
        {children}
      </div>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-peachi font-bold text-[15px] mb-2" style={{ color: "#1A0200" }}>
        {title}
      </p>
      {children}
    </div>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[13px] mt-1" style={{ color: "#1A0200", lineHeight: "20px" }}>
      {children}
    </p>
  );
}

export function B({ children }: { children: React.ReactNode }) {
  return <span style={{ fontWeight: 700 }}>{children}</span>;
}

export function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2" style={{ marginBottom: 4, marginTop: 2 }}>
      <span style={{ color: "#A2492C", fontSize: 13 }}>•</span>
      <span className="flex-1 text-[13px]" style={{ color: "#1A0200", lineHeight: "20px" }}>
        {children}
      </span>
    </div>
  );
}

export function PolicyLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="underline" style={{ fontWeight: 700 }}>
      {children}
    </Link>
  );
}
