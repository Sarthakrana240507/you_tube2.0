import Report from "../models/Report.js";
import { ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";

export const reportVideo = async (req, res) => {
  const { videoId } = req.valid.params;
  await findViewable(videoId, req.user, "_id");
  const { reason, details = "" } = req.valid.body;
  // Reporting again updates the earlier report and reopens it.
  await Report.updateOne({ reporter: req.user._id, videoid: videoId }, { reason, details, status: "open" }, { upsert: true });
  return ok(res, { reported: true });
};
