import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "@/lib/AuthContext";
import { getAccessToken, refreshSession } from "@/lib/axiosinstance";
import { SOCKET_URL } from "@/lib/config";
import { useApi } from "@/lib/useApi";
import type { Channel } from "@/types";
import { Button } from "./ui/button";

function Friend({ id, onCall }: { id: string; onCall: () => void }) {
  const { data } = useApi<Channel>(`/users/${encodeURIComponent(id)}`);
  return (
    <Button variant="secondary" className="justify-start" onClick={onCall}>
      Call {data?.name || data?.channelname || "user"}
    </Button>
  );
}

export default function OnlineFriends() {
  const router = useRouter();
  const { user } = useAuth();
  const [friends, setFriends] = useState<string[]>([]);
  const userId = user?._id;

  useEffect(() => {
    if (!userId) return;
    // The server takes our identity from the token, never from a message.
    const socket = io(SOCKET_URL, { auth: (send) => send({ token: getAccessToken() }) });
    let renewed = false;
    socket.on("connect", () => {
      renewed = false;
      socket.emit("join-network");
    });
    socket.on("connect_error", (error) => {
      if (error.message !== "TOKEN_EXPIRED" || renewed) return;
      renewed = true;
      refreshSession().then(() => socket.connect()).catch(() => {});
    });
    socket.on("update-friends", setFriends);
    socket.on("disconnect", () => setFriends([]));
    return () => {
      socket.disconnect();
    };
  }, [userId]);

  if (!user) return null;

  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="mb-3 font-semibold">Online now</h2>
      {friends.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one else is online.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {friends.map((id) => (
            <Friend
              key={id}
              id={id}
              onCall={() => router.push({ pathname: "/watch/[id]", query: { id: router.query.id, call: "true", friend: id } })}
            />
          ))}
        </div>
      )}
    </section>
  );
}
