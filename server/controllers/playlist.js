// Playlists: yours (any visibility), other people's public and unlisted ones, and the ones you saved.
import Playlist from "../models/Playlist.js";
import PlaylistItem from "../models/PlaylistItem.js";
import SavedPlaylist from "../models/SavedPlaylist.js";
import users from "../models/Auth.js";
import Video from "../models/Video.js";
import { canView, findViewable } from "../services/access.js";
import { presentEntries, presentVideos } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";

const PLAYLISTS_PER_PERSON = 100;
const VIDEOS_PER_PLAYLIST = 500;
const sameId = (a, b) => String(a) === String(b);

/** The playlist, if this person may open it. A private one looks the same as a missing one. */
async function openable(req) {
  const playlist = await Playlist.findById(req.valid.params.id).lean();
  const mine = Boolean(req.user) && sameId(playlist?.owner, req.user._id);
  if (!playlist || (!mine && playlist.visibility === "private")) throw new ApiError(404, "Playlist not found");
  return { playlist, mine };
}

async function own(req) {
  const playlist = await Playlist.findOne({ _id: req.valid.params.id, owner: req.user._id });
  if (!playlist) throw new ApiError(404, "Playlist not found");
  return playlist;
}

const inOrder = { position: 1, createdAt: 1, _id: 1 };

/** How many videos each playlist holds as this person sees it, and a picture from the first. */
async function summarise(playlists, viewer) {
  const ids = playlists.map((p) => p._id);
  const items = await PlaylistItem.find({ playlist: { $in: ids } }).sort(inOrder).select("playlist videoid").lean();
  const videos = await Video.find({ _id: { $in: items.map((item) => item.videoid) } })
    .select("userId uploader visibility status publishAt audience processing media filepath videoUrl createdAt")
    .lean();
  const byId = new Map(videos.map((video) => [String(video._id), video]));
  const owners = new Set(playlists.filter((p) => viewer && sameId(p.owner, viewer._id)).map((p) => String(p._id)));

  const counts = new Map();
  const first = new Map();
  for (const item of items) {
    const video = byId.get(String(item.videoid));
    // Your own playlists count everything in them; other people's only what you may watch.
    if (!video || (!owners.has(String(item.playlist)) && !canView(video, viewer))) continue;
    counts.set(String(item.playlist), (counts.get(String(item.playlist)) ?? 0) + 1);
    if (!first.has(String(item.playlist)) && canView(video, viewer)) first.set(String(item.playlist), video);
  }
  const shown = await presentVideos([...first.values()].map((video) => ({ ...video })), viewer);
  const picture = new Map([...first.keys()].map((key, i) => [key, shown[i]?.thumbnail]));
  return { count: (id) => counts.get(String(id)) ?? 0, thumbnail: (id) => picture.get(String(id)) };
}

const describe = (playlist, summary) => ({
  _id: playlist._id,
  title: playlist.title,
  description: playlist.description ?? "",
  visibility: playlist.visibility,
  count: summary.count(playlist._id),
  thumbnail: summary.thumbnail(playlist._id),
  updatedAt: playlist.updatedAt,
});

export const listPlaylists = async (req, res) => {
  const playlists = await Playlist.find({ owner: req.user._id }).sort({ updatedAt: -1 }).lean();
  const { videoId } = req.valid.query;
  const [summary, holding] = await Promise.all([
    summarise(playlists, req.user),
    videoId ? PlaylistItem.find({ playlist: { $in: playlists.map((p) => p._id) }, videoid: videoId }).select("playlist").lean() : [],
  ]);
  const contains = new Set(holding.map((item) => String(item.playlist)));
  return ok(res, playlists.map((p) => ({ ...describe(p, summary), contains: contains.has(String(p._id)) })));
};

/** Public playlists of a channel, for its Playlists tab. */
export const listChannelPlaylists = async (req, res) => {
  const playlists = await Playlist.find({ owner: req.valid.params.id, visibility: "public" }).sort({ updatedAt: -1 }).lean();
  const summary = await summarise(playlists, req.user);
  return ok(res, playlists.map((p) => describe(p, summary)).filter((p) => p.count > 0));
};

export const listSaved = async (req, res) => {
  const rows = await SavedPlaylist.find({ user: req.user._id }).sort({ createdAt: -1 }).populate("playlist").lean();
  // A playlist that was deleted, or made private since, drops out of the list.
  const playlists = rows.map((row) => row.playlist).filter((p) => p && (p.visibility !== "private" || sameId(p.owner, req.user._id)));
  const [summary, people] = await Promise.all([
    summarise(playlists, req.user),
    users.find({ _id: { $in: playlists.map((p) => p.owner) } }).select("name channelname image").lean(),
  ]);
  const name = new Map(people.map((u) => [String(u._id), u.channelname || u.name]));
  return ok(res, playlists.map((p) => ({ ...describe(p, summary), owner: { _id: p.owner, name: name.get(String(p.owner)) } })));
};

