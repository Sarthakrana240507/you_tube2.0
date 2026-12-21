import Report from "../models/Report.js";
import Video from "../models/Video.js";
import { ApiError, ok } from "../utils/http.js";

export const reportVideo = async (req, res) => {
  const { videoId } = req.valid.params;
  if (!(await Video.exists({ _id: videoId }))) throw new ApiError(404, "Video not found");
  const { reason, details = "" } = req.valid.body;
  // Reporting again updates the earlier report and reopens it.
  await Report.updateOne({ reporter: req.user._id, videoid: videoId }, { reason, details, status: "open" }, { upsert: true });
  return ok(res, { reported: true });
};
