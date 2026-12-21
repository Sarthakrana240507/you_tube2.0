import { useRef, useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { CATEGORIES } from "@/lib/categories";
import { LANGUAGES } from "@/lib/languages";
import { useSubmit } from "@/lib/useSubmit";
import type { StudioVideo } from "@/types";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { selectStyle } from "./VideoUploader";
import { StudioThumbnail } from "./VideoStatus";

/** An ISO time as the value of a datetime-local input, in the viewer's own time zone. */
const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const initialStatus = (video: StudioVideo) => {
  // A scheduled video whose time has passed is simply published.
  if (video.status === "scheduled" && video.publishAt && new Date(video.publishAt) <= new Date()) return "published";
  return video.status ?? "published";
};

export default function VideoEditForm({ video, onSaved }: { video: StudioVideo; onSaved: (video: StudioVideo) => void }) {
  const [form, setForm] = useState({
    videotitle: video.videotitle ?? video.title ?? "",
    description: video.description ?? "",
    category: video.category ?? "other",
    tags: (video.tags ?? []).join(", "),
    visibility: video.visibility ?? "public",
    status: initialStatus(video),
    publishAt: toLocalInput(video.publishAt),
    audience: video.audience ?? "everyone",
    language: video.language ?? "",
    license: video.license ?? "standard",
    commentsEnabled: video.commentsEnabled !== false,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const { submit, busy, error } = useSubmit(async () => {
    const { tags, publishAt, ...rest } = form;
    if (form.status === "scheduled" && !publishAt) throw new Error("Choose when to publish");
    const { data } = await api.patch<StudioVideo>(`/videos/${video._id}`, {
      ...rest,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      ...(form.status === "scheduled" ? { publishAt: new Date(publishAt).toISOString() } : {}),
    });
    onSaved(data);
    toast.success("Changes saved");
  });

  const thumbnail = async (request: () => Promise<{ data: StudioVideo }>) => {
    try {
      const { data } = await request();
      onSaved(data);
      toast.success("Thumbnail updated");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const upload = (image?: File) => {
    if (!image) return;
    const body = new FormData();
    body.append("image", image);
    thumbnail(() => api.post<StudioVideo>(`/videos/${video._id}/thumbnail`, body));
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <StudioThumbnail video={video} className="w-48" />
        <div className="space-y-2">
          <input ref={fileRef} type="file" aria-label="Thumbnail image" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Upload thumbnail</Button>
          {video.customThumbnail && (
            <Button type="button" variant="ghost" size="sm" className="ml-2" onClick={() => thumbnail(() => api.delete<StudioVideo>(`/videos/${video._id}/thumbnail`))}>
              Use automatic one
            </Button>
          )}
          <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 2 MB</p>
        </div>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="edit-title">Title</Label>
          <Input id="edit-title" className="mt-1" value={form.videotitle} maxLength={150} required onChange={(e) => set("videotitle", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="edit-description">Description</Label>
          <Textarea id="edit-description" className="mt-1" rows={5} maxLength={5000} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="edit-tags">Tags (separate with commas, up to 15)</Label>
          <Input id="edit-tags" className="mt-1" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="edit-status">Publication</Label>
            <select id="edit-status" className={selectStyle} value={form.status} onChange={(e) => set("status", e.target.value as typeof form.status)}>
              <option value="draft">Draft (only you)</option>
              <option value="published">Published</option>
              <option value="scheduled">Scheduled</option>
            </select>
          </div>
          <div>
            <Label htmlFor="edit-visibility">Visibility</Label>
            <select id="edit-visibility" className={selectStyle} value={form.visibility} onChange={(e) => set("visibility", e.target.value as typeof form.visibility)}>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted (link only)</option>
              <option value="private">Private (only you)</option>
            </select>
          </div>
          {form.status === "scheduled" && (
            <div>
              <Label htmlFor="edit-publish-at">Publish at</Label>
              <Input id="edit-publish-at" type="datetime-local" className="mt-1" value={form.publishAt} onChange={(e) => set("publishAt", e.target.value)} />
            </div>
          )}
          <div>
            <Label htmlFor="edit-category">Category</Label>
            <select id="edit-category" className={selectStyle} value={form.category} onChange={(e) => set("category", e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="edit-audience">Audience</Label>
            <select id="edit-audience" className={selectStyle} value={form.audience} onChange={(e) => set("audience", e.target.value as typeof form.audience)}>
              <option value="everyone">Everyone</option>
              <option value="kids">Made for kids</option>
              <option value="adult">18+ (sign-in needed)</option>
            </select>
          </div>
          <div>
            <Label htmlFor="edit-language">Language</Label>
            <select id="edit-language" className={selectStyle} value={form.language} onChange={(e) => set("language", e.target.value)}>
              <option value="">Not set</option>
              {LANGUAGES.map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="edit-license">Licence</Label>
            <select id="edit-license" className={selectStyle} value={form.license} onChange={(e) => set("license", e.target.value as typeof form.license)}>
              <option value="standard">Standard</option>
              <option value="cc-by">Creative Commons Attribution</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.commentsEnabled} onChange={(e) => set("commentsEnabled", e.target.checked)} />
          Allow comments
        </label>

        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <Button type="submit" disabled={busy || !form.videotitle.trim()}>{busy ? "Saving..." : "Save changes"}</Button>
      </form>
    </div>
  );
}
