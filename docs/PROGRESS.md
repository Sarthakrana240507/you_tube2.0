# YourTube 2.0 – Development Progress

## Status

| Phase | State |
|---|---|
| 0 – Audit and foundation | **Complete** (manual checks listed below) |
| 1 – Authentication and users | **Complete** in code and automated tests (manual checks listed below) |
| 2 – Home and discovery | **Complete**, deployed and confirmed by the owner on the live site |
| 3 – Upload, processing, storage | **Complete**, deployed and confirmed by the owner on the live site |
| 4 – Player and watch page | **Complete**, deployed and confirmed by the owner on the live site |
| 5–15 | Not started. **Next: Phase 5 – social features** |

## Phase 0 – what was done

**Backend**
- Validated configuration (`config/env.js`); the server refuses to start with a bad setup.
- `app.js` / `index.js` split, one error format, request validation (zod), JSON logs, health endpoint,
  MongoDB retry, graceful shutdown, 503 while the database is down.
- Socket.IO now runs on the API port; the separate `voipServer.js` was merged into `realtime/`.
- Dependencies updated (Mongoose 9, Multer 2, Nodemailer 10): `npm audit` reports 0 issues in both apps.

**Fixed bugs**
- Production build failure; history, liked and watch-later returning HTTP 500; channel creation 404;
  search and channel pages showing hard-coded data; e-mail transport created before `.env` loaded;
  OTP sent on every page load and returned to the browser; comments without author names;
  volume/seek not working; theme never applying; online-friends never listing anyone.

**Frontend**
- One typed API client, shared types, loading/empty/error states, protected pages,
  collapsible sidebar and mobile drawer, Light/Dark/System theme (plus the original region and time rule).

**Security quick fixes**
- Free premium upgrades now need `ALLOW_TEST_PAYMENTS=true` outside production.
- CORS allowlist, upload type/size limits, random file names, unused privileged routes removed.

**Removed (unused or duplicate)**
`utils/axiosInstance.js`, `controllers/download.js` (old duplicate), `CommentsSection.tsx`,
`CustomVideoPlayer.tsx`, `ChannelVideos.tsx`, `category-tabs.tsx`, `pages/api/hello.ts`,
`pages/api/send-otp.ts`, `pages/test-otp.tsx`. All remain in git history.

## Database changes (Phase 0)

- Fixed references to non-existent models (`videofiles`, `User`).
- New indexes; unique `(viewer, videoid)` on likes, dislikes and watch later.
- `histories.watchedAt` added; one history entry per user and video.

## API changes (Phase 0)

All routes moved under `/api` and answer `{ success, data }` or `{ success: false, error }`.

| Old | New |
|---|---|
| `POST /auth/login` | `POST /api/auth/login` |
| `PATCH /auth/update/:id` | `PATCH /api/users/:id` |
| – | `GET /api/users/:id`, `GET /api/health` |
| `GET /video`, `POST /video/upload`, `POST /video/add` | `GET/POST /api/videos`, `POST /api/videos/external` |
| `POST /history/views/:id` | `POST /api/videos/:id/view` |
| `/comment/...` | `/api/comments/...` |
| `/like/...` | `/api/reactions/...` |
| `/watch/...` | `/api/watch-later/...` |
| `/download/...` | `/api/downloads/...` |
| `/plan/create-order`, `/plan/upgrade` | `/api/payments/order`, `/api/payments/upgrade` |
| `GET /video/fix-counts` | `npm run repair:counts` |

## Phase 1 – what was done

- E-mail/password registration with verification, sign-in, forgot/reset/change password (bcrypt).
- Google sign-in verified on the server with Google's public keys.
- 15 minute access token plus rotating refresh cookie, with reuse detection; device list and sign-out.
- Optional e-mailed sign-in code (`REQUIRE_LOGIN_OTP`).
- Every private route identifies the user from the token; ownership checks; `user`/`admin` roles; suspension.
- Rate limits on sign-in routes and translation.
- Profile: picture, username, channel, social links, join date, subscriber count.
- Comment votes: one per account. Socket.IO requires sign-in.
- Screens: sign in, register, verify, forgot, reset, settings.

**Behaviour changes**
- The old `/api/auth/otp` sign-in notice (never checked) was replaced by the real optional code.
  SMS was only ever simulated, so codes go by e-mail for every region.
- Comments, voting, translating, uploading and downloading need a signed-in user.

**Database:** new `sessions`, `authtokens`; new user fields and unique indexes; `likedBy`/`dislikedBy` on comments.
For accounts from before Phase 1 run `npm run migrate:users` (dry run), then `-- --apply`.
Old accounts sign in with Google or set a password through "Forgot password".

**API:** library routes no longer take a user id (`/api/history`, `/api/watch-later`, `/api/reactions/liked`,
`/api/downloads`); see [API.md](API.md).

## Test results (21 December 2026, end of Phase 1)

| Check | Result |
|---|---|
| Backend integration tests (real MongoDB) | 45 / 45 passed |
| Browser end-to-end tests (Chrome) | 9 / 9 passed, two consecutive runs |
| Frontend type check, lint, production build | Passed |
| Production build with sign-in proxy, local MongoDB | Passed |
| `npm audit` (both apps) | 0 vulnerabilities |

## Deployment (21 December 2026)

Phases 0–4 are live: website https://you-tube2-0-gules.vercel.app (Vercel project `you-tube2-0`, built from the
root `vercel.json`), API https://you-tube2-0-vavh.onrender.com (Render, free), database Atlas `Cluster0`.
The owner reported that Google sign-in, e-mail registration and upload work, but on 21 December the live
database held one account, no channel and no videos, so a live upload is still to be checked.

