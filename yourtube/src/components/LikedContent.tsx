import { ThumbsUp } from "lucide-react";
import api from "@/lib/axiosinstance";
import LibraryList from "./LibraryList";

export default function LikedContent() {
  return (
    <LibraryList
      url="/reactions/liked"
      icon={ThumbsUp}
      emptyTitle="No liked videos yet"
      emptyText="Videos you like will appear here."
      addedLabel="Liked"
      removeLabel="Remove from liked videos"
      // Every listed video is liked, so toggling removes the like.
      remove={(entry) => api.post(`/reactions/${entry.videoid._id}/like`)}
    />
  );
}
