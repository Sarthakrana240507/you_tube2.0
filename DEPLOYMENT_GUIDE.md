# Deployment

Website on Vercel, API on Render (or similar), database on MongoDB Atlas.
This version has not been deployed yet; follow these steps and check each one.

## 1. Database
Create a MongoDB Atlas cluster and user, allow your API host's network access, and copy the connection string.
(The cluster used earlier no longer exists.)

## 2. API (Render → New → Web Service)
- Root directory `server`, build `npm ci --omit=dev`, start `npm start`, health check `/api/health`
- Environment:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DB_URL` | Atlas connection string |
| `JWT_SECRET` | 48+ random characters |
| `CORS_ORIGINS` | your website address, e.g. `https://yourtube.vercel.app` |
| `APP_URL` | the same website address |
| `TRUST_PROXY` | `2` (Vercel forwards sign-in requests through Render's proxy) |
| `EMAIL_USER`, `EMAIL_PASS` | working Gmail app password |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | optional |

The server refuses to start in production without `DB_URL`, `JWT_SECRET` and `CORS_ORIGINS`.

## 3. Website (Vercel)
- Root directory `yourtube`, framework Next.js
- `NEXT_PUBLIC_BACKEND_URL` = the API address (needed at build time)
- `NEXT_PUBLIC_RAZORPAY_KEY` optional

## 4. Google sign-in
Firebase console → Authentication → Settings → Authorized domains → add the website's domain.

## 5. Check
Register, click the e-mailed link, sign in, reload the page, upload a video.

**Storage warning:** uploaded files are written to the server's disk. Free hosts erase it on each deploy.
Cloud storage arrives in Phase 3.
