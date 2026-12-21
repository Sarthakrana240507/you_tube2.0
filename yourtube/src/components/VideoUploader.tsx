import axios from "axios";
import { FileVideo, Upload, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/axiosinstance";
import { CATEGORIES } from "@/lib/categories";
import { createUploader } from "@/lib/upload";
import type { Video } from "@/types";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Progress } from "./ui/progress";
import { Textarea } from "./ui/textarea";

const EXTENSIONS = [".mp4", ".webm", ".mov", ".mkv"];
const MAX_MB = 100;
export const selectStyle = "mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm";

export default function VideoUploader({ onUploaded }: { onUploaded: (video: Video) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("other");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [when, setWhen] = useState("publish");
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const uploader = useRef<ReturnType<typeof createUploader> | null>(null);
  const uploading = progress !== null;

  const choose = (chosen?: File) => {
    if (!chosen) return;
    if (!EXTENSIONS.some((ext) => chosen.name.toLowerCase().endsWith(ext))) return toast.error("Please choose an MP4, WebM, MOV or MKV video.");
    if (chosen.size > MAX_MB * 1024 * 1024) return toast.error(`File size exceeds the ${MAX_MB}MB limit.`);
    setFile(chosen);
    setFailure("");
    setTitle((current) => current || chosen.name.replace(/\.[^.]+$/, "").slice(0, 150));
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    choose(e.dataTransfer.files[0]);
  };

  const reset = () => {
    uploader.current = null;
    setFile(null);
    setTitle("");
    setCategory("other");
    setDescription("");
    setProgress(null);
    setFailure("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const cancel = () => {
    const open = uploader.current;
    // Unused uploads expire on the server anyway, so a failed removal is only logged.
    open?.cancel().catch((error) => console.warn("Upload not removed yet:", errorMessage(error)));
    if (uploading) toast.info("Upload cancelled");
    reset();
  };

  const upload = async () => {
    if (!file || !title.trim()) return;
    uploader.current ??= createUploader(file, {
      videotitle: title.trim(),
      description: description.trim(),
      category,
      visibility,
      publish: when === "publish",
    });
    const current = uploader.current;
    setFailure("");
    setProgress(0);
    try {
      const video = await current.send(setProgress);
      toast.success("Video uploaded. It will be ready after processing.");
      reset();
      onUploaded(video);
    } catch (error) {
      if (axios.isCancel(error)) return;
      setProgress(null);
      setFailure(errorMessage(error));
    }
  };

  // Details are fixed once the upload has been announced; Cancel starts over.
  const locked = uploading || Boolean(failure);

  return (
    <section className="rounded-lg border bg-card p-4 sm:p-6">
      <h2 className="mb-4 text-xl font-semibold">Upload a video</h2>
      <input
        ref={inputRef}
        type="file"
        aria-label="Video file"
        className="hidden"
        accept={EXTENSIONS.join(",")}
        onChange={(e) => choose(e.target.files?.[0])}
      />
      {!file ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={drop}
          className="w-full rounded-lg border-2 border-dashed p-8 text-center transition-colors hover:bg-secondary"
        >
          <Upload className="mx-auto mb-2 h-10 w-10 text-muted-foreground" />
          <span className="block font-medium">Drag and drop a video, or click to choose</span>
          <span className="mt-2 block text-xs text-muted-foreground">MP4, WebM, MOV or MKV, up to {MAX_MB}MB</span>
        </button>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <FileVideo className="h-6 w-6 shrink-0 text-blue-500" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{file.name}</p>
              <p className="text-sm text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
            </div>
            {!uploading && (
              <Button variant="ghost" size="icon" aria-label="Remove file" onClick={cancel}>
                <X className="h-5 w-5" />
              </Button>
            )}
          </div>
          <div>
            <Label htmlFor="video-title">Title (required)</Label>
            <Input id="video-title" className="mt-1" value={title} maxLength={150} disabled={locked} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="video-description">Description (optional)</Label>
            <Textarea id="video-description" className="mt-1" rows={3} maxLength={5000} disabled={locked} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="video-category">Category</Label>
              <select id="video-category" value={category} disabled={locked} onChange={(e) => setCategory(e.target.value)} className={selectStyle}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="video-visibility">Visibility</Label>
              <select id="video-visibility" value={visibility} disabled={locked} onChange={(e) => setVisibility(e.target.value)} className={selectStyle}>
                <option value="public">Public</option>
                <option value="unlisted">Unlisted (link only)</option>
                <option value="private">Private (only you)</option>
              </select>
            </div>
            <div>
              <Label htmlFor="video-when">After processing</Label>
              <select id="video-when" value={when} disabled={locked} onChange={(e) => setWhen(e.target.value)} className={selectStyle}>
                <option value="publish">Publish</option>
                <option value="draft">Keep as draft</option>
              </select>
            </div>
          </div>
          {uploading && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>{progress < 100 ? "Uploading..." : "Checking the file..."}</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>
          )}
          {failure && <p role="alert" className="text-sm text-red-500">{failure}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={cancel}>Cancel</Button>
            <Button onClick={upload} disabled={uploading || !title.trim()}>
              {uploading ? "Uploading..." : failure ? "Retry" : "Upload"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
