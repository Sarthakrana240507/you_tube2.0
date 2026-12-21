import { logger } from "../utils/logger.js";

export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    logger.info("request", {
      method: req.method,
      // Query strings are left out so search terms and ids are not logged.
      path: req.originalUrl.split("?")[0],
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
    });
  });
  next();
}
