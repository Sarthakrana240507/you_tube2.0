import express from "express";
import cors from "cors";
import { isDbReady } from "./config/db.js";
import { createUpload } from "./filehelper/upload.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { requireDb } from "./middleware/requireDb.js";
import { createRouter } from "./routes/index.js";
import { createGoogleVerifier } from "./services/google.js";

export function createApp(config, { verifyGoogleToken = createGoogleVerifier(config.firebaseProjectId) } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(requestLogger);
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  app.use(
    "/uploads",
    express.static(config.uploadDir, {
      index: false,
      setHeaders: (res) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (res.req.query.download) res.setHeader("Content-Disposition", "attachment");
      },
    })
  );

  const health = (req, res) => {
    const up = isDbReady();
    res.status(up ? 200 : 503).json({
      success: up,
      data: { status: up ? "ok" : "degraded", database: up ? "connected" : "disconnected", uptime: Math.round(process.uptime()) },
    });
  };
  app.get("/", health);
  app.get("/api/health", health);

  app.use("/api", requireDb, createRouter({ config, upload: createUpload(config), verifyGoogleToken }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
