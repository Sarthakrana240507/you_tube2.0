import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import { Button } from "./ui/button";

interface State {
  subscribed: boolean;
  subscribers: number;
}

interface Props {
  channelId: string;
  /** Shows "12 subscribers" before the button. */
  showCount?: boolean;
  /** Called with the new total after a change, so that other parts of the page can follow. */
  onChange?: (subscribers: number) => void;
}

export default function SubscribeButton({ channelId, showCount, onChange }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const { data, setData } = useApi<State>(`/subscriptions/${channelId}`);
  const [busy, setBusy] = useState(false);
  const own = user?._id === channelId;

  const toggle = async () => {
    if (!user) {
      toast.info("Sign in to subscribe", {
        action: { label: "Sign in", onClick: () => router.push(`/login?next=${encodeURIComponent(router.asPath)}`) },
      });
      return;
    }
    setBusy(true);
    try {
      const request = data?.subscribed ? api.delete<State> : api.put<State>;
      const { data: next } = await request(`/subscriptions/${channelId}`);
      setData(() => next);
      onChange?.(next.subscribers);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      {showCount && data && (
        <span className="text-xs text-muted-foreground">
          {data.subscribers.toLocaleString()} {data.subscribers === 1 ? "subscriber" : "subscribers"}
        </span>
      )}
      {!own && (
        <Button size="sm" variant={data?.subscribed ? "secondary" : "default"} disabled={busy || !data} aria-pressed={Boolean(data?.subscribed)} onClick={toggle}>
          {data?.subscribed ? "Subscribed" : "Subscribe"}
        </Button>
      )}
    </div>
  );
}
