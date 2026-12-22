import type { NextRouter } from "next/router";

let previous: string | null = null;

/** Remembers the page someone came from. Call once, from the app. */
export function trackNavigation(router: NextRouter) {
  const remember = () => {
    previous = router.asPath.split("?")[0];
  };
  router.events.on("routeChangeStart", remember);
  return () => router.events.off("routeChangeStart", remember);
}

export type WatchSource = "home" | "search" | "subscriptions" | "related" | "channel" | "library" | "external" | "direct";

/** Where the person came from when they opened a video, in the creator's analytics terms. */
export function watchSource(): WatchSource {
  if (previous === null) {
    // The first page of the visit: a link from another site, or typed in.
    try {
      return document.referrer && new URL(document.referrer).origin !== window.location.origin ? "external" : "direct";
    } catch {
      return "direct";
    }
  }
  if (previous === "/" || previous === "/explore") return "home";
  if (previous.startsWith("/search")) return "search";
  if (previous.startsWith("/subscriptions")) return "subscriptions";
  if (previous.startsWith("/watch/")) return "related";
  if (previous.startsWith("/channel/")) return "channel";
  if (/^\/(history|liked|playlists|watch-later|downloads)/.test(previous)) return "library";
  return "direct";
}