export const createPlaylist = async (req, res) => {
  if ((await Playlist.countDocuments({ owner: req.user._id })) >= PLAYLISTS_PER_PERSON) {
    throw new ApiError(400, `You can have up to ${PLAYLISTS_PER_PERSON} playlists`);
  }
  const playlist = await Playlist.create({ owner: req.user._id, ...req.valid.body });
  return ok(res, { ...describe(playlist.toObject(), { count: () => 0, thumbnail: () => undefined }), contains: false }, 201);
};

export const getPlaylist = async (req, res) => {
  const { playlist, mine } = await openable(req);
  const [summary, owner, saved] = await Promise.all([
    summarise([playlist], req.user),
    users.findById(playlist.owner).select("name channelname image verified").lean(),
    req.user && !mine ? SavedPlaylist.exists({ user: req.user._id, playlist: playlist._id }) : null,
  ]);
  return ok(res, {
    ...describe(playlist, summary),
    isOwner: mine,
    saved: Boolean(saved),
    owner: owner ? { _id: owner._id, name: owner.channelname || owner.name, image: owner.image, verified: Boolean(owner.verified) } : null,
  });
};

export const updatePlaylist = async (req, res) => {
  const playlist = await own(req);
  playlist.set(req.valid.body);
  await playlist.save();
  // Anyone who saved it is not told; a playlist made private just leaves their saved list.
  return ok(res, describe(playlist.toObject(), await summarise([playlist.toObject()], req.user)));
};

/** Same shape as the other library lists: one entry per video, in the playlist's order. */
export const listPlaylistVideos = async (req, res) => {
  const { playlist } = await openable(req);
  const rows = await PlaylistItem.find({ playlist: playlist._id }).sort(inOrder).populate("videoid").lean();
  return ok(res, await presentEntries(rows, req.user));
};

export const deletePlaylist = async (req, res) => {
  const playlist = await own(req);
  await Promise.all([PlaylistItem.deleteMany({ playlist: playlist._id }), SavedPlaylist.deleteMany({ playlist: playlist._id })]);
  await playlist.deleteOne();
  return ok(res, { deleted: true });
};

export const addToPlaylist = async (req, res) => {
  const playlist = await own(req);
  const { videoId } = req.valid.params;
  await findViewable(videoId, req.user, "_id");
  const key = { playlist: playlist._id, videoid: videoId };
  if (!(await PlaylistItem.exists(key))) {
    const held = await PlaylistItem.countDocuments({ playlist: playlist._id });
    if (held >= VIDEOS_PER_PLAYLIST) throw new ApiError(400, `A playlist holds up to ${VIDEOS_PER_PLAYLIST} videos`);
    const last = await PlaylistItem.findOne({ playlist: playlist._id }).sort({ position: -1 }).select("position").lean();
    await PlaylistItem.updateOne(key, { $setOnInsert: { ...key, position: Math.max(last?.position ?? 0, held) + 1 } }, { upsert: true });
  }
  await Playlist.updateOne({ _id: playlist._id }, { updatedAt: new Date() });
  return ok(res, { added: true });
};

export const removeFromPlaylist = async (req, res) => {
  const playlist = await own(req);
  await PlaylistItem.deleteOne({ playlist: playlist._id, videoid: req.valid.params.videoId });
  await Playlist.updateOne({ _id: playlist._id }, { updatedAt: new Date() });
  return ok(res, { added: false });
};

/** Puts the videos in the given order. The list must name exactly the videos the playlist holds. */
export const reorder = async (req, res) => {
  const playlist = await own(req);
  const wanted = req.valid.body.videoIds;
  const held = await PlaylistItem.find({ playlist: playlist._id }).select("videoid").lean();
  const heldIds = new Set(held.map((item) => String(item.videoid)));
  if (wanted.length !== heldIds.size || new Set(wanted).size !== wanted.length || !wanted.every((id) => heldIds.has(id))) {
    throw new ApiError(409, "The playlist has changed. Reload it and try again.", "PLAYLIST_CHANGED");
  }
  await PlaylistItem.bulkWrite(wanted.map((id, i) => ({ updateOne: { filter: { playlist: playlist._id, videoid: id }, update: { position: i + 1 } } })));
  await Playlist.updateOne({ _id: playlist._id }, { updatedAt: new Date() });
  return ok(res, { reordered: true });
};

export const savePlaylist = async (req, res) => {
  const { playlist, mine } = await openable(req);
  if (mine) throw new ApiError(400, "This is your own playlist");
  const key = { user: req.user._id, playlist: playlist._id };
  await SavedPlaylist.updateOne(key, { $setOnInsert: key }, { upsert: true });
  return ok(res, { saved: true });
};

export const unsavePlaylist = async (req, res) => {
  await SavedPlaylist.deleteOne({ user: req.user._id, playlist: req.valid.params.id });
  return ok(res, { saved: false });
};
