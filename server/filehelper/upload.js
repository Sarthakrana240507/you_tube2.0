import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { ApiError } from "../utils/http.js";

export const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov", ".mkv"];

/** Receives a video into a holding folder. Its content is checked before anything uses it. */
export function createUpload({ mediaDir, maxUploadBytes }) {
  const incoming = path.join(mediaDir, ".incoming");
  fs.mkdirSync(incoming, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: incoming,
      // The client's file name is never used on disk.
      filename: (req, file, cb) => cb(null, `${Date.now()}-${randomUUID()}`),
    }),
    limits: { fileSize: maxUploadBytes, files: 1 },
    fileFilter: (req, file, cb) =>
      VIDEO_EXTENSIONS.includes(path.extname(file.originalname).toLowerCase())
        ? cb(null, true)
        : cb(new ApiError(415, "Please upload an MP4, WebM, MOV or MKV video")),
  });
}
