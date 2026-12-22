# YourTube 2.0 – Development Roadmap

**Completion rule:** a phase must be implemented, connected end to end, tested and documented before the
next one starts. Features that need external credentials are built and tested as far as possible, and the
missing live test is recorded in [PROGRESS.md](PROGRESS.md).

| Phase | Scope | Main deliverables | External needs |
|---|---|---|---|
| 0 | Audit and foundation | Config, validation, errors, logging, health, one API client, layout, theme, fixed bugs, tests | MongoDB |
| 1 | Authentication and users | Verified Firebase + e-mail/password, JWT + refresh, roles, reset, OTP, profile | Firebase, SMTP |
| 2 | Home and discovery | Feeds, categories, cards with menu, infinite scroll, skeletons, basic playlists and reports | – |
| 3 | Upload and management | Storage adapter, FFmpeg pipeline, HLS, thumbnails, visibility, scheduling | FFmpeg, Cloudinary |
| 4 | Player and watch | Controls, quality, captions, progress, view de-duplication, related, Subscribe button | – |
| 5 | Social | Reactions, threaded comments, moderation, subscriptions, notifications | – |
| 6 | Channels and Creator Studio | Channel pages, dashboard, analytics from recorded events | – |
| 7 | Playlists and library | Playlists with visibility, ordering, sharing and saving; library page; history controls; rule-based, explained recommendations | – |
| 8 | Shorts | Vertical player on the same video pipeline | – |
| 9 | Live and real time | Live streaming adapter, chat, improved video call | Media server, TURN |
| 10 | Search | Filters, suggestions, search history, scoring | – |
| 11 | Notifications and settings | E-mail preferences, settings pages, accessibility | SMTP |
| 12 | Admin and moderation | Admin dashboard, reports, audit logs | – |
| 13 | Premium | Configurable plans, Razorpay orders and webhooks | Razorpay test keys |
| 14 | Production readiness | Security hardening, indexes, caching, deployment config | Hosting |
| 15 | Final QA | Full test suite, test report, final README | – |

## Controls hidden until their phase

These did nothing before the upgrade, so they are not shown until they work.

| Control | Returns in |
|---|---|
| Channel tabs other than Videos and About | Phases 6–9 |
| Voice search | Phase 10 |
| Playback and privacy settings (the notification choices already live on the Notifications page) | Phase 11 |
| Report, Help and feedback | Phase 12 |
