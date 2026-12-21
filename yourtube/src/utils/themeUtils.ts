export const SOUTH_STATES = [
  "tamil nadu",
  "kerala",
  "karnataka",
  "andhra pradesh",
  "andhra",
  "telangana",
  "telungana",
];

export const isSouthState = (state: string | null) =>
  Boolean(state && SOUTH_STATES.includes(state.toLowerCase()));

/** Light between 10:00 and 12:00 in the southern states, dark otherwise. */
export function getTheme(state: string | null, hour: number): "light" | "dark" {
  return isSouthState(state) && hour >= 10 && hour < 12 ? "light" : "dark";
}
