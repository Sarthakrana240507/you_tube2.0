// Runs a real MongoDB server for local development, without installing MongoDB.
// Data is kept in server/.data between runs. Stop with Ctrl+C.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const inUse = await new Promise((resolve) => {
  const socket = net.connect(27017, "127.0.0.1", () => resolve(true));
  socket.on("error", () => resolve(false));
  socket.on("connect", () => socket.end());
});
if (inUse) {
  console.log("Something is already listening on port 27017, so no second database was started.");
  console.log("If it is MongoDB, use DB_URL=mongodb://127.0.0.1:27017/yourtube");
  process.exit(0);
}

const dbPath = path.join(fileURLToPath(new URL("..", import.meta.url)), ".data", "db");
fs.mkdirSync(dbPath, { recursive: true });

const mongo = await MongoMemoryServer.create({
  instance: { port: 27017, portGeneration: false, ip: "127.0.0.1", dbPath, storageEngine: "wiredTiger" },
});
console.log(`MongoDB ready. Use DB_URL=${mongo.getUri()}yourtube`);

const stop = async () => {
  await mongo.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
