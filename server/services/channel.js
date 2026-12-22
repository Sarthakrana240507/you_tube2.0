// What a channel page shows besides the profile: how many videos it has, how often they were watched,
// and which tabs have anything to show.
import Playlist from "../models/Playlist.js";
import PlaylistItem from "../models/PlaylistItem.js";
import Video from "../models/Video.js";
import { listedFilter } from "./access.js";

/** Tabs that need content other than videos. Each is switched on by the phase that adds that content. */
const OTHER_TABS = { shorts: false, live: false, community: false };

export async function channelFacts(user, viewer) {
  const owned = { $or: [{ userId: user._id }, { uploader: String(user._id) }] };
  const [totals] = await Video.aggregate([
    { $match: { $and: [owned, listedFilter({ viewer })] } },
    { $group: { _id: null, videoCount: { $sum: 1 }, totalViews: { $sum: "$views" } } },
  ]);
  const videoCount = totals?.videoCount ?? 0;
  const lists = await Playlist.find({ owner: user._id, visibility: "public" }).select("_id").lean();
  const playlists = lists.length > 0 && Boolean(await PlaylistItem.exists({ playlist: { $in: lists.map((list) => list._id) } }));
  return {
    videoCount,
    totalViews: totals?.totalViews ?? 0,
    // Home and About are always there. Videos only when there is something to list.
    tabs: { videos: videoCount > 0, playlists, ...OTHER_TABS },
  };
}
