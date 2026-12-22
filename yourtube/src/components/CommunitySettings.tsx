import { EyeOff } from "lucide-react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { assetUrl } from "@/lib/config";
import { useApi } from "@/lib/useApi";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";

interface Settings {
  commentsOnByDefault: boolean;
  blocked: { _id: string; name: string; image?: string }[];
}

/** How comments work on this channel: the default for new videos, and the people who are hidden. */
export default function CommunitySettings() {
  const { data, error, loading, setData } = useApi<Settings>("/community");

  const setDefault = async (value: boolean) => {
    setData((s) => ({ ...s, commentsOnByDefault: value }));
    try {
      await api.patch("/community", { commentsOnByDefault: value });
    } catch (err) {
      setData((s) => ({ ...s, commentsOnByDefault: !value }));
      toast.error(errorMessage(err));
    }
  };

  const unhide = async (id: string) => {
    try {
      await api.delete(`/community/hidden/${id}`);
      setData((s) => ({ ...s, blocked: s.blocked.filter((p) => p._id !== id) }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return null;
  if (error || !data) return <p role="alert" className="text-sm text-red-500">{error ?? "Community settings unavailable"}</p>;

  return (
    <section aria-labelledby="community-heading" className="space-y-3 rounded-lg border p-4">
      <h2 id="community-heading" className="font-semibold">Community</h2>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={data.commentsOnByDefault} onChange={(e) => setDefault(e.target.checked)} />
        Allow comments on new videos (you can still change it for each video)
      </label>
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><EyeOff className="h-4 w-4" /> Hidden users</h3>
        {data.blocked.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one is hidden. Use “Hide user from channel” in the menu of a comment on one of your videos.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {data.blocked.map((person) => (
              <li key={person._id} className="flex items-center gap-3 p-2">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={assetUrl(person.image)} alt="" />
                  <AvatarFallback>{person.name[0]}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                <Button size="sm" variant="secondary" aria-label={`Unhide ${person.name}`} onClick={() => unhide(person._id)}>Unhide</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
