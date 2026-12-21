import multer from "multer";
import { ApiError } from "../utils/http.js";
import { logger } from "../utils/logger.js";

export const notFound = (req, res, next) => next(new ApiError(404, "Route not found"));

function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (error instanceof multer.MulterError) {
    return error.code === "LIMIT_FILE_SIZE"
      ? new ApiError(413, "The file is too large")
      : new ApiError(400, error.message);
  }
  if (error.type === "entity.parse.failed") return new ApiError(400, "Malformed JSON body");
  if (error.type === "entity.too.large") return new ApiError(413, "Request body is too large");
  if (error.name === "CastError" || error.name === "ValidationError") return new ApiError(400, "Invalid data");
  if (error.code === 11000) return new ApiError(409, "That record already exists");
  return new ApiError(500, "Something went wrong");
}

// Express recognises error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
  const apiError = toApiError(error);
  if (apiError.status >= 500) {
    logger.error("Request failed", { method: req.method, path: req.path, error: error.stack || error.message });
  }
  res.status(apiError.status).json({
    success: false,
    error: { code: apiError.code, message: apiError.message, details: apiError.details },
  });
}
