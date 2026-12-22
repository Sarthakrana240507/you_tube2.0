import http from "node:http";
import { getConfig } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { attachRealtime } from "./realtime/index.js";
import { logger } from "./utils/logger.js";
import { recoverProcessing, stopProcessing } from "./services/processing.js";
import { cleanupUploads } from "./services/videos.js";
import { announceQuietly } from "./services/notifications.js";

async function main() {
  const config = getConfig();
  if (!config.email) logger.warn("EMAIL_USER/EMAIL_PASS not set: e-mails are printed here (development) or disabled (production)");
  if (!config.hasStableJwtSecret) logger.warn("JWT_SECRET not set: using a temporary secret");
  if (!config.razorpay) logger.warn("Razorpay keys not set: real payments are disabled");

  await connectDB(config.dbUrl);

  await recoverProcessing();
  const tidy = () => cleanupUploads().catch((error) => logger.error("Cleanup failed", { error: error.message }));
  tidy();
  setInterval(tidy, 60 * 60 * 1000).unref();
  // Scheduled videos reach their time while nobody is looking, so subscribers are told by a timer.
  announceQuietly();
  setInterval(announceQuietly, 60 * 1000).unref();

  const server = http.createServer(createApp(config));
  const io = attachRealtime(server, config);

  server.on("error", (error) => {
    logger.error("Server could not start", { error: error.message });
    process.exit(1);
  });
  server.listen(config.port, () => logger.info("Server running", { port: config.port }));

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger.info("Shutting down", { signal });
    stopProcessing();
    setTimeout(() => process.exit(1), 10000).unref();
    // Closing Socket.IO also closes the HTTP server.
    io.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

process.on("unhandledRejection", (error) => logger.error("Unhandled rejection", { error: error?.stack || String(error) }));

main().catch((error) => {
  logger.error(error.message);
  process.exit(1);
});
