# YourTube 2.0

A full-stack video sharing platform: a Next.js website and an Express + MongoDB API.

YourTube started as an internship project. It is being upgraded, phase by phase, into a B.Tech final year
project. This README describes **what works today**. Planned work is in [docs/ROADMAP.md](docs/ROADMAP.md)
and the current state in [docs/PROGRESS.md](docs/PROGRESS.md).

## Objectives

- Let viewers watch, search and organise videos.
- Let creators run a channel and upload videos.
- Do it securely: the server, not the browser, decides who a user is and what they may do.

## Features that work

**Accounts** – register with e-mail and password, e-mail verification, Google sign-in, forgot and reset
password, optional e-mailed sign-in code, stay signed in, see and sign out other devices, profile picture,
username, social links, user and admin roles.

**Videos** – upload MP4, WebM, MOV or MKV (up to 100 MB) by drag and drop, with progress, cancel and retry.
The server converts each video to HLS in up to four qualities (360p, 480p, 720p, 1080p, never above the
original) with adaptive playback. Watch with seek, volume, full screen and tap gestures; download; search;
view counts.

**Watching** – a full player: play, pause, seek, volume, mute, full screen, picture in picture where the
browser supports it, theater mode, speeds from 0.25x to 2x, quality choice (only the qualities the video really
has, or Auto), subtitles uploaded by the creator, keyboard shortcuts (press the gear, then "Keyboard shortcuts"),
autoplay of the next video with a countdown, and a clear message with "Try again" when playback fails.
Signed-in viewers continue where they stopped and see unfinished videos under "Continue watching". Below the
player: channel, subscriber count and Subscribe, like, dislike, Watch later, download (where the file is
stored on this site), playlists, share, publication date, views, tags and description.

**Views and watch time** – a view is counted only after real watching (half of a short video, 30 seconds of a
long one), once per viewer per day. Opening, reloading or replaying a video adds nothing, and the server
credits no more watching time than has really passed. Creators see watch time in their video page.

**Channel page** – banner, profile picture, name, @handle, description, subscriber and video counts, Subscribe, links,
and tabs: Home (latest and popular videos), Videos, About. The Shorts, Live and Community tabs, and the Playlists tab (public playlists), appear when a
channel has that content (those features arrive in later phases).

**Creator Studio** – its own menu: **Dashboard** (subscribers, published videos, views and watch time, a views chart for
the last 28 days, latest comments, recent activity), **Content** (all videos with Drafts, Published, Scheduled, Private
and Unlisted filters and search; edit title, description, category, tags, audience, language and licence; subtitles;
publish, schedule, visibility, thumbnail, comments on or off; processing status and retry; delete), **Analytics** (views,
watch time, new subscribers, likes and comments over 7, 28, 90 or 365 days with the period before for comparison;
average view duration; top videos; traffic sources; the same numbers for a single video on its page),
**Community** (all comments with search, reported comments to keep or delete, hide a person, recent subscribers, likes and
comments, comment settings) and **Customization** (name, handle, description, links, profile picture and banner).
Every number is a sum over records kept in the database: views and watch time per video and day, subscriptions,
likes and comments with their dates. Views and watch time are recorded from Phase 6 on, so days before then show 0.

**Discovery** – home feeds (For you, Trending, Popular, Recently uploaded), 15 categories, Explore page,
Recently watched, related videos, infinite scrolling, and a menu on each video (Watch later, playlist,
share, report).

**Social** – like and dislike a video (one at a time, counts change at once); comments with replies up to four
levels deep, sorting (Top or Newest), "Load more", edit and delete your own, like and dislike comments (two
different dislikes remove one), report a comment, translate it. The video's owner can pin one comment, remove any
comment, hide a person from their channel and choose whether new videos allow comments. **Share** a video: copy the
link (optionally starting at the current second), the phone's share menu where the browser has one, WhatsApp, X,
Facebook, Telegram or e-mail. **Subscriptions** – subscribe, a Subscriptions page with the latest videos of the
channels you follow, and a list of those channels with Unsubscribe.

