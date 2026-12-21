import { useEffect, useRef } from "react";

/** Calls `refresh` every few seconds while something is still being processed. */
export function usePolling(active: boolean, refresh: () => void, interval = 3000) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => latest.current(), interval);
    return () => window.clearInterval(timer);
  }, [active, interval]);
}
