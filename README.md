# MentorMate

MentorMate is a chat app where you talk to an AI mentor. Conversations are
saved as separate chats you can list, reopen and delete. You type (or dictate,
in browsers that support speech recognition) a question; the backend sends it
to Google Gemini together with the recent conversation, saves the question and
the reply in MongoDB, and returns the reply with spoken audio from OpenAI
text-to-speech. If server audio is unavailable, the browser reads the reply
aloud instead.

## Architecture

```
browser (React, Vite)                     backend (Node.js, Express 5)               external
─────────────────────                     ───────────────────────────                ────────
AuthPage ── POST /api/auth/signup|login ─▶ zod ─▶ authController (bcrypt, JWT 1h) ─▶ MongoDB users
ChatPage
  sidebar ─ GET  /api/chats ─────────────▶ JWT ─▶ chatController ──────────────────▶ MongoDB chats
          ─ DELETE /api/chats/:id
  thread  ─ GET  /api/chats/:id ─────────▶   owner check (else 404) ───────────────▶ MongoDB messages
          ─ POST /api/chats  (first message of a new chat)
          ─ POST /api/chats/:id/messages ▶   1. load last HISTORY_LIMIT messages
                                             2. Gemini generateContent, with retry ─▶ Google Gemini
                                             3. save user message + reply, bump chat
                                             4. OpenAI /v1/audio/speech ───────────▶ OpenAI TTS
          ◀── { chat, userMessage, modelMessage, audio: base64 mp3 | null }
  plays a NEW reply once (mp3, or speechSynthesis if audio is null / playback fails)
```

- **Frontend:** `frontend/mentormate`. Routes: `/` (login/signup) and `/chat/:chatId?`
  (guarded; redirects to `/` without a token). In development, Vite proxies `/api` to
  `http://localhost:5001` (override with `API_PROXY_TARGET`).
- **Backend:** `backend/src`. `app.js` builds the Express app and `server.js` connects to
  MongoDB and starts it. `config/config.js` loads `backend/.env` and checks it;
  `routes/` → `middleware/` (auth, validation, rate limits, errors) → `controllers/` →
  `services/` (`gemini.js`, `history.js`, `tts.js`) and `models/` (User, Chat, Message).
- **Security middleware:** helmet, CORS allowlist, JSON body limit 16 kB, rate limits
  (per IP: 10 / 15 min on `/api/auth`, 120 / min on `/api/chats`, 30 / min on sending a
  message), and a global error handler that sends only generic messages.

## Setup

Requirements: Node.js 20.19+ and a MongoDB database (Atlas or local).

```bash
# backend
cd backend
cp .env.example .env      # fill in the values (see below); set PORT=5001 to match the Vite proxy
npm ci
npm run dev               # http://localhost:5001

# frontend (second terminal)
cd frontend/mentormate
npm ci
npm run dev               # http://localhost:5173, /api is proxied to :5001
```

If the backend runs on another port, start Vite with
`API_PROXY_TARGET=http://localhost:<port> npm run dev`.

## Environment variables (`backend/.env`)

