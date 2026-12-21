import { logger } from "../utils/logger.js";

export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const media = req.originalUrl.startsWith("/media/");
    // A video is fetched in many small pieces; only failures are worth a line.
    if (media && res.statusCode < 400) return;
    logger.info("request", {
      method: req.method,
      // Query strings are left out so search terms and ids are not logged.
      // The signed part of a media address is a key, so it is not logged.
      path: req.originalUrl.split("?")[0].replace(/^\/media\/[^/]+/, "/media/-"),
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
    });
  });
  next();
}
