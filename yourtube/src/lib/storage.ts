import { useSyncExternalStore } from "react";

// localStorage as a React store: safe during server rendering and shared across tabs.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function writeStorage(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  listeners.forEach((listener) => listener());
}

export const useStorage = (key: string) =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null);

/** False during server rendering and the first client render, true afterwards. */
export const useHydrated = () =>
  useSyncExternalStore(subscribe, () => true, () => false);