| Name | Required | Default | Purpose |
|---|---|---|---|
| `MONGO_URI` | yes | — | MongoDB connection string. The server refuses to start without it. |
| `JWT_SECRET` | yes | — | Secret for signing JWTs. Use a long random value. The server refuses to start without it. |
| `PORT` | no | `5000` | Port the API listens on. The Vite dev proxy expects `5001`. |
| `CLIENT_ORIGIN` | no | `http://localhost:5173` | CORS allowlist; comma-separated list of allowed origins. |
| `TRUST_PROXY` | no | unset (trust no proxy) | Express `trust proxy`. Set it when the API runs behind a reverse proxy (e.g. Nginx) so `req.ip` and the per-IP rate limits use the real client IP: `1` (one proxy hop) or `loopback` (proxy on the same host). Avoid `true`: it trusts any `X-Forwarded-For`, so clients can dodge rate limits. |
| `GEMINI_API_KEY` | for chat | — | Google AI Studio key. Sent in the `x-goog-api-key` header. Without it sending a message returns 502. |
| `GEMINI_MODEL` | no | `gemini-3.5-flash-lite` | Gemini model name. Check available models with the ListModels endpoint. |
| `HISTORY_LIMIT` | no | `10` | How many previous messages of the chat are sent to Gemini as context. |
| `MAX_HISTORY_CHARS` | no | `8000` | Character cap on that history; older messages beyond it are dropped. |
| `GEMINI_TIMEOUT_MS` | no | `20000` | Timeout for each Gemini attempt. |
| `GEMINI_MAX_ATTEMPTS` | no | `3` | Attempts per message, including the first (see "Retry"). |
| `GEMINI_RETRY_BASE_MS` | no | `1000` | Retry backoff base: waits about this long, then twice as long, plus up to 25 % jitter. |
| `OPENAI_API_KEY` | for server audio | — | OpenAI key for TTS. Without it, replies have no server audio and the browser speaks them. |
| `TTS_ENABLED` | no | `true` | Set to `false` to skip OpenAI TTS (browser speech is used instead). |
| `TTS_MODEL` | no | `tts-1` | OpenAI TTS model. **OpenAI has scheduled `tts-1` to shut down on 2027-01-06**; change this before then. |
| `TTS_VOICE` | no | `nova` | OpenAI TTS voice. |
| `TTS_TIMEOUT_MS` | no | `15000` | Timeout for the single TTS request. |
| `AUTH_RATE_LIMIT` | no | `10` | Requests per IP per 15 minutes to `/api/auth`. |
| `CHATS_RATE_LIMIT` | no | `120` | Requests per IP per minute to `/api/chats`. |
| `SEND_RATE_LIMIT` | no | `30` | Messages sent per IP per minute (each calls Gemini and TTS). |

Frontend (shell environment when running Vite): `API_PROXY_TARGET`, default `http://localhost:5001`.

## Scripts

| Where | Script | What it does |
|---|---|---|
| `backend` | `npm start` | Run the API (`node src/server.js`). |
| `backend` | `npm run dev` | Run with nodemon (restarts on change). |
| `backend` | `npm run build` | Syntax-check every file in `src/` (`node --check`); there is no compile step. |
| `backend` | `npm run lint` | ESLint. |
| `backend` | `npm test` | Jest test suite (see "Testing"). No `.env` or keys needed. |
| `frontend/mentormate` | `npm run dev` | Vite dev server with `/api` proxy. |
| `frontend/mentormate` | `npm run build` | Production build into `dist/`. |
| `frontend/mentormate` | `npm run lint` | ESLint. |
| `frontend/mentormate` | `npm run preview` | Serve the production build locally. |

## API

