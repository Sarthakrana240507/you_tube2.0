import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io } from "socket.io-client";
import { toast } from "sonner";
import type { AppNotification } from "@/types";
import { useAuth } from "./AuthContext";
import api, { getAccessToken, refreshSession } from "./axiosinstance";
import { SOCKET_URL } from "./config";
import { describeNotification } from "./notifications";

interface Value {
  unread: number;
  /** Changes whenever a notification arrives, so open lists know to load again. */
  arrivals: number;
  setUnread: (count: number | ((count: number) => number)) => void;
}

const Context = createContext<Value>({ unread: 0, arrivals: 0, setUnread: () => {} });
export const useNotifications = () => useContext(Context);

/** Keeps the unread count and listens for new notifications while someone is signed in. */
export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?._id;
  const [unread, setUnread] = useState(0);
  const [arrivals, setArrivals] = useState(0);
  const shown = useRef(new Set<string>());

  const count = useCallback(() => {
    api
      .get<{ unread: number }>("/notifications/unread-count")
      .then(({ data }) => setUnread(data.unread))
      .catch((error) => console.warn("Could not load notifications:", error?.message));
  }, []);

  useEffect(() => {
    if (!userId) return;
    count();
    // The server takes our identity from the token, never from a message.
    const socket = io(SOCKET_URL, { auth: (send) => send({ token: getAccessToken() }) });
    let renewed = false;
    socket.on("connect", () => {
      renewed = false;
      // Anything that arrived while we were not connected.
      count();
    });
    socket.on("connect_error", (error) => {
      if (error.message !== "TOKEN_EXPIRED" || renewed) return;
      renewed = true;
      refreshSession().then(() => socket.connect()).catch(() => {});
    });
    socket.on("notification", (n: AppNotification) => {
      if (shown.current.has(n._id)) return;
      shown.current.add(n._id);
      setUnread((c) => c + 1);
      setArrivals((c) => c + 1);
      toast(describeNotification(n).text, { duration: 5000 });
    });
    return () => {
      socket.disconnect();
    };
  }, [userId, count]);

  const value = useMemo(() => ({ unread: userId ? unread : 0, arrivals, setUnread }), [userId, unread, arrivals]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
