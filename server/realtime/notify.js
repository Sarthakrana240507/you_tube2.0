// Lets the rest of the server push messages to a signed-in person's open pages.
let io = null;

export const setRealtime = (server) => {
  io = server;
};

/** Does nothing when nobody is connected (or in tests without a socket server). */
export const emitToUser = (userId, event, payload) => {
  io?.to(`user:${userId}`).emit(event, payload);
};
