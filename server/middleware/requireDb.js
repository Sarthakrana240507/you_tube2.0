import { isDbReady } from "../config/db.js";
import { ApiError } from "../utils/http.js";

export const requireDb = (req, res, next) =>
  next(isDbReady() ? undefined : new ApiError(503, "The database is not available right now"));
