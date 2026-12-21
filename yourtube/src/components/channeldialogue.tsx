import { useRouter } from "next/router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import type { User } from "@/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

interface Props {
  isopen: boolean;
  onclose: () => void;
  mode: "create" | "edit";
  onSaved?: () => void;
}

// Mounted only while the dialog is open, so it always starts from current data.
function ChannelForm({ user, mode, onclose, onSaved }: { user: User } & Omit<Props, "isopen">) {
  const { setUser } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(user.channelname || user.name || "");
  const [description, setDescription] = useState(user.description || "");
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch<User>("/users/me", { channelname: name, description });
      setUser(data);
      onSaved?.();
      onclose();
      if (mode === "create") await router.push(`/channel/${user._id}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="channel-name">Channel name</Label>
        <Input id="channel-name" value={name} maxLength={50} required onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="channel-description">Channel description</Label>
        <Textarea
          id="channel-description"
          value={description}
          rows={4}
          maxLength={1000}
          placeholder="Tell viewers about your channel..."
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onclose}>Cancel</Button>
        <Button type="submit" disabled={saving || !name.trim()}>
          {saving ? "Saving..." : mode === "create" ? "Create channel" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function Channeldialogue({ isopen, ...props }: Props) {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <Dialog open={isopen} onOpenChange={(open) => !open && props.onclose()}>
      <DialogContent className="sm:max-w-md md:max-w-lg">
        <DialogHeader>
          <DialogTitle>{props.mode === "create" ? "Create your channel" : "Edit your channel"}</DialogTitle>
          <DialogDescription>Viewers see this name and description on your channel.</DialogDescription>
        </DialogHeader>
        <ChannelForm user={user} {...props} />
      </DialogContent>
    </Dialog>
  );
}
