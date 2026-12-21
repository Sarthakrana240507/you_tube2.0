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
| GET `/users/:id` | – | – | public channel profile |
| PATCH `/users/:id/role` | admin | `role` | `{"_id":"...","role":"admin"}` |

## Videos

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| GET `/videos` | – (token used by `sort=recommended`) | query: `q, uploader, category, sort, page, limit, before` | a *page* of videos |
| GET `/videos/:id` | – | – | one video |
| GET `/videos/:id/related` | – | query: `page, limit, before` | a page of related videos |
| POST `/videos` | user with a channel | multipart `file`, `videotitle`, `description?`, `category?`, `duration?` | the video (201) |
| POST `/videos/external` | admin | `title, videoUrl` | the video (201) |
| POST `/videos/:id/view` | – | – | `{"views":5}` |

A *page* is `{"items":[...],"page":1,"hasMore":true,"total":40,"before":"<time>"}`. Send `before` back with
later pages so that uploads made meanwhile do not repeat videos. `sort`: `recent` (default), `popular`,
`trending`, `recommended`. `limit`: 1–48, default 12. Each video includes
`channel: {_id, name, image, verified}`.

Categories: `music, gaming, education, technology, entertainment, sports, news, comedy, podcasts, science,
travel, lifestyle, tutorials, live, other`.

Files are served from `/uploads/...` (add `?download=1` to download).

`PATCH /users/:id/verified` (admin, `{"verified":true}`) sets a channel's verification mark.

## Comments

| Method and path | Access | Body | Data returned |
|---|---|---|---|
| GET `/comments/:videoId` | – | – | array with author name and image |
| POST `/comments` | user | `videoId, text, language?` | the comment (201) |
| PATCH `/comments/:id` | author | `text` | the comment |
| DELETE `/comments/:id` | author, video owner, admin | – | `{"removed":true}` |
| POST `/comments/:id/like` · `/dislike` | user | – | `{"removed":false,"likes":1,"dislikes":0}` |
| POST `/comments/translate` | user | `text, targetLang` | `{"translatedText":"..."}` |

## Reactions and library (all need a signed-in user; you only see your own)

| Method and path | Data returned |
|---|---|
| GET `/reactions/:videoId` | `{"liked":true,"disliked":false}` |
| POST `/reactions/:videoId/like` · `/dislike` | `{"likes":3,"dislikes":0,"liked":true,"disliked":false}` |
| GET `/reactions/liked` | liked videos |
| GET `/watch-later` · GET `/watch-later/:videoId` | list · `{"saved":true}` |
| POST `/watch-later/:videoId` | toggles, `{"saved":true}` |
| GET `/history?limit=` · POST `/history/:videoId` | list, newest first · `{"recorded":true}` |
| DELETE `/history/:entryId` | `{"removed":true}` |
| GET `/downloads` | downloaded videos |
| POST `/downloads/:videoId` | `{"downloads":[...],"lastDownload":"..."}`; 403 `DOWNLOAD_LIMIT` |

## Playlists and reports (signed-in user; playlists are private)

| Method and path | Body | Data returned |
|---|---|---|
| GET `/playlists?videoId=` | – | `[{"_id","title","count","contains"}]` |
| POST `/playlists` | `title` | the playlist (201); at most 100 per user |
| GET `/playlists/:id` · GET `/playlists/:id/videos` | – | title · entries `{videoid, createdAt}` |
| DELETE `/playlists/:id` | – | `{"deleted":true}` |
| PUT · DELETE `/playlists/:id/videos/:videoId` | – | `{"added":true}` · `{"added":false}` |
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
other signed-in users who are online.
