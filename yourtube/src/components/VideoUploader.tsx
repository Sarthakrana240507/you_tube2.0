import axios from "axios";
import { FileVideo, Upload, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Progress } from "./ui/progress";

const TYPES = ["video/mp4", "video/webm"];
const MAX_MB = 100;

export default function VideoUploader({ onUploaded }: { onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploading = progress !== null;

  const choose = (chosen?: File) => {
    if (!chosen) return;
    if (!TYPES.includes(chosen.type)) return toast.error("Please choose an MP4 or WebM video.");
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
    setFile(null);
    setTitle("");
    setProgress(null);
    setFailure("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const cancel = () => {
    if (uploading) abortRef.current?.abort();
    else reset();
  };

  const upload = async () => {
    if (!file || !title.trim()) return;
    const form = new FormData();
    form.append("file", file);
    form.append("videotitle", title.trim());

    abortRef.current = new AbortController();
    setFailure("");
    setProgress(0);
    try {
      await api.post("/videos", form, {
        timeout: 0,
        signal: abortRef.current.signal,
        onUploadProgress: (event) => {
          if (event.total) setProgress(Math.round((event.loaded * 100) / event.total));
        },
      });
      toast.success("Video uploaded");
      reset();
      onUploaded();
    } catch (error) {
      setProgress(null);
      if (axios.isCancel(error)) toast.info("Upload cancelled");
      else setFailure(errorMessage(error));
    }
  };

  return (
    <section className="rounded-lg border bg-card p-4 sm:p-6">
      <h2 className="mb-4 text-xl font-semibold">Upload a video</h2>
      <input
        ref={inputRef}
        type="file"
        aria-label="Video file"
        className="hidden"
        accept={TYPES.join(",")}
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
          <span className="mt-2 block text-xs text-muted-foreground">MP4 or WebM, up to {MAX_MB}MB</span>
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
              <Button variant="ghost" size="icon" aria-label="Remove file" onClick={reset}>
                <X className="h-5 w-5" />
              </Button>
            )}
          </div>
          <div>
            <Label htmlFor="video-title">Title (required)</Label>
            <Input id="video-title" className="mt-1" value={title} maxLength={150} disabled={uploading} onChange={(e) => setTitle(e.target.value)} />
          </div>
          {uploading && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>{progress < 100 ? "Uploading..." : "Finishing..."}</span>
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
