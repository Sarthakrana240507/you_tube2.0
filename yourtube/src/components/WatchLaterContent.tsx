import { Clock } from "lucide-react";
import api from "@/lib/axiosinstance";
import LibraryList from "./LibraryList";

export default function WatchLaterContent() {
  return (
    <LibraryList
      url="/watch-later"
      icon={Clock}
      emptyTitle="No videos saved"
      emptyText="Videos you save for later will appear here."
      addedLabel="Added"
      removeLabel="Remove from Watch later"
      remove={(entry) => api.post(`/watch-later/${entry.videoid._id}`)}
    />
  );
}
