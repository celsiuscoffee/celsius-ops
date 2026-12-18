"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { backTarget, fromParam, hasInAppHistory } from "@/lib/back-target";

type Props = {
  title: string;
  /** One line: the question this page answers. */
  description?: ReactNode;
  /**
   * Sub-pages get a Back button; tab roots do not. Back goes to the screen the
   * person came from when it is one of the app's (lib/back-target.ts), else
   * here: the page's own parent, for a page opened cold (a link, a reload).
   */
  backHref?: string;
  right?: ReactNode;
};

/** The path this page was first loaded on (a link, the Home Screen), or null when the browser can't say. */
function landingPath(): string | null {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.name ? new URL(nav.name).pathname : null;
  } catch {
    return null;
  }
}

/** Back by the one rule (lib/back-target.ts), for the Back button and for a screen that sends the person back once its job is done. */
export function useGoBack(fallback: string): () => void {
  const router = useRouter();
  return () => {
    const to = backTarget({
      inApp: hasInAppHistory({ historyLength: window.history.length, landingPath: landingPath(), path: window.location.pathname }),
      from: fromParam(window.location.search),
      fallback,
    });
    if (to === "history") router.back();
    else router.replace(to);
  };
}

/**
 * Celsius UI page header for the Staff app: title and a one-line
 * description, with a 44 px Back button on sub-pages.
 */
export function PageHeader({ title, description, backHref, right }: Props) {
  const goBack = useGoBack(backHref ?? "/home");
  return (
    <div className="mb-4 flex items-center gap-2 pt-5">
      {backHref && (
        <button
          type="button"
          onClick={goBack}
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-2 active:bg-sunken"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className={`truncate font-heading font-semibold text-text ${backHref ? "text-xl" : "text-[28px] leading-9"}`}>{title}</h1>
        {description && <p className="mt-0.5 text-[13px] text-text-3">{description}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}