After the Phase 2 push Render reported the new commit as live while still answering with the old code. A rebuild
with a cleared build cache fixed it (`render deploys create <service> --clear-cache`). After each deploy, check
that `GET /api/videos` answers in the expected shape, not only `/api/health`.

The owner then tried Phase 2 on the live site and reported that it runs well.

**Release rule (owner):** push to `main` only when a phase is fully complete, then verify it on the live site.

## Phase 2 – what was done

- Home feeds (For you, Trending, Popular, Recently uploaded), 15 categories, Recently watched, Explore page.
- Cards with lazy thumbnails, length, channel picture, verification mark and an options menu.
- Infinite scroll with a "Load more" fallback; pages are stable and do not repeat videos.
- Related videos by category and channel. Category and description on upload.
- Basic private playlists and video reports, pulled forward because every card offers them. Ordering and
  visibility of playlists stay in Phase 7; reviewing reports stays in Phase 12.

**Database:** `videos.category`, `videos.duration`, `users.verified`; new `playlists`, `playlistitems`,
`reports`. Nothing existing was changed or removed; older videos have no category until re-uploaded.

**API change:** `GET /api/videos` now returns a page (`items`, `hasMore`, ...) instead of an array, so the
API and website must be deployed together.

**Tests:** 56 backend and 13 browser tests passed; type check, lint and production build passed.

## Phase 3 – what was done

- Upload in three steps (announce, send, confirm) with drag and drop, progress, cancel, retry and expiry of
  abandoned uploads.
- FFmpeg pipeline: file check, metadata, thumbnail, HLS at up to 360p/480p/720p/1080p, progress, retry, and
  recovery after a restart. Adaptive playback with hls.js.
- Drafts, scheduling, public/unlisted/private, 18+ and comment settings, enforced by the server everywhere a
  video is listed or opened. Signed media addresses.
- "Your videos" and edit pages: details, thumbnail, processing state, counts, comment removal, delete.
- Cloudinary driver: signed direct upload, streaming profile, signed delivery, thumbnails, delete.

**Database:** new publishing, media and processing fields on `videos`; new `uploadsessions`. Nothing removed.
**API change:** `POST /api/videos` (one multipart request) is replaced by `/api/uploads`, so deploy the API
and website together.

**Tests (21 December 2026):** 74 backend (5 of them against a stand-in for Cloudinary) and 14 browser tests
passed; type check, lint and production build passed.

**Cloudinary, checked on the real account (21 December 2026):** `npm run check:cloudinary` passed (signed direct
upload, 360p/480p/720p from a 720p source, signed playlists and segments play, unsigned address refused,
thumbnail, download, custom thumbnail, delete), and the browser journey in `e2e/video-manage.spec.ts` passed with
`CLOUDINARY_URL` set. The free plan's largest video size was not tested; the site limits uploads to 100 MB.

**Live (21 December 2026):** the owner uploaded a video on the deployed site and it worked; its signed playlist and
thumbnail answer from Cloudinary. The source is only 352×368, so it has a single low quality. An earlier live
upload from before Phase 3 had already lost its file when Render restarted.

Fixed after that upload: the cloud quality levels were sized for widescreen only, so portrait videos got lower
ones. Checked on the real account with 1280×720, 720×1280 and 1920×1080 sources. Other shapes, such as 4:3,
get levels named after their own short side (480p, 640p, ...).

## Phase 4 – what was done

- Player: play/pause, seek, volume, mute, full screen, picture in picture (where supported), theater mode
  (changing it does not restart the video), eight speeds, quality from the stream's real levels (or Auto),
  subtitles, autoplay of the next video, keyboard shortcuts, buffering indicator, retries and a clear error with
  "Try again". The speed, volume, subtitle language, autoplay and theater choices are remembered in the browser.
- Watch tracking: views, watch time and place reached are reported by the player and checked by the server
  (`services/watch.js`). A view needs real watching and is counted once per viewer per day; reloading adds nothing.
  Resume and "Continue watching" (with a progress bar) for signed-in viewers.
- Subtitles uploaded by the creator (.vtt or .srt), managed on the video's Studio page.
- Subscribe, unsubscribe and subscriber counts. (A Subscriptions feed and notifications stay in Phase 5.)
- Related videos ranked by category, channel, tags, title words and the viewer's habits.
- Watch page shows publication date, tags, subscriber count; Download is hidden when there is no stored file.

**Database:** new `captions`, `subscriptions`, `viewlogs` (expire after 24 hours); `histories.position`,
`histories.watchSeconds`; `videos.watchSeconds`.
**API change:** `POST /api/videos/:id/view` is replaced by `POST /api/videos/:id/watch`; existing view counts are kept.

**Tests:** 92 backend and 15 browser tests passed; type check, lint and production build passed. The browser test
covers the speeds, the quality list, subtitles, shortcuts, theater mode, Subscribe, honest view counting,
resume, "Continue watching", watch time in Studio and recovery from a failed stream.

**Not tested:** picture in picture and full screen in a real browser window (they depend on the browser), and
phones with real touch input.

## Not verified (needs you)

1. Razorpay checkout (no keys) and a video call between two real devices.

## Known limitations carried forward

- Profile pictures are on the server's disk and are lost on redeploy. Old video files stay public by address.
- No admin dashboard (Phase 12). Views from before Phase 4 were counted on every page load and are kept as they were.
- Payment confirmation has no webhook or transaction record (Phase 13).
- No security headers yet (Phase 14).
- `yourtube/.env.local` contains e-mail credentials that the website never uses; they can be removed.
