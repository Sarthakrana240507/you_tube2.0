import { History } from "lucide-react";
import api from "@/lib/axiosinstance";
import LibraryList from "./LibraryList";

export default function HistoryContent() {
  return (
    <LibraryList
      url="/history"
      icon={History}
      emptyTitle="No watch history yet"
      emptyText="Videos you watch will appear here."
      addedLabel="Watched"
      removeLabel="Remove from watch history"
      remove={(entry) => api.delete(`/history/${entry._id}`)}
    />
  );
}
