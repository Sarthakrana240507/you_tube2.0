import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/AuthCard";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/AuthContext";
import api, { errorMessage } from "@/lib/axiosinstance";
import { assetUrl } from "@/lib/config";
import { useSubmit } from "@/lib/useSubmit";
import { SOCIAL_SITES, type User } from "@/types";

export default function ProfileForm({ user }: { user: User }) {
  const { setUser } = useAuth();
  const picker = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    name: user.name ?? "",
    username: user.username ?? "",
    channelname: user.channelname ?? "",
    description: user.description ?? "",
  });
  const [links, setLinks] = useState(user.socialLinks ?? {});
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const { submit, busy, error } = useSubmit(async () => {
    const { channelname, ...rest } = form;
    // A channel is created by giving it a name; an empty name leaves it uncreated.
    const { data } = await api.patch<User>("/users/me", { ...rest, ...(channelname.trim() ? { channelname } : {}), socialLinks: links });
    setUser(data);
    toast.success("Profile saved");
  });

  const uploadPicture = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return toast.error("The picture must be smaller than 2MB.");
    const body = new FormData();
    body.append("image", file);
    try {
      const { data } = await api.post<User>("/users/me/avatar", body);
      setUser(data);
      toast.success("Profile picture updated");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <section aria-labelledby="profile-heading" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      <h2 id="profile-heading" className="text-lg font-semibold">Profile</h2>
      <div className="flex items-center gap-4">
        <Avatar className="h-20 w-20">
          <AvatarImage src={assetUrl(user.image)} alt="Your profile picture" />
          <AvatarFallback className="text-2xl">{user.name?.[0] || "U"}</AvatarFallback>
        </Avatar>
        <input ref={picker} type="file" aria-label="Profile picture file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={uploadPicture} />
        <Button variant="outline" onClick={() => picker.current?.click()}>Change picture</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {user.email} • Joined {user.joinedon ? new Date(user.joinedon).toLocaleDateString() : "recently"}
      </p>

      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Full name" required maxLength={100} value={form.name} onChange={set("name")} />
          <Field id="username" label="Username" required pattern="[A-Za-z0-9_]{3,30}" title="3 to 30 letters, numbers or underscores" value={form.username} onChange={set("username")} />
        </div>
        <Field id="channelname" label="Channel name" maxLength={50} value={form.channelname} onChange={set("channelname")} />
        <div className="space-y-1">
          <Label htmlFor="about">Channel description</Label>
          <Textarea id="about" rows={3} maxLength={1000} value={form.description} onChange={set("description")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {SOCIAL_SITES.map((site) => (
            <Field key={site} id={site} label={`${site[0].toUpperCase()}${site.slice(1)} link`} type="url" placeholder="https://" maxLength={300} value={links[site] ?? ""} onChange={(e) => setLinks({ ...links, [site]: e.target.value })} />
          ))}
        </div>
        <FormError message={error} />
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save profile"}</Button>
      </form>
    </section>
  );
}
