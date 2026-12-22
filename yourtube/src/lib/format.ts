/** Seconds as "45 s", "12 min" or "3.5 h". */
export const formatWatchTime = (seconds: number) =>
  seconds < 60 ? `${Math.round(seconds)} s` : seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;

/** 1234567 as "1.2M". */
export const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** The change from `before` to `now`: "+12%", "-5%", "New" when there was nothing before, or null when both are 0. */
export function change(now: number, before: number) {
  if (before === 0) return now === 0 ? null : "New";
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%`;
}
