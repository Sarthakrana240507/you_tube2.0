import { useCallback, useState } from "react";

type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T;

/** A setting kept in this browser, such as the playback speed. Only for components that render after load. */
export function usePreference<T extends string | number | boolean>(key: string, initial: T) {
  type V = Widen<T>;
  const [value, setValue] = useState<V>(() => {
    if (typeof window === "undefined") return initial as V;
    try {
      const stored = window.localStorage.getItem(`yt:${key}`);
      return stored === null ? (initial as V) : (JSON.parse(stored) as V);
    } catch {
      return initial as V;
    }
  });

  const update = useCallback(
    (next: V) => {
      setValue(next);
      try {
        window.localStorage.setItem(`yt:${key}`, JSON.stringify(next));
      } catch {
        // Private browsing can refuse storage; the choice then lasts until the page is closed.
      }
    },
    [key]
  );

  return [value, update] as const;
}
