// Where Back goes (ported from Gosamē's Staff app, 18 Dec 2026, "seamless like Gosamē": Back always went to a fixed
// parent, so Today › Leave › Back landed on Shifts, not Today). One rule for every Back (components/page-header.tsx):
//
//   1. the screen before this one, when it is one of the app's own: the browser's back, so Today › Leave › Back is Today
//      (scroll kept)
//   2. else where the link said it came from (`?from=/home`): a screen opened cold, from a notification or a reload
//   3. else the screen's own fallback (its tab, or the list it belongs to)
//
// "One of the app's own" is told by where this page was first loaded: a page opened cold (a notification, a link, the
// Home Screen) is the first one, so the browser's back would leave the app or do nothing. A screen
// changing its own date keeps its path, so it stays the first one too. Pure, for the tests and the button.

/** `from` in a query string, when it is a path in this app ("/home"), else null (never another site). */
export function fromParam(search: string): string | null {
  let v: string | null = null;
  try { v = new URLSearchParams(search).get("from"); } catch { return null; }
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.includes("\\") || /\s/.test(v) || /^\/[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  return v;
}

/** Whether the screen before this one is in the app: this document was first loaded on another path. */
export function hasInAppHistory(i: { historyLength: number; landingPath: string | null; path: string }): boolean {
  if (i.historyLength <= 1) return false;
  // no way to tell where the page was first loaded: trust the history, as before
  if (i.landingPath === null) return true;
  return i.landingPath !== i.path;
}

/** "history" for the browser's back, else the path to go to. */
export function backTarget(i: { inApp: boolean; from: string | null; fallback: string }): "history" | string {
  if (i.inApp) return "history";
  return i.from ?? i.fallback;
}

/** A link that says where it came from, so Back returns there even when the screen is reloaded: withFrom("/hr/leave", "/home"). */
export function withFrom(href: string, from: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(from)}`;
}

/** A flow of screens passes its `from` on: "&from=%2Fdecide", or "" when it has none. */
export function fromQuery(search: string): string {
  const from = fromParam(search);
  return from ? `&from=${encodeURIComponent(from)}` : "";
}