All `/api/chats` routes need `Authorization: Bearer <JWT>`. On `:id` routes, a malformed id
returns **400**, and a chat that doesn't exist **or belongs to another user** returns
**404 `Chat not found`**.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/health` | — | 200 `{ "status": "ok" }` when MongoDB is connected, else 503 `{ "status": "unavailable" }`. No auth, no rate limit; not under `/api`. |
| POST | `/api/auth/signup` | `username` (3–30), `email`, `password` (8–128) | 201 `{ token, user }`; 409 if the account exists |
| POST | `/api/auth/login` | `email`, `password` (non-empty) | 200 `{ token, user }`; 401 `Invalid email or password` |
| POST | `/api/chats` | — | 201 `{ chat: { _id, title: "New chat", createdAt, updatedAt } }` |
| GET | `/api/chats` | — | 200 `{ chats: [...] }`: my 20 most recently active chats, newest first |
| GET | `/api/chats/:id` | — | 200 `{ chat, messages: [{ _id, role: "user" \| "model", content, createdAt }] }`, oldest first |
| POST | `/api/chats/:id/messages` | `content` (1–2000 after trimming) | 200 `{ chat, userMessage, modelMessage, audio }` (`audio` is base64 mp3 or `null`); 502 `The mentor is unavailable right now. Please try again.` if Gemini fails (nothing is saved) |
| DELETE | `/api/chats/:id` | — | 204; the chat and its messages are deleted |

Validation errors return 400 `{ error: "Invalid input", details: [{ field, message }] }`.

## How history and context work

- **Storage:** each chat is a `Chat` document (`userId`, `title`, `createdAt`, `updatedAt`);
  each message is a `Message` (`chatId`, `role` `user` | `model`, `content`, `createdAt`).
  Indexes: `Chat { userId, updatedAt }`, `Message { chatId, createdAt }`.
- **Title:** set from the first 40 characters of the chat's first user message.
- **Context sent to Gemini:** the chat's last `HISTORY_LIMIT` messages, oldest first, as
  `contents` with roles `user` / `model`, followed by the new user message. Whole messages
  are kept from newest to oldest while their total length fits in `MAX_HISTORY_CHARS`; a
  leading `model` turn is dropped so the conversation starts with `user`. The mentor
  persona is sent in `system_instruction`, never in `contents`. Messages older than that
  window are not sent, so the mentor can forget early details of long chats.
- **Saving:** Gemini is called first. Only after it succeeds are the user message and the
  reply saved, and the chat's `updatedAt` bumped (which moves it to the top of the list).
  A failed call saves nothing.
- **Retry:** a Gemini call is retried on timeouts, network errors and HTTP 429/500/503,
  up to `GEMINI_MAX_ATTEMPTS` attempts with about 1 s and then 2 s of backoff (plus up to
  250 ms of jitter). Other errors (400/401/403/404, an empty reply) are not retried. Each
  failed attempt is logged with its number and HTTP status; the key and the prompt are
  never logged.
- **Timeouts:** with default settings the backend's worst case is about 79 s
  (3 × 20 s Gemini + ~3.5 s backoff + 15 s TTS). The frontend waits 100 s for a reply; if it
  gives up first, it reloads the chat so a reply saved late still appears. Raise the
  frontend's `SEND_TIMEOUT_MS` (`src/api/chats.js`) if you raise the backend timeouts.
- **Voice:** only a reply received in the current session is played, once. Opening a chat
  or refreshing the page never plays or speaks anything, and stored history has no audio.

### Messages from before chats existed

Phase 1 stored messages as `{ userId, text, isMentor }` with no `chatId`. They stay in the
`messages` collection but are ignored: every query filters on `chatId`, so they never
appear in the app or reach Gemini. To remove them, run once in `mongosh`:

```js
db.messages.deleteMany({ chatId: { $exists: false } })
```

## Testing

```bash
cd backend
npm ci
npm test            # ~5 s; add -- --runInBand to run files one at a time
```

`npm test` needs no `.env`, no keys and no network. It runs 120 tests (Jest + Supertest)
against the real Express app and real Mongoose models:

- **Database:** [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server)
  starts a throwaway MongoDB in memory for the run. Each test file gets its own database.
  The MongoDB binary is downloaded on the first run and cached.
- **Gemini and OpenAI are mocked at the HTTP layer** with [nock](https://github.com/nock/nock),
  so the real `services/gemini.js` and `services/tts.js` run: request bodies, headers,
  the retry loop and the timeouts are all exercised; only the remote servers are fake. All
  other network access is blocked, so a test can't reach a real API by accident.
- **Configuration:** `backend/.env` is never read under test (`NODE_ENV=test`).
  `tests/setupEnv.js` sets fake keys, a 5 ms retry backoff and 200 ms timeouts so the
  suite is fast, and high rate limits. `rate-limit.test.js` uses the real defaults.

| Area | File | Tests |
|---|---|---|
| Signup/login validation, duplicate users, generic login error, JWT required on every chat route | `auth.test.js` | 46 |
| Another user's chat is 404; malformed id is 400; data unchanged | `ownership.test.js` | 11 |
| Saving and loading, failed Gemini saves nothing, titles, list order and limit, delete | `persistence.test.js` | 10 |
| History sent to Gemini, persona only in `system_instruction` | `context.test.js` | 4 |
| `HISTORY_LIMIT` and `MAX_HISTORY_CHARS` end to end | `context-limits.test.js` | 5 |
| Retry: which errors retry, attempt counts, recovery, no secrets in logs | `retry.test.js` | 14 |
| Message and signup validation, unknown fields stripped, body limits | `validation.test.js` | 15 |
| TTS success and failure, TTS disabled | `tts.test.js`, `tts-disabled.test.js` | 5 |
| Phase 1 messages without `chatId` never surface | `legacy.test.js` | 1 |
| Rate limits at the real defaults | `rate-limit.test.js` | 1 |
| Startup guards (missing env, unreachable database) | `startup.test.js` | 4 |
| `/health`: 200/503, no auth, not rate-limited | `health.test.js` | 4 |

**CI:** `.github/workflows/ci.yml` runs install, lint, build and `npm test` for the backend,
and install, lint and build for the frontend, on every push and pull request. It needs no
secrets.

The frontend has no automated tests yet; its behaviour was checked by hand in headless
Chrome (see [CLAIMS.md](CLAIMS.md)).

## Deploy (free: Render + Vercel)

The backend runs as a free [Render](https://render.com) web service (`render.yaml`), and the
frontend as a static [Vercel](https://vercel.com) site (`frontend/mentormate/vercel.json`).
The frontend keeps calling `/api` on its own domain, and Vercel forwards those calls to
Render. To the browser everything is same-origin, so CORS needs no changes.

```
browser ──▶ https://<project>.vercel.app ──┬─ /assets/*, /, /chat/... ─▶ static files (index.html fallback)
                                           └─ /api/*  (Vercel rewrite) ─▶ https://<service>.onrender.com/api/*
Render health check ─▶ https://<service>.onrender.com/health
```

### Steps
1. **MongoDB Atlas**
   - Create a database user with a strong password.
   - Copy the connection string and include a database name, e.g.
     `mongodb+srv://<user>:<password>@<cluster>/mentormate?...`.
   - Under **Network Access**, allow `0.0.0.0/0`. Render's free plan has no fixed outbound
     IP addresses, so the cluster must accept connections from anywhere; the password is
     the protection.
2. **Render (backend)**
   - In the dashboard, choose **New → Blueprint** and select this repository. Render reads
     `render.yaml` and creates the `mentormate-api` service on the free plan.
   - When asked, enter `MONGO_URI` and `GEMINI_API_KEY`. `CLIENT_ORIGIN` and
     `OPENAI_API_KEY` can stay empty for now. `JWT_SECRET` is generated by Render.
   - Wait for the deploy, then open `https://<service>.onrender.com/health`. It should
     return `{"status":"ok"}`. Note the service URL.
3. **Point the frontend at the backend**
   - In `frontend/mentormate/vercel.json`, replace `YOUR-RENDER-SERVICE.onrender.com` with
     your service host, then commit and push.
4. **Vercel (frontend)**
   - **Add New → Project**, import the repository, and set **Root Directory** to
     `frontend/mentormate`. Vite is detected; the build command is `npm run build` and the
     output is `dist`. No environment variables are needed.
   - Deploy and note the URL, e.g. `https://<project>.vercel.app`.
5. **Back on Render**
   - Under **Environment**, set `CLIENT_ORIGIN` to the Vercel URL (no trailing slash).
     Saving redeploys the service.
6. **Smoke test**
   - Open the Vercel URL, sign up, start a chat and send a message.
   - Refresh on `/chat/<id>`; the chat should reload (this checks the `index.html` fallback).
7. **Check the client IP behind both proxies** (see "Client IP and `TRUST_PROXY`" below).

### Render environment variables

| Variable | Required | Set in | Demo value |
|---|---|---|---|
| `MONGO_URI` | yes | Render dashboard (asked at creation) | secret |
| `JWT_SECRET` | yes | `render.yaml` (`generateValue`) | random 256-bit value generated by Render |
| `GEMINI_API_KEY` | yes, for chat | Render dashboard | secret |
| `CLIENT_ORIGIN` | recommended | Render dashboard | `https://<project>.vercel.app` |
| `TRUST_PROXY` | yes | `render.yaml` | `1` |
| `TTS_ENABLED` | no | `render.yaml` | `false` (the browser reads replies aloud) |
| `OPENAI_API_KEY` | only if `TTS_ENABLED=true` | Render dashboard | secret |
| `GEMINI_MODEL` | no | `render.yaml` | `gemini-3.5-flash-lite` |
| `NODE_VERSION` | no | `render.yaml` | `22` |
| `NODE_ENV` | no | `render.yaml` | `production` (also makes `npm ci` skip dev dependencies) |
| `PORT` | — | set by Render | — |

The other settings (`HISTORY_LIMIT`, `MAX_HISTORY_CHARS`, `GEMINI_TIMEOUT_MS`,
`GEMINI_MAX_ATTEMPTS`, `GEMINI_RETRY_BASE_MS`, `TTS_MODEL`, `TTS_VOICE`, `TTS_TIMEOUT_MS`,
`AUTH_RATE_LIMIT`, `CHATS_RATE_LIMIT`, `SEND_RATE_LIMIT`) are optional. Their defaults are
listed under "Environment variables" above; add any of them in the Render dashboard to change
them. Vercel needs no environment variables: the backend URL lives in `vercel.json`.

### Things to know about the free tiers
- **The backend sleeps.** A free Render web service spins down after 15 minutes without
  traffic, and the next request takes about a minute while it starts again
  ([Render FAQ](https://render.com/docs/faq)). The first page load after a quiet period is
  slow; after that it is normal.
- **Vercel's proxy waits at most 120 seconds** for the backend
  ([Vercel limits](https://vercel.com/docs/limits)). A normal reply takes well under that,
  and the backend's own worst case is about 79 s. If a message is the very first request to
  a sleeping backend, waking (about a minute) plus a slow reply can exceed it. The frontend
  then shows "The reply is taking longer than expected" and reloads the chat, so a reply that
  was saved still appears.
- **Restarts reset rate limits.** Free services can be restarted at any time, and the rate
  limits are kept in memory. Free accounts get 750 instance hours per month.
- **Voice is off** in the demo (`TTS_ENABLED=false`). To turn on OpenAI voice, set
  `TTS_ENABLED=true` and `OPENAI_API_KEY` in the Render dashboard.

### Client IP and `TRUST_PROXY`
Requests pass through two proxies: Vercel, then Render's own load balancer.
- **Vercel** sets `X-Forwarded-For` to the visitor's IP and replaces any value the visitor
  sent.
- **Render** appends the address it received the request from, which here is Vercel's.

So the backend receives `X-Forwarded-For: <visitor>, <vercel>`.

**With `TRUST_PROXY=1`, Express uses the last address: Vercel's, not the visitor's.**
- Visitors who reach the backend through the same Vercel address share one rate-limit
  budget. For example, 10 login attempts per 15 minutes would be shared across them.
- The upside is that nobody can fake their IP.

**`TRUST_PROXY=2` would use the visitor's IP.**
- But the service's `onrender.com` URL is also reachable directly. Anyone calling it
  directly can put a fake address in `X-Forwarded-For` and pick their own rate-limit key.
- The number of hops Render adds isn't documented, so check before changing it:
  1. From one network, make 11 failed login attempts through the Vercel URL; the 11th
     returns 429.
  2. Straight away, try once from a different network (for example a phone hotspot).
  3. If that is also 429, visitors share a limit. Weigh the trade-off above before switching
     to `2`.
- Never use `true`.

## Status

See [CLAIMS.md](CLAIMS.md) for what has been verified and how.

### Implemented
- Signup and login with bcrypt-hashed passwords and 1-hour JWTs; route guard; logout.
- Chats per user: create, list (20 most recent), reopen, delete; owner checks (404 for
  other users' chats).
- Gemini replies with the recent conversation as context and the persona in
  `system_instruction`; retry with backoff on transient failures.
- Messages are saved only after Gemini succeeds.
- OpenAI TTS audio for new replies, played once; browser `speechSynthesis` fallback.
- Voice input via the browser's SpeechRecognition (Chrome/Edge/Safari only).
- Input validation, CORS allowlist, helmet, rate limiting, generic error responses,
  startup checks for required env vars.

### Not implemented / known limitations
- **Token stored in `localStorage`:** readable by any script on the page, so an XSS bug
  would expose it. There are no refresh tokens; after 1 hour the user must log in again.
- **Limited context:** only the last `HISTORY_LIMIT` messages (and at most
  `MAX_HISTORY_CHARS` characters) are sent; there is no summarising of older messages.
- **Chat list:** only the 20 most recent chats are listed; no pagination, search or rename.
- **Audio is not stored:** history and reloaded chats have no audio.
- **No streaming:** the reply appears all at once after Gemini (and TTS) finish.
- **Rate limits are in memory:** per process, reset on restart, and not shared between
  multiple instances.
- **Saving is not transactional:** the user message and reply are inserted together but
  not in a transaction.
- **Tests cover the backend only:** the frontend has no automated tests, and no test
  calls the real Gemini or OpenAI APIs.
- **Deployment is configured but not yet tried:** `render.yaml` and `vercel.json` (see
  "Deploy") have been checked locally only. There is no Dockerfile, Nginx or PM2 config.
- **TTS model:** the default `tts-1` is scheduled to shut down on 2027-01-06.
