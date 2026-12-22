import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/AuthCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/AuthContext";
import api from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";
import { SOCIAL_SITES, type User } from "@/types";

/** Name, handle, description and links: what the channel page says about the channel. */
export default function ChannelInfoForm({ user }: { user: User }) {
  const { setUser } = useAuth();
  const [form, setForm] = useState({ channelname: user.channelname ?? "", username: user.username ?? "", description: user.description ?? "" });
  const [links, setLinks] = useState(user.socialLinks ?? {});

  const { submit, busy, error } = useSubmit(async () => {
    const { username, ...rest } = form;
    const { data } = await api.patch<User>("/users/me", { ...rest, ...(username ? { username } : {}), socialLinks: links });
    setUser(data);
    toast.success("Channel saved");
  });

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border p-4" aria-labelledby="info-heading">
      <h2 id="info-heading" className="font-semibold">Channel information</h2>
      <Field id="info-name" label="Channel name" value={form.channelname} maxLength={50} required onChange={(e) => setForm({ ...form, channelname: e.target.value })} />
      <div className="space-y-1">
        <Field id="info-handle" label="Handle" value={form.username} maxLength={30} autoComplete="off" onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
        <p className="text-xs text-muted-foreground">Shown as @{form.username || "handle"}. 3 to 30 letters, numbers or underscores.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="channel-about">Description</Label>
        <Textarea id="channel-about" rows={5} maxLength={1000} placeholder="Tell viewers about your channel..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Links</legend>
        {SOCIAL_SITES.map((site) => (
          <Field key={site} id={`info-${site}`} label={`${site[0].toUpperCase()}${site.slice(1)} link`} type="url" placeholder="https://" value={links[site] ?? ""} onChange={(e) => setLinks({ ...links, [site]: e.target.value })} />
        ))}
      </fieldset>
      <FormError message={error} />
      <Button type="submit" disabled={busy || !form.channelname.trim()}>{busy ? "Saving..." : "Save changes"}</Button>
    </form>
  );
}
