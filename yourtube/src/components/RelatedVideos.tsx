import type { Video } from "@/types";
import VideoMenu from "./VideoMenu";
import VideoRow from "./VideoRow";

export default function RelatedVideos({ videos }: { videos: Video[] }) {
  return (
    <div className="space-y-3">
      {videos.map((video) => (
        <VideoRow key={video._id} video={video} compact action={<VideoMenu video={video} />} />
      ))}
    </div>
  );
}