**Notifications** – a bell with the number of unread items, a Notifications page and live pop-ups (Socket.IO) for new
subscribers, comments on your videos, replies to your comments, likes on your videos and new videos from channels you
subscribe to. Mark one or all as read, delete, and switch each kind off. Scheduled videos are announced when their time comes.

**Playlists** – create, rename, describe and delete playlists; add and remove videos from any video's menu; reorder with
the Move up / Move down buttons; choose **Public** (anyone, and listed on your channel's Playlists tab), **Unlisted** (anyone
with the link) or **Private** (only you). Share a playlist by link, WhatsApp, X, Facebook, Telegram or e-mail. Other signed-in
people can **Save** a public or unlisted playlist to their library. "Play all" opens the first video and keeps the playlist:
the next video of the list plays when one ends, with the list shown beside the player. Videos that are hidden from a viewer are
left out of what that viewer sees and counts.

**Library** – one page (side menu → Library) with Continue watching, History, Watch later, Liked videos, your playlists, saved
playlists, subscriptions and downloads. **History controls:** remove one video, clear all history, pause and resume history
(while paused nothing is added and nothing is offered to continue).

**Recommendations** – the "For you" feed learns from your own activity and says why it chose a video, for example
"Because you watch Music videos". See "How the feeds are ordered" for the exact rules.

**Real time** – who is online, and a peer-to-peer video call with screen sharing and recording.

**Premium** – Bronze, Silver and Gold plans with watch-time limits and a PDF invoice by e-mail.

**Interface** – light, dark, system and "region and time" themes; works on desktop and phone.

**Not built yet:** automatically generated subtitles, Shorts, collaborative playlists, live streaming, admin dashboard (reports are saved but there is no
screen to review them).

## Technology

| Technology | What it does here |
|---|---|
| Next.js 16 (Pages Router), React 19, TypeScript | The website |
| Tailwind CSS 4, Radix UI, Lucide, next-themes | Styling, accessible menus and dialogs, icons, themes |
| Express 4 on Node.js | REST API |
| MongoDB with Mongoose 9 | Database |
| JSON Web Tokens, bcrypt, Firebase Authentication | Sessions, password hashing, Google sign-in |
| Multer | File uploads |
| FFmpeg, hls.js | Video conversion to HLS and adaptive playback |
| Local disk or Cloudinary | Video storage (Cloudinary also converts) |
| Socket.IO, PeerJS (WebRTC) | Online presence, video calls |
| Nodemailer, PDFKit, Razorpay | E-mail, invoices, payments |
| `node:test`, Supertest, Playwright | Tests |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js pages] -- "REST /api (access token)" --> A[Express API]
  B -- "/api/auth (cookie)" --> N[Next.js server] --> A
  B <-- Socket.IO --> A
  B <-. WebRTC call .-> C[Other browser]
  A --> M[(MongoDB)]
  A --> F[(video files on disk)]
  A -. when configured .-> K[Cloudinary]
  B -. direct upload and playback .-> K
  A --> E[Gmail SMTP]
  A --> R[Razorpay]
  A --> G[Google public keys]
```

## Folder structure

```
server/
  index.js, app.js     start-up and Express app
  config/              environment checks, database connection
  routes/              URL definitions and input rules
  controllers/         what each request does
  services/            sessions, tokens, Google check, mail, invoice,
                       video processing, storage, access rules
  middleware/          authentication, validation, rate limits, errors, logs
  models/              database schemas
  realtime/            Socket.IO
  scripts/             local database, admin, migration, repair
  tests/               API tests
yourtube/
  src/pages/           one file per screen
  src/components/      reusable parts (ui/ holds buttons, dialogs, ...)
  src/lib/             API client, sign-in state, helpers
  e2e/                 browser tests
