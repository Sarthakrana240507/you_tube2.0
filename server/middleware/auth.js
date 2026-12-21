import { authenticate } from "../services/sessions.js";
import { ApiError, asyncHandler } from "../utils/http.js";

/** Sets req.user from the access token. Identity never comes from the request body. */
export const requireAuth = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) throw new ApiError(401, "Please sign in");
  const { user, sessionId } = await authenticate(token);
  req.user = user;
  req.sessionId = sessionId;
  next();
});

/** Like requireAuth, but visitors without a token are allowed through. */
export const optionalAuth = (req, res, next) => (req.headers.authorization ? requireAuth(req, res, next) : next());

export const requireRole = (...roles) => (req, res, next) =>
  next(roles.includes(req.user.role) ? undefined : new ApiError(403, "You do not have permission to do that"));

/** Blocks other websites from using the refresh cookie. */
export const requireKnownOrigin = (origins) => (req, res, next) =>
  next(!req.headers.origin || origins.includes(req.headers.origin) ? undefined : new ApiError(403, "Origin not allowed"));
