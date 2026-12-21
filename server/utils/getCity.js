import axios from "axios";

const PRIVATE = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(127|10)\.|::ffff:192\.168\.|f[cd])/i;

export const getCityFromIP = async (ip) => {
  // Local and private addresses have no location.
  if (!ip || PRIVATE.test(ip)) return "Unknown";
  try {
    const res = await axios.get(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { timeout: 3000 });
    return res.data.city || "Unknown";
  } catch {
    return "Unknown";
  }
};
