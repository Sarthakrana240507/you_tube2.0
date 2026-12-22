import { Server } from "socket.io";
import { authenticate } from "../services/sessions.js";
import { setRealtime } from "./notify.js";

/** Socket.IO on the same server and port as the API. Only signed-in users may connect. */
export function attachRealtime(httpServer, { corsOrigins }) {
  const io = new Server(httpServer, { cors: { origin: corsOrigins } });
  setRealtime(io);
  const online = new Map(); // socket id -> verified user id

  const broadcastPresence = () => {
    const everyone = [...new Set(online.values())];
    for (const [socketId, userId] of online) {
      io.to(socketId).emit("update-friends", everyone.filter((id) => id !== userId));
    }
  };

  io.use(async (socket, next) => {
    try {
      const { user } = await authenticate(socket.handshake.auth?.token);
      socket.data.userId = String(user._id);
      next();
    } catch (error) {
      next(new Error(error.code || "UNAUTHENTICATED"));
    }
  });

  io.on("connection", (socket) => {
    // Personal messages, such as notifications, go to this room.
    socket.join(`user:${socket.data.userId}`);
    socket.on("join-network", () => {
      online.set(socket.id, socket.data.userId);
      broadcastPresence();
    });

    socket.on("disconnect", () => {
      if (online.delete(socket.id)) broadcastPresence();
    });
  });

  return io;
}