docs/                  audit, roadmap, progress, API, database
```

## Installation (macOS and Windows)

You need **Node.js 22 or newer** (nodejs.org), **MongoDB** (a local server, a free MongoDB Atlas cluster,
or the built-in helper below) and **FFmpeg** (macOS: `brew install ffmpeg`; Windows: `winget install ffmpeg`).

```bash
cd server
npm install
cd ../yourtube
npm install
```

Copy `server/.env.example` to `server/.env` and `yourtube/.env.example` to `yourtube/.env.local`
(Windows: use `copy` instead of `cp`), then fill them in. Never commit these files.

### Server variables

| Variable | Meaning |
|---|---|
| `DB_URL` | MongoDB address (required) |
| `PORT` | API port, default 5050 |
| `JWT_SECRET` | 32+ random characters; required in production |
| `CORS_ORIGINS` | Website addresses allowed to call the API; required in production |
| `APP_URL` | Website address used in e-mail links |
| `TRUST_PROXY` | Number of proxies in front of the server |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail address and **app password** |
| `FIREBASE_PROJECT_ID` | Project whose Google sign-ins are accepted |
| `REQUIRE_LOGIN_OTP` | `true` asks for an e-mailed code at sign-in |
| `AUTH_RATE_LIMIT` | Sign-in attempts per 15 minutes |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Payment keys (test mode) |
| `ALLOW_TEST_PAYMENTS` | Allow simulated payments in development |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Where uploads go and how large they may be |
| `MEDIA_DIR` | Where videos and their converted files go on disk |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Only needed if FFmpeg is not on the PATH |
| `CLOUDINARY_URL` | Store and convert new videos on Cloudinary instead of on disk |

### Website variables

`NEXT_PUBLIC_BACKEND_URL` (API address), `NEXT_PUBLIC_RAZORPAY_KEY` (public key id), and optionally
`NEXT_PUBLIC_SOCKET_URL` and `NEXT_PUBLIC_FIREBASE_*`. See the example file.

### External services

- **E-mail:** turn on 2-step verification for the Gmail account, create an app password, and use it as
  `EMAIL_PASS`. Without working e-mail, development prints messages (including verification links) in the
  server terminal. In production e-mail registration needs it.
- **Google sign-in:** in the Firebase console enable the Google provider and add your website's domain
  under Authentication → Settings → Authorized domains. No service account key is needed.
- **Video storage:** without `CLOUDINARY_URL`, videos are converted by FFmpeg and kept on the server's disk.
  With it, the browser uploads straight to a (free) Cloudinary account, which converts and delivers them.
  Check an account with `cd server && npm run check:cloudinary`.
- **Payments:** Razorpay test keys. Without them the pay button is disabled.

## Running

```bash
# 1. MongoDB (skip if you already run one). Keeps data in server/.data
cd server && npm run db:local

# 2. API, in another terminal
cd server && npm run dev

