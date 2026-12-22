# YourTube 2.0 – Development Progress

## Status

| Phase | State |
|---|---|
| 0 – Audit and foundation | **Complete** (manual checks listed below) |
| 1 – Authentication and users | **Complete** in code and automated tests (manual checks listed below) |
| 2 – Home and discovery | **Complete**, deployed and confirmed by the owner on the live site |
| 3 – Upload, processing, storage | **Complete**, deployed and confirmed by the owner on the live site |
| 4 – Player and watch page | **Complete**, deployed and confirmed by the owner on the live site |
| 5 – Interactions and social | **Complete**, deployed and confirmed by the owner on the live site |
| 6 – Channels and Creator Studio | **Complete**, deployed and confirmed by the owner on the live site |
| 7 – Playlists, library, personalization | **In progress**: built and tested; waiting for the owner to confirm on the live site |
| 8–15 | Not started. **Next after Phase 7: Phase 8 – Shorts** |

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
- Subscribe, unsubscribe and subscriber counts. (The Subscriptions feed and notifications came in Phase 5.)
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

## Phase 5 – what was done

- Video likes and dislikes: one reaction at a time, counts change at once and go back if the server refuses.
- Comments: threads (four levels, replies loaded on request), Top and Newest, "Load more" that is not shifted by new
  comments, edit and delete your own (a comment's replies are removed with it), like and dislike with your own vote
  shown, report, translate. Existing rule kept: two different dislikes remove a comment and e-mail its author.
- Creator moderation: pin one comment, remove any comment, hide a person from the channel (their comments vanish from
  your videos and they cannot comment), choose the comment default for new videos (Your videos → Community).
- Sharing: a Share dialog (copy, start at the current second, phone share menu where available, WhatsApp, X, Facebook,
  Telegram, e-mail). Links with `?t=` start at that second.
- Subscriptions page: latest videos of followed channels and the list of channels with Unsubscribe.
- Notifications: stored in MongoDB (90 days), delivered at once over Socket.IO to the person's private room, shown as
  a bell with a count, a dropdown, pop-ups and a Notifications page (read, read all, delete, delete all, five
  on/off settings). Kinds: new subscriber, comment, reply, like, new video. New videos are announced by a check that
  runs when processing finishes, when a video is edited and every minute (for scheduled videos); videos older than
  seven days or from before this phase are never announced, and a video is announced only once.

**Database:** new `notifications`, `commentreports`, `channelblocks`; new fields on `comments`
(parent, depth, replyCount, pinned, editedAt), `users` (commentsOnByDefault, notificationPrefs), `videos` (notifiedAt).
Existing comments keep working: they are top-level comments without replies.
**API:** new routes are listed in `docs/API.md`; `GET /api/comments/:videoId` now returns a page object instead of an array.

**Tests:** 118 backend and 17 browser tests passed; type check, lint and production build passed. The backend tests
cover threads, depth, deletion with replies, sorting, paging, pinning, reports, hiding, every notification kind and
its switch, announcements (drafts, private, scheduled, old videos, once only) and delivery over a real Socket.IO
connection. The browser tests run the comment, reply, pin, report, hide and share flows and the subscribe → bell →
notification → preferences flow with two signed-in people.

**Not tested:** the phone's native share menu and the e-mail/social links (they open other apps and sites);
notifications between two real devices on the live site (needs two accounts).

## Phase 6 – what was done

- Channel page: banner, picture, name, @handle, description, subscriber and video counts, links, Subscribe. Tabs Home
  (latest and popular videos), Videos and About; Shorts, Live, Playlists and Community stay hidden until a later phase gives
  channels that content (`services/channel.js` decides, the page follows).
- Creator Studio with its own menu and pages: Dashboard, Content (filters and search), Analytics, Community, Customization.
  The Studio replaces the earlier single "Your videos" page; the video edit page gained a Performance chart.
- Analytics are real: the server now records views and watch time per video and day (`videodailies`) at the moment its
  watch checks accept them, with where the view came from (home, search, subscriptions, suggested, channel page, library,
  other website, direct). Subscribers, likes, dislikes and comments are counted from their records by date. Nothing is
  estimated; days before Phase 6 show 0 views because nothing was kept for them (the page says so).
- Comment moderation in Studio: every comment on your videos with search, reported comments (keep and dismiss, or delete),
  hide a person, recent interactions, and the Phase 5 comment settings.
- Customization: channel name, handle, description, links, profile picture, banner. Pictures are stored on Cloudinary
  (public images) when it is configured, so they now survive redeploys of the API; otherwise on the server's disk.

**Database:** new `videodailies`; new `users.banner`.
**API:** new routes in `docs/API.md` (banner, `/studio/analytics`, `/studio/activity`, `/studio/comments`); `GET /users/:id` adds
`banner`, `videoCount`, `totalViews`, `tabs`; `POST /videos/:id/watch` accepts an optional `source`.

**Tests:** 130 backend and 18 browser tests passed; type check, lint and production build passed; `npm run check:cloudinary`
passed against the real Cloudinary account, including uploading, showing and deleting a profile image. The backend tests record watch
events on chosen days and check every figure (days, totals, comparison period, sources, top videos, one video, other people's videos,
subscribers, likes, comments, activity, moderation). The browser test uses real uploads and reports to check the channel page,
dashboard, analytics, content filters, community tabs and customization.

**Not tested:** how the charts look on very old browsers; very large channels (the Studio video list shows up to 200 videos).

## Phase 7 – what was done

- **Playlists:** create (title, description, visibility), rename/describe/change visibility (`PATCH`), delete, add and remove videos,
  reorder (`PUT /playlists/:id/order`; the server refuses a list that is not exactly the playlist's videos), share (link and apps),
  save other people's public or unlisted playlists. Private playlists answer 404 to everyone but the owner. Videos a viewer may not
  see (private, draft, scheduled, removed) are left out of that viewer's list and count.
- **Playing a playlist:** `/watch/<id>?list=<playlist>` keeps the list; autoplay and "next" follow it, and a panel beside the player
  shows the list with the current video marked. "Play all" is on the playlist page.
- **Library page** (`/library`, side menu): Continue watching, History, Watch later, Liked, Created playlists, Saved playlists,
  Subscriptions, Downloads, each with "See all". Channel pages show a Playlists tab with the owner's public playlists.
- **History controls:** remove one, clear all, pause and resume (`users.historyPaused`; while paused no history is written).
- **Recommendations:** `server/services/recommendations.js` is one readable module: taste from the last 100 watched videos
  (weighted by real watch time), likes and subscriptions; scoring rules with named weights; `explain()` gives the reason shown on
  each "For you" card. The old inline code in `feed.js` was replaced by it; to try another method change `recommendedScore`.

**Database:** `playlists.description/visibility`, `playlistitems.position`, new `savedplaylists`, `users.historyPaused`. Existing playlists
stay private and keep their order (by date added).
**API:** see "Playlists" and "Reactions and library" in `docs/API.md`; `GET /users/:id/playlists`; `reasons` on recommended videos.

**Tests:** 145 backend and 19 browser tests passed; type check, lint and production build passed. The backend tests cover the
visibility matrix, reordering and its refusals, hidden and deleted videos, saving, deleting with saved copies, history pause/clear/remove
and the recommendation rules (reasons, subscription effect, accidental seconds, weights). The browser test uses real uploads and three
people: create, edit, reorder, remove, share, open as a visitor and as a second user, save, Play all, library page, channel Playlists
tab, history pause/clear and a recommendation with its reason.

**Not tested:** playlists with hundreds of videos in the browser; dragging to reorder (the page uses Move up / Move down buttons).

## Not verified (needs you)

1. Razorpay checkout (no keys) and a video call between two real devices.

## Known limitations carried forward

- A notification's text is built when it is shown, so it follows later edits to a comment's text or a video's title.
- Comment reports are saved but there is no screen to review them until Phase 12.
- Profile pictures uploaded before Phase 6 are on the server's disk and are lost on redeploy; upload them again to keep them on Cloudinary. Old video files stay public by address.
- No admin dashboard (Phase 12). Views from before Phase 4 were counted on every page load and are kept as they were.
- Payment confirmation has no webhook or transaction record (Phase 13).
- No security headers yet (Phase 14).
- `yourtube/.env.local` contains e-mail credentials that the website never uses; they can be removed.
