import mongoose from "mongoose";
import { z } from "zod";
import { ApiError } from "../utils/http.js";

export const objectId = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v) && v.length === 24, "Invalid id");

/**
 * validate({ body, params, query }) parses each part with its schema.
 * Parsed values are placed on req.valid.
 */
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join(".") || part,
        message: i.message,
      }));
      return next(new ApiError(400, `${details[0].field}: ${details[0].message}`, "VALIDATION_ERROR", details));
    }
    req.valid[part] = result.data;
  }
  next();
};