# 3. Website, in another terminal
cd yourtube && npm run dev
```

Open http://localhost:3000. API health: http://localhost:5050/api/health

Other commands (in `server/`): `npm run make:admin -- you@example.com`,
`npm run migrate:users` (add `-- --apply` to change data), `npm run repair:counts`.

## User guide

1. **Register** (Sign in → Create account), then open the link in the e-mail. Or use **Sign in with Google**.
2. **Browse** on the home page: pick a chip such as Trending or Music, open **Explore**, or use the search
   box. The three dots on a video save it, add it to a playlist, share it or report it.
3. **Create a channel** with the camera button at the top. Open **Creator Studio** in the side menu (or your
   channel page) and drop in a video. It is listed for others once processing has finished; on the video's
   page you can change its details, visibility and thumbnail.
4. **Watch:** tap the middle to play or pause; double tap a side to skip 10 s; triple tap the middle for the
   next video, the left for comments, the right to leave.
5. **React:** like, dislike, save to Watch later, download (one a day on the Free plan), share, comment and reply. Use a second account to see subscriptions and notifications working: subscribe to a channel, comment on its videos and watch the bell.
6. **Library:** the Library page gathers History, Watch later, Liked videos, Playlists, Subscriptions and Downloads. Create a playlist from the three dots on a video or on the Playlists page; open it to rename it, change who can see it, reorder or share it. Use a second account to save it.
7. **Settings:** profile, picture, password and signed-in devices.

Shorts and an admin dashboard do not exist yet. The only admin abilities
today are API calls: changing roles, marking a channel verified, adding a video by URL and deleting comments.

### How the feeds are ordered

- **Recently uploaded:** newest first.
- **Popular:** views plus twice the likes.
- **Trending:** views and likes, divided by the video's age, so new activity counts for more.
- **Related (next to a video):** a shared category, channel, tags and words in the title raise a video;
  your own viewing habits raise it a little, and videos you have already watched go down.
- **For you:** every video gets a score from fixed rules (`server/services/recommendations.js`, weights in `WEIGHTS`):
  its category matches your favourite categories (+3, less for the 2nd and 3rd); each of your favourite tags it has
  (+0.8, at most three); it is from a channel you subscribe to (+2.5) or watch a lot (+1.2); its popularity (log of views, ×1)
  and newness (+2, fading over weeks). Your taste comes from your last 100 watched videos weighted by how much you really
  watched (a few seconds counts for nothing), your likes (counted twice) and your subscriptions. A video you watched to the
  end goes down (-10), one you only started goes down a little (-2). Each video in the feed shows the strongest reason.
  These are fixed, readable rules, not machine learning; to try another method, replace the scoring function and keep the
  rest.

## Authentication and authorization

- Passwords are stored as bcrypt hashes.
- Sign-in returns an **access token** (15 minutes, kept in memory) and sets a **refresh token** in an
  `httpOnly` cookie (30 days). The refresh token changes each time it is used; if an old one reappears the
  session is ended.
- Google sign-ins are checked on the server against Google's public keys.
- The server takes the user's identity from the token. It checks ownership before changing anything.
- Roles are `user` and `admin`; suspended accounts are refused.
- Private, draft and not-yet-published videos are visible only to their owner (and admins). 18+ videos need
  a signed-in viewer. Unlisted videos open by link but are never listed.

## Documentation

- [API endpoints](docs/API.md)
- [Database design](docs/DATABASE.md)
- [Deployment](DEPLOYMENT_GUIDE.md)
- [Original audit](docs/PROJECT_AUDIT.md)

## Testing

```bash
cd server && npm test                 # API tests on a temporary database
cd yourtube && npm run typecheck && npm run lint && npm run build
cd yourtube && npm run test:e2e       # needs Google Chrome; ports 3100 and 5055 free
```

## Security

Secrets live only in ignored `.env` files. Inputs are validated, sign-in attempts are limited, only listed
websites may call the API, uploads are limited by size, checked to really be videos or images and renamed, and errors do not reveal
internals. Security headers and a wider hardening pass are planned (Phase 14).

## Known limitations

- Without Cloudinary, videos are on the server's disk and are lost when a free host redeploys. Profile
  pictures are always on the disk.
- Video addresses are signed. Local ones expire after a few hours; Cloudinary ones do not expire, so someone
  who already has one can keep using it after the video is made private.
- Videos uploaded before this version play from their original file, which stays public by address.
- Local conversion handles one video at a time.
- Visitors who are not signed in are told apart by network address and browser, so people sharing both count
  as one viewer.
- Subtitles are only those a creator uploads; there is no automatic captioning.
- Video calls use the public PeerJS server and no TURN server, so some networks cannot connect.
- Presence shows every signed-in user who is online; there is no friends list.

## Future enhancements

See the [roadmap](docs/ROADMAP.md).

## Contributors and acknowledgements

Developed by Sarthak Rana. Built with the open-source libraries listed in each `package.json`.
