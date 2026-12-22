import { History, Pause, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import LibraryList from "./LibraryList";
import { Button } from "./ui/button";

export default function HistoryContent() {
  const settings = useApi<{ paused: boolean }>("/history/settings");
  // Starting the list again after it has been cleared.
  const [version, setVersion] = useState(0);
  const paused = settings.data?.paused ?? false;

  const setPaused = async (value: boolean) => {
    try {
      await api.put("/history/settings", { paused: value });
      settings.setData(() => ({ paused: value }));
      toast.success(value ? "Watch history is paused" : "Watch history is on");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const clear = async () => {
    if (!window.confirm("Clear your whole watch history? This cannot be undone.")) return;
    try {
      await api.delete("/history");
      setVersion((n) => n + 1);
      toast.success("Watch history cleared");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" disabled={settings.loading} onClick={() => setPaused(!paused)}>
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} {paused ? "Resume watch history" : "Pause watch history"}
        </Button>
        <Button variant="secondary" size="sm" onClick={clear}>
          <Trash2 className="h-4 w-4" /> Clear all watch history
        </Button>
      </div>
      {paused && (
        <p role="status" className="rounded-lg bg-secondary p-3 text-sm">
          Watch history is paused. New videos are not added, and you will not be offered to continue where you stopped.
        </p>
      )}
      <LibraryList
        key={version}
        url="/history"
        icon={History}
        emptyTitle="No watch history yet"
        emptyText="Videos you watch will appear here."
        addedLabel="Watched"
        removeLabel="Remove from watch history"
        remove={(entry) => api.delete(`/history/${entry._id}`)}
      />
    </div>
  );
}
