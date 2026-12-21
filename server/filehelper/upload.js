import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { ApiError } from "../utils/http.js";

// Only formats that browsers can play directly. Transcoding arrives in Phase 3.
const allowed = { "video/mp4": ".mp4", "video/webm": ".webm" };

export function createUpload({ uploadDir, maxUploadBytes }) {
  fs.mkdirSync(uploadDir, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: uploadDir,
      // The client's file name is never used on disk.
      filename: (req, file, cb) => cb(null, `${Date.now()}-${randomUUID()}${allowed[file.mimetype]}`),
    }),
    limits: { fileSize: maxUploadBytes, files: 1 },
    fileFilter: (req, file, cb) =>
      allowed[file.mimetype] && [".mp4", ".webm"].includes(path.extname(file.originalname).toLowerCase())
        ? cb(null, true)
        : cb(new ApiError(415, "Please upload an MP4 or WebM video")),
  });
}
