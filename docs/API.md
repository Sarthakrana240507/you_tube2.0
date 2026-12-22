# API reference

Base address: `http://localhost:5050/api`. Request bodies are JSON unless noted.

Success: `{ "success": true, "data": ... }`
Failure: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`

**Access** column: `–` anyone · `user` needs `Authorization: Bearer <accessToken>` · `admin` needs the admin role ·
`cookie` uses the refresh cookie. All `/auth` routes refuse requests from unknown origins.

Common status codes: 400 invalid input, 401 not signed in, 403 not allowed, 404 not found, 409 conflict,
413 too large, 415 wrong file type, 429 too many attempts, 503 database or service unavailable.

## Health

| Method and path | Access | Purpose | Example data |
|---|---|---|---|
| GET `/health` | – | Server and database state | `{"status":"ok","database":"connected","uptime":12}` |

## Authentication (`/auth`)

A *session response* is `{"user": {...}, "accessToken": "..."}` plus the refresh cookie. When sign-in codes
are on, it is `{"otpRequired": true, "challenge": "<id>"}` instead.

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| POST `/register` | – | `name, email, password` | `{"email":"a@b.com","verificationSent":true}` (201) |
| POST `/verify-email` | – | `token` | `{"verified":true}` |
| POST `/resend-verification` | – | `email` | `{"sent":true}` |
| POST `/login` | – | `email, password` | session response |
| POST `/google` | – | `idToken` (Firebase) | session response |
| POST `/otp/verify` | – | `challenge, code` | session response |
| POST `/refresh` | cookie | – | session response |
| POST `/logout` | cookie | – | `{"signedOut":true}` |
| POST `/forgot-password` | – | `email` | `{"sent":true}` |
| POST `/reset-password` | – | `token, password` | `{"reset":true}` |
| GET `/account` | user | – | `{"providers":{"password":true,"google":false},"sessions":[...]}` |
| POST `/change-password` | user | `currentPassword, password` | `{"changed":true}` |
| POST `/logout-all` | user | – | `{"signedOut":true}` |
| DELETE `/sessions/:id` | user | – | `{"removed":true}` |

## Users

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| GET `/users/me` | user | – | own account |
| PATCH `/users/me` | user | any of `name, username, channelname, description, socialLinks` | own account |
| POST `/users/me/avatar` | user | multipart `image` (JPEG, PNG, WebP ≤ 2 MB) | own account |
| POST `/users/me/banner` | user | multipart `image` (JPEG, PNG, WebP ≤ 5 MB) | own account with `banner` |
| DELETE `/users/me/banner` | user | – | own account without a banner |
| GET `/users/:id` | – | – | public channel profile with `banner`, `videoCount`, `totalViews` (listed videos) and `tabs` (`videos, shorts, live, playlists, community`: whether each has content) |

Pictures are stored on Cloudinary as public images when `CLOUDINARY_URL` is set (the address is saved), otherwise on this
server's disk under `/uploads`.
| PATCH `/users/:id/role` | admin | `role` | `{"_id":"...","role":"admin"}` |

## Videos

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| GET `/videos` | – (token used by `sort=recommended`) | query: `q, uploader, category, sort, page, limit, before` | a *page* of videos |
| GET `/videos/:id` | – (owner sees hidden ones) | – | one video; 404 if not visible to you; 403 `SIGN_IN_REQUIRED` for 18+ |
| GET `/videos/:id/related` | – (token personalises) | query: `page, limit, before` | a page of related videos, best first |
| POST `/videos/external` | admin | `title, videoUrl` | the video (201) |

A *page* is `{"items":[...],"page":1,"hasMore":true,"total":40,"before":"<time>"}`. Send `before` back with
later pages so that uploads made meanwhile do not repeat videos. `sort`: `recent` (default), `popular`,
`trending`, `recommended`. `limit`: 1–48, default 12. Each video includes
`channel: {_id, name, image, verified}`.

Categories: `music, gaming, education, technology, entertainment, sports, news, comedy, podcasts, science,
travel, lifestyle, tutorials, live, other`.

`GET /videos/:id` also returns `captions` (`[{_id, language, label}]`), `channel.subscribers`, and for a
signed-in viewer `resume` (seconds to continue from, 0 if none).

A video that is ready has `thumbnail` and `playback: {hls, download}`. The addresses are signed: paths
under `/media/<token>/...` on this server, or complete Cloudinary addresses. The owner also gets
`processing: {state, progress, error}`, `qualities`, `publishAt` and `customThumbnail`.
States: `uploading, queued, processing, ready, failed`. Videos from before processing existed are still
served from `/uploads/...`.

Only videos that are ready, published (or past their scheduled time) and public are listed.

### Watching

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| POST `/videos/:id/watch` | – (token used when sent) | `position` (seconds), `watched` (seconds, 0–120, since the last report) | `{"counted":false,"views":5}` |
| GET `/videos/:id/captions` | – | – | `[{"_id","language","label"}]` |
| GET `/videos/:id/captions/:captionId` | – | – | `{"_id","language","label","vtt":"WEBVTT..."}` |
| POST `/videos/:id/captions` | owner | multipart `file` (.vtt or .srt, ≤ 300 KB), `language` (such as `en`), `label?` | the track (201); at most 10 per video |
| DELETE `/videos/:id/captions/:captionId` | owner | – | `{"removed":true}` |

The player sends `watch` when playback starts, every 10 seconds and when it stops. The server credits only the
time that has really passed since the viewer's previous report; the first report only starts the clock. A view is
added once the credited time reaches half the video (at most 30 seconds, at least 1 second), and a viewer
(account, or address plus browser) adds at most one view in 24 hours. Signed-in viewers also have their place
and watch time saved in their history. This replaces `POST /videos/:id/view`, which is gone.

### Subscriptions

| Method and path | Access | Data returned |
|---|---|---|
| GET `/subscriptions/:channelId` | – (token tells whether you are subscribed) | `{"subscribed":true,"subscribers":3}` |
| PUT `/subscriptions/:channelId` | user | the same, after subscribing (400 for your own channel, 404 without a channel) |
| DELETE `/subscriptions/:channelId` | user | the same, after unsubscribing |
| GET `/subscriptions` | user | the channels you follow: `[{_id, name, image, verified, subscribers, since}]` |
| GET `/subscriptions/feed?page&limit&before` | user | a page of the newest videos of those channels (same shape as the home feeds) |

A new subscriber is announced to the channel owner (see Notifications).

### Uploading (user with a channel)

| Method and path | Body | Data returned |
|---|---|---|
| POST `/uploads` | `fileName, size, videotitle, publish`, any video details | `{"uploadId","videoId","target":{"url","fields?"}}` (201); at most 5 open uploads; expires after 24 h |
| POST `target.url` | multipart `fields` then `file` | with no `fields` the address is on this API (send the token); otherwise it is Cloudinary (do not) |
| POST `/uploads/:id/complete` | – | the video, now being processed (201); 415 if it is not a video |
| DELETE `/uploads/:id` | – | `{"cancelled":true}` |

### Managing your videos (owner or admin)

| Method and path | Body | Data returned |
|---|---|---|
| GET `/studio/videos` | – | your videos with `commentCount`, `playlistCount` |
| GET `/studio/videos/:id` | – | one of them |
| PATCH `/videos/:id` | any of the details below | the video |
| DELETE `/videos/:id` | – | `{"deleted":true}`; removes its comments, reactions, history entries and files |
| POST `/videos/:id/thumbnail` | multipart `image` (JPEG, PNG, WebP ≤ 2 MB) | the video |
| DELETE `/videos/:id/thumbnail` | – | the video, back to the automatic picture |
| POST `/videos/:id/reprocess` | – | the video; 409 unless processing failed |

Details: `videotitle` (≤150), `description` (≤5000), `category`, `tags` (≤15), `visibility`
(`public, unlisted, private`), `status` (`draft, published, scheduled`), `publishAt` (required and in the
future when scheduled), `audience` (`everyone, kids, adult`), `language`, `license` (`standard, cc-by`),
`commentsEnabled`.

`PATCH /users/:id/verified` (admin, `{"verified":true}`) sets a channel's verification mark.

## Creator Studio numbers and moderation (signed-in user; about your own channel)

| Method and path | Data returned |
|---|---|
| GET `/studio/analytics?range=7\|28\|90\|365&videoId?` | `days` (one entry per day: `views, watchSeconds, newSubscribers, likes, comments`), `totals` (including `averageViewDuration` and `likesPer100Views`), `previous` (the period before, for comparison), `sources` (views by where they came from), `topVideos`, `recordedSince`, and `channel` (totals, absent for one video). 404 for a video that is not yours |
| GET `/studio/activity?limit` | newest subscribers, likes and comments on your videos, mixed |
| GET `/studio/comments?filter=all\|reported&q&page&limit` | `{items, page, hasMore}`: comments on your videos with `video`, author and `reports: {count, reasons}` |
| POST `/studio/comments/:id/dismiss-reports` | `{"dismissed":2}`: keeps the comment and closes its open reports. Deleting a comment closes them too |

Views and watch time are recorded by `POST /videos/:id/watch` (which accepts `source`: `home, search, subscriptions, related, channel,
library, external, direct`) into daily records, only after the server's checks. Subscribers, likes, dislikes and comments are counted from
their own records by date (a subscriber who left, or a like that was taken back, is no longer counted).

## Comments

Comments form threads. A reply to a reply goes down to level 4; replying to a comment at level 4 puts the new one
beside it. Comments by people the video's owner has hidden are not listed.

| Method and path | Access | Body or query | Data returned |
|---|---|---|---|
| GET `/comments/:videoId?sort=top\|newest&page&limit&before` | – | – | `{items, page, hasMore, total, before}`: top-level comments (pinned first), each with `isCreator`, `myVote`, `replyCount`, `pinned`, `editedAt`; `total` counts replies too. Send `before` from the first page with later pages so new comments do not shift them |
| GET `/comments/:id/replies?page&limit` | – | – | `{items, page, hasMore}`: direct replies, oldest first |
| POST `/comments` | user | `videoId, text, parentId?, language?` | the comment (201); 403 `COMMENTS_OFF`, 403 `BLOCKED`; 404 for a parent on another video. 30 a minute |
| PATCH `/comments/:id` | author | `text` | the comment, with `editedAt` |
| DELETE `/comments/:id` | author, video owner, admin | – | `{"removed":true,"removedCount":3}`; replies, reports and their notifications go too |
| POST `/comments/:id/like` · `/dislike` | user | – | `{"removed":false,"likes":1,"dislikes":0,"myVote":"like"}`; a like cancels a dislike and the other way round |
| PUT · DELETE `/comments/:id/pin` | video owner, admin | – | `{"pinned":true}`; only top-level comments, one pinned per video |
| POST `/comments/:id/report` | user | `reason, details?` | `{"reported":true}`; one report per person (a second updates it); not for your own comment |
| POST `/comments/translate` | user | `text, targetLang` | `{"translatedText":"..."}` |

## Community settings (the owner of a channel)

| Method and path | Body | Data returned |
|---|---|---|
| GET `/community` | – | `{commentsOnByDefault, blocked:[{_id,name,image}]}` |
| PATCH `/community` | `commentsOnByDefault` | the new value; applies to videos uploaded later |
| PUT `/community/hidden/:userId` | – | `{"hidden":true}`; that person's comments disappear from your videos and they cannot add more (not yourself) |
| DELETE `/community/hidden/:userId` | – | `{"hidden":false}` |

## Notifications (signed-in user; you only see your own)

Kinds: `subscriber`, `comment`, `reply`, `video`, `like`. Nothing is sent about your own actions. A new video is
announced to subscribers once it is ready, public and published (scheduled videos when their time arrives).

| Method and path | Data returned |
|---|---|
| GET `/notifications?page&limit&unread=true` | `{items, unread, page, hasMore}`; each item has `type, read, createdAt, actor, video, comment` |
| GET `/notifications/unread-count` | `{"unread":2}` |
| POST `/notifications/:id/read` | `{"read":true}` |
| POST `/notifications/read-all` | `{"updated":2}` |
| DELETE `/notifications/:id` · DELETE `/notifications` | `{"removed":true}` · `{"removed":5}` |
| GET · PUT `/notifications/preferences` | `{subscribers, comments, replies, videos, likes}` (booleans; PUT accepts any of them) |

## Reactions and library (all need a signed-in user; you only see your own)

| Method and path | Data returned |
|---|---|
| GET `/reactions/:videoId` | `{"liked":true,"disliked":false}` |
| POST `/reactions/:videoId/like` · `/dislike` | `{"likes":3,"dislikes":0,"liked":true,"disliked":false}` |
| GET `/reactions/liked` | liked videos |
| GET `/watch-later` · GET `/watch-later/:videoId` | list · `{"saved":true}` |
| POST `/watch-later/:videoId` | toggles, `{"saved":true}` |
| GET `/history?limit=` · POST `/history/:videoId` | list, newest first, each with `position` (seconds) and `watchSeconds` · `{"recorded":true}`, or `{"recorded":false,"paused":true}` while history is paused |
| DELETE `/history/:entryId` · DELETE `/history` | `{"removed":true}` · `{"removed":<count>}` (everything) |
| GET · PUT `/history/settings` | `{"paused":false}`; PUT body `{"paused":true}` |
| GET `/downloads` | downloaded videos |
| POST `/downloads/:videoId` | `{"downloads":[...],"lastDownload":"..."}`; 403 `DOWNLOAD_LIMIT` |

## Playlists and reports

Playlists have a `visibility`: `public`, `unlisted` or `private` (the default). Public and unlisted playlists can be opened by anyone with
the link; a private one answers 404 to everyone but its owner. Counts and lists only include videos the person asking may see.

| Method and path | Needs | Body | Data returned |
|---|---|---|---|
| GET `/playlists?videoId=` | sign-in | – | your playlists `[{"_id","title","description","visibility","count","thumbnail","updatedAt","contains"}]` |
| GET `/playlists/saved` | sign-in | – | playlists you saved |
| POST `/playlists` | sign-in | `title, description?, visibility?` | the playlist (201); at most 100 per user |
| GET `/playlists/:id` | optional | – | the playlist with `owner`, `isOwner`, `saved`, `count` |
| PATCH `/playlists/:id` | owner | `title?, description?, visibility?` | the playlist |
| GET `/playlists/:id/videos` | optional | – | entries `{videoid, createdAt}` in the playlist's order |
| PUT `/playlists/:id/order` | owner | `videoIds` (every video in the new order) | `{"reordered":true}`; 409 `PLAYLIST_CHANGED` if the list is not exactly the playlist's videos |
| PUT · DELETE `/playlists/:id/videos/:videoId` | owner | – | `{"added":true}` · `{"added":false}`; at most 500 videos; new videos go last |
| PUT · DELETE `/playlists/:id/save` | sign-in | – | `{"saved":true}` · `{"saved":false}`; 400 for your own playlist |
| DELETE `/playlists/:id` | owner | – | `{"deleted":true}` (saved copies disappear too) |
| GET `/users/:id/playlists` | optional | – | the channel's public playlists that have videos |

`GET /videos?sort=recommended` (signed in) adds `reasons` (at most two short sentences) to each video.

| Method and path | Body | Data returned |
|---|---|---|
| POST `/reports/videos/:videoId` | `reason, details?` | `{"reported":true}`; one report per user and video |

Reasons: `spam, harassment, hate, violence, sexual, copyright, misleading, other`.

## Payments

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| GET `/payments/config` | – | – | `{"razorpayConfigured":false,"testPaymentsAllowed":true}` |
| POST `/payments/order` | user | `amount` (10, 50, 100) | Razorpay order |
| POST `/payments/upgrade` | user | `amount, paymentId, orderId?, signature?` | `{"plan":"Gold","isPremium":true,"emailSent":true}` |

## Socket.IO (same address as the API)

Connect with `auth: { token: accessToken }`. Send `join-network`; receive `update-friends` with the ids of
other signed-in users who are online. Each connection also joins a private room for its user, and the server sends
`notification` there with the same item shape as `GET /notifications` when something new happens.
