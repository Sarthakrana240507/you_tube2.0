import Playlist from "../models/Playlist.js";
import PlaylistItem from "../models/PlaylistItem.js";
import Video from "../models/Video.js";
import { presentEntries } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";

const LIMIT = 100;

/** Someone else's playlist looks the same as a missing one. */
async function own(req) {
  const playlist = await Playlist.findOne({ _id: req.valid.params.id, owner: req.user._id });
  if (!playlist) throw new ApiError(404, "Playlist not found");
  return playlist;
}

export const listPlaylists = async (req, res) => {
  const playlists = await Playlist.find({ owner: req.user._id }).sort({ updatedAt: -1 }).lean();
  const ids = playlists.map((p) => p._id);
  const { videoId } = req.valid.query;
  const [counts, holding] = await Promise.all([
    PlaylistItem.aggregate([{ $match: { playlist: { $in: ids } } }, { $group: { _id: "$playlist", count: { $sum: 1 } } }]),
    videoId ? PlaylistItem.find({ playlist: { $in: ids }, videoid: videoId }).select("playlist").lean() : [],
  ]);
  const countOf = new Map(counts.map((c) => [String(c._id), c.count]));
  const contains = new Set(holding.map((item) => String(item.playlist)));
  return ok(
    res,
    playlists.map((p) => ({
      _id: p._id,
      title: p.title,
      count: countOf.get(String(p._id)) ?? 0,
      contains: contains.has(String(p._id)),
      updatedAt: p.updatedAt,
    }))
  );
};

export const createPlaylist = async (req, res) => {
  if ((await Playlist.countDocuments({ owner: req.user._id })) >= LIMIT) {
    throw new ApiError(400, `You can have up to ${LIMIT} playlists`);
  }
  const { _id, title } = await Playlist.create({ owner: req.user._id, title: req.valid.body.title });
  return ok(res, { _id, title, count: 0, contains: false }, 201);
};

export const getPlaylist = async (req, res) => {
  const { _id, title, updatedAt } = await own(req);
  return ok(res, { _id, title, updatedAt });
};

/** Same shape as the other library lists: one entry per video. */
export const listPlaylistVideos = async (req, res) => {
  const playlist = await own(req);
  const rows = await PlaylistItem.find({ playlist: playlist._id }).sort({ createdAt: 1 }).populate("videoid").lean();
  return ok(res, await presentEntries(rows));
};

export const deletePlaylist = async (req, res) => {
  const playlist = await own(req);
  await PlaylistItem.deleteMany({ playlist: playlist._id });
  await playlist.deleteOne();
  return ok(res, { deleted: true });
};

export const addToPlaylist = async (req, res) => {
  const playlist = await own(req);
  const { videoId } = req.valid.params;
  if (!(await Video.exists({ _id: videoId }))) throw new ApiError(404, "Video not found");
  const key = { playlist: playlist._id, videoid: videoId };
  await PlaylistItem.updateOne(key, { $setOnInsert: key }, { upsert: true });
  await Playlist.updateOne({ _id: playlist._id }, { updatedAt: new Date() });
  return ok(res, { added: true });
};

export const removeFromPlaylist = async (req, res) => {
  const playlist = await own(req);
  await PlaylistItem.deleteOne({ playlist: playlist._id, videoid: req.valid.params.videoId });
  return ok(res, { added: false });
};
