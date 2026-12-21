export const API_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  (process.env.NODE_ENV === "production" ? "https://you-tube2-0-vavh.onrender.com" : "http://localhost:5050")
).replace(/\/$/, "");

/** Uploaded images are stored as paths on the API server. */
export const assetUrl = (path?: string) => (path && /^\/(uploads|media)\//.test(path) ? `${API_URL}${path}` : path);

export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || API_URL;
