# Database design

MongoDB, defined in `server/models/`. All collections have `createdAt` and `updatedAt`.

```mermaid
erDiagram
  users ||--o{ sessions : "signs in"
  users ||--o{ authtokens : "has"
  users ||--o{ videos : uploads
  users ||--o{ comments : writes
  users ||--o{ notifications : receives
  videos ||--o{ videodailies : "measured by day"
  users ||--o{ channelblocks : hides
  videos ||--o{ comments : has
  users ||--o{ likes : gives
  videos ||--o{ likes : receives
  users ||--o{ dislikes : gives
  videos ||--o{ dislikes : receives
  users ||--o{ watchlaters : saves
  videos ||--o{ watchlaters : "saved in"
  users ||--o{ histories : watched
  videos ||--o{ histories : "appears in"
  users }o--o{ videos : downloaded
  users ||--o{ playlists : owns
  playlists ||--o{ playlistitems : contains
  videos ||--o{ playlistitems : "listed in"
  users ||--o{ reports : files
  users ||--o{ uploadsessions : starts
  users ||--o{ subscriptions : follows
  users ||--o{ subscriptions : "followed by"
  videos ||--o{ captions : has
  videos ||--o{ viewlogs : "counted by"
  videos ||--o| uploadsessions : "being uploaded"
  videos ||--o{ reports : receives
```

| Collection | Important fields | Indexes |
|---|---|---|
| `users` | email, username, passwordHash, firebaseUid, emailVerified, role, status, channelname, description, banner, socialLinks, commentsOnByDefault, notificationPrefs, subscriberCount, verified, downloads, plan, historyPaused | unique `email`; unique `username` |
| `sessions` | user, tokenHash, previousHash, userAgent, expiresAt | `user`; expiry (auto delete) |
| `authtokens` | user, type (verify, reset, otp), hash, attempts, expiresAt | `user+type`, `hash`; expiry |
| `videos` | videotitle, description, category, tags, duration, visibility, status, publishAt, publishedAt, audience, language, license, commentsEnabled, notifiedAt (set when subscribers were told), media (where the files are), processing (state, progress, error, attempts), uploader, videochanel, views, watchSeconds, Like, Dislike | `createdAt`; `uploader+createdAt`; `userId+createdAt`; `category+createdAt`; `processing.state` |
| `captions` | videoid, language, label, content (WebVTT) | `videoid+createdAt` |
| `subscriptions` | subscriber, channel | unique `subscriber+channel`; `channel` |
| `videodailies` | videoid, owner, day (UTC), views, watchSeconds, sources (views by origin) | unique `videoid+day`; `owner+day` |
| `viewlogs` | videoid, viewer, watched, lastPingAt, counted | unique `videoid+viewer`; expires 24 hours after creation |
| `uploadsessions` | owner, videoid, provider, extension, size, received, expiresAt | `owner`; `expiresAt` |
| `playlists` | owner, title, description, visibility (public, unlisted, private) | `owner+updatedAt`; `owner+visibility` |
| `playlistitems` | playlist, videoid, position (order in the list) | unique `playlist+videoid`; `playlist+position+createdAt` |
| `savedplaylists` | user, playlist | unique `user+playlist` |
| `reports` | reporter, videoid, reason, details, status | unique `reporter+videoid`; `status+createdAt` |
| `comments` | videoId, userId, text, city, likes, dislikes, likedBy, dislikedBy, parentId, depth, replyCount, pinned, editedAt | `videoId+createdAt`; `videoId+parentId+createdAt`; `parentId+createdAt` |
| `commentreports` | reporter, commentid, videoid, reason, details, status | unique `reporter+commentid` |
| `channelblocks` | channel (owner), blocked (hidden person) | unique `channel+blocked` |
| `notifications` | user, type, actor, video, comment, key, read, createdAt | `user+createdAt`; `user+read`; unique `user+key` where a key exists (likes and subscribers are told once); expires after 90 days |
| `likes`, `dislikes`, `watchlaters` | viewer, videoid | unique `viewer+videoid` |
| `histories` | viewer, videoid, watchedAt, position, watchSeconds | `viewer+watchedAt`, `viewer+videoid` |

A channel is part of its user record. `Like`, `Dislike`, `views`, `watchSeconds` and `subscriberCount` are stored totals;
`videochanel` is a copy of the channel name, updated when the channel is renamed.

Video files are never stored in MongoDB: a video record holds file names (or the Cloudinary public id).
Records from before processing existed have `filepath` or `videoUrl` and none of the publishing fields; they
count as public, published and ready.
