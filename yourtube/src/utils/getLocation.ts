import axios from "axios";

const KEY = "region";

/** Approximate region (state) from the visitor's IP address, or null. */
export async function getUserLocation(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const cached = sessionStorage.getItem(KEY);
  if (cached !== null) return cached || null;
  try {
    const res = await axios.get("https://ipapi.co/json/", { timeout: 3000 });
    const region: string = res.data?.region || "";
    sessionStorage.setItem(KEY, region);
    return region || null;
  } catch {
    return null;
  }
}
