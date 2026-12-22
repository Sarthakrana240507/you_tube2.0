import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { LANGUAGES } from "@/lib/languages";
import { useApi } from "@/lib/useApi";
import type { Caption } from "@/types";
import { ErrorState, Spinner } from "./states";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { selectStyle } from "./VideoUploader";

/** Subtitle tracks of one video: add a .vtt or .srt file, remove what is no longer wanted. */
export default function CaptionManager({ videoId }: { videoId: string }) {
  const { data, error, loading, reload, setData } = useApi<Caption[]>(`/videos/${videoId}/captions`);
  const [language, setLanguage] = useState("en");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const add = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return toast.info("Choose a .vtt or .srt file first");
    const body = new FormData();
    body.append("language", language);
    if (label.trim()) body.append("label", label.trim());
    body.append("file", file);
    setBusy(true);
    try {
      const { data: track } = await api.post<Caption>(`/videos/${videoId}/captions`, body);
      setData((list) => [...list, track]);
      setLabel("");
      if (fileRef.current) fileRef.current.value = "";
      toast.success("Subtitles added");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (track: Caption) => {
    if (!window.confirm(`Remove the ${track.label} subtitles?`)) return;
    try {
      await api.delete(`/videos/${videoId}/captions/${track._id}`);
      setData((list) => list.filter((t) => t._id !== track._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner label="Loading subtitles" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      {data?.length ? (
        <ul className="divide-y rounded-lg border">
          {data.map((track) => (
            <li key={track._id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span>{track.label} <span className="text-muted-foreground">({track.language})</span></span>
              <Button variant="ghost" size="icon" aria-label={`Remove ${track.label} subtitles`} onClick={() => remove(track)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No subtitles yet.</p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="caption-language">Language</Label>
          <select id="caption-language" className={selectStyle} value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="caption-label">Name shown (optional)</Label>
          <Input id="caption-label" className="mt-1" maxLength={40} placeholder="English" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="caption-file">Subtitle file (.vtt or .srt, up to 300 KB)</Label>
          <Input id="caption-file" ref={fileRef} type="file" accept=".vtt,.srt,text/vtt" className="mt-1" />
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={add}>{busy ? "Adding..." : "Add subtitles"}</Button>
    </div>
  );
}
