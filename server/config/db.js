import mongoose from "mongoose";
import { logger } from "../utils/logger.js";

let listenersAttached = false;

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
  mongoose.connection.on("error", (error) => logger.error("MongoDB error", { error: error.message }));
}

export async function connectDB(url, { retries = 5, delayMs = 2000 } = {}) {
  attachListeners();
  for (let attempt = 1; ; attempt += 1) {
    try {
      await mongoose.connect(url, { serverSelectionTimeoutMS: 10000 });
      logger.info("MongoDB connected", { database: mongoose.connection.name });
      return mongoose.connection;
    } catch (error) {
      logger.error("MongoDB connection failed", { attempt, error: error.message });
      if (attempt >= retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

export const disconnectDB = () => mongoose.disconnect();
export const isDbReady = () => mongoose.connection.readyState === 1;
