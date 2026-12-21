# YourTube 2.0 – Project Audit

Audit date: 21 December 2026. This describes the code **as it was before the upgrade** (commit `c292f83`).
Progress since then is tracked in [PROGRESS.md](PROGRESS.md).

## 1. Existing architecture

| Part | Technology | Notes |
|---|---|---|
| `yourtube/` | Next.js 16 (Pages Router), React 19, TypeScript/JS mix, Tailwind 4, Radix UI | Talks to the backend with Axios |
| `server/` | Express 4 (ES modules), Mongoose 8 | REST API, static `/uploads` folder, port 5050 |
| `server/voipServer.js` | Socket.IO | Separate process on port 4000 |
| Auth | Firebase Google popup in the browser | Backend trusts whatever e-mail it is sent |
| Payments | Razorpay + PDF invoice by e-mail | Test keys are placeholders |

Original internship features (kept): location/time based theme, OTP on sign-in, Google sign-in, MP4 upload,
likes/dislikes, comments with city and translation (auto-removed at 2 dislikes), watch later, history,
downloads with a daily limit, premium plans with watch-time limits, tap gestures in the player,
peer-to-peer video call with screen share and recording.

## 2. Feature status before the upgrade

| Feature | Status | Detail |
|---|---|---|
| Home video grid | Partial | Real data; no pagination; duration "10:24" was hard-coded |
| Watch page and player | Partial | Plays video; React hook order violations; volume/mute not applied; progress bar not seekable |
| Video upload | Partial | Works for MP4; UI also offered WebM/MOV/AVI which the server silently rejected |
| Likes / dislikes | Partial | Saved; on-screen counts drifted and initial state was unknown |
| Comments | Partial | Saved; every author shown as "User"; auto-removal crashed (bad model reference) |
| History | Broken | Nothing ever recorded it; listing returned HTTP 500 (`videofiles` model does not exist) |
| Watch later | Broken | No button to add videos; listing returned HTTP 500 |
| Liked videos page | Broken | HTTP 500 for the same reason |
| Remove from history / liked / watch later | Fake | Changed only the screen |
| Downloads | Broken for uploads | Used `videoUrl`, which uploaded files do not have |
| Channel create / edit | Broken | Called `/user/update/:id`, which does not exist (404) |
| Channel page | Fake | Hard-coded videos; showed the signed-in user for every channel id |
| Search | Fake and crashing | Hard-coded results; hook order violation |
| Subscribe, category tabs, channel tabs | Fake | Screen state only |
| Menu, mic, bell, Explore, Subscriptions, Settings, Report, Help, Play all | Dead | No action or 404 |
| OTP | Fake verification | Code was sent on every page load and never checked; SMS mode returned the code to the browser |
| E-mail | Broken | Mail transport was built before `.env` was loaded |
| Theme | Broken | Region detection never returned a region, so the light rule never applied; global CSS forced white text |
| Online friends | Broken | Client emitted events the server did not handle |
| Video call | Partial | Call button from friends list led to a 404; a random id was regenerated on every render |
| Production build | **Broken** | TypeScript error in `_app.tsx` |
| `npm run lint` | Broken | `next lint` no longer exists in Next.js 16 |

## 3. Missing functionality

Real authentication and roles, e-mail verification, password reset, profiles, video processing and
quality levels, thumbnails, visibility settings, view de-duplication, resume watching, comment replies and
moderation, subscriptions, notifications, playlists, Creator Studio, analytics, Shorts, live streaming,
search and recommendations, settings, admin dashboard, reporting, automated tests, documentation.

## 4. Security findings

| Severity | Finding | Fixed in |
|---|---|---|
| Critical | `POST /auth/login` accepts any e-mail: anyone can sign in as anyone | Phase 1 |
| Critical | No route checks identity; `userId` is taken from the request body | Phase 1 |
| Critical | Premium could be obtained free (`manual_test` payment id, `/download/premium`, optional signature) | Phase 0 (gated), Phase 13 (full) |
| High | Unauthenticated maintenance and "add video" routes | Phase 0 / Phase 1 |
| High | Known-vulnerable dependencies (3 critical in each app's tree) | Phase 0 |
| High | CORS reflected every origin with credentials | Phase 0 |
| Medium | Upload had no size limit; original file names used on disk | Phase 0 |
| Medium | No rate limiting or security headers | Phase 1 / Phase 14 |
| Low | OTP written to server logs | Phase 0 |

Secrets: `.env` files are ignored by git. A scan of git history found no database connection string with a
password and no live payment keys. The Firebase web API key in source is a public client identifier.

## 5. Database

Collections: `users`, `videos`, `comments`, `likes`, `dislikes`, `histories`, `watchlaters`.

- The configured Atlas cluster **no longer resolves in DNS** (NXDOMAIN), so existing data could not be
  inspected. A new cluster (or local MongoDB) is required. No data migration is possible or needed from here.
- References pointed to model names that do not exist (`videofiles`, `User`).
- No indexes; history created a new row on every visit.
- Later phases add channels, subscriptions, reactions, playlists, progress, notifications, reports,
  settings, analytics, upload sessions, payments and audit logs.

## 6. Code quality

- Duplicate Axios clients (`lib/axiosinstance.js`, `utils/axiosInstance.js`) with different defaults.
- Duplicate download logic (`controllers/download.js` unused), duplicate OTP route (`pages/api/send-otp.ts`).
- Unused files: `CommentsSection.tsx`, `CustomVideoPlayer.tsx`, `pages/api/hello.ts`, `pages/test-otp.tsx`.
- Unused packages: `body-parser`, `express-fileupload`.
- Hosting note: files in `server/uploads` are lost on redeploy on Render-style hosts (addressed in Phase 3).

## 7. Recommended order

Phases 0 to 15 as listed in [ROADMAP.md](ROADMAP.md). Authentication (Phase 1) is the most urgent after the
foundation because every later feature depends on knowing who the user really is.
