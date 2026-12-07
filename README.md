# MentorMate

MentorMate is a chat app where you talk to an AI mentor. You type (or dictate,
in browsers that support speech recognition) a question; the backend asks
Google Gemini for a short mentoring reply, saves both messages in MongoDB, and
returns the reply with spoken audio from OpenAI text-to-speech. If server audio
is unavailable, the browser reads the reply aloud instead.

## Architecture

```
browser (React, Vite)                 backend (Node.js, Express 5)            external
─────────────────────                 ───────────────────────────             ────────
AuthPage ── POST /api/auth/signup ──▶ zod validation ─▶ authController ─────▶ MongoDB (users)
         ── POST /api/auth/login  ──▶   bcrypt + JWT (1h)
ChatPage ── GET  /api/messages    ──▶ JWT middleware ─▶ messageController ──▶ MongoDB (messages)
         ── POST /api/messages    ──▶   1. Gemini generateContent ─────────▶ Google Gemini
                                        2. save user message + reply
                                        3. OpenAI /v1/audio/speech ────────▶ OpenAI TTS
         ◀── { userMessage, mentorMessage, audio: base64 mp3 | null }
plays mp3 once, or speechSynthesis if audio is null / playback fails
```

- **Frontend:** `frontend/mentormate`. React Router with two routes: `/` (login/signup)
  and `/chat` (guarded; redirects to `/` without a token). In development, Vite proxies
  `/api` to `http://localhost:5000`.
- **Backend:** `backend/src`. `config/config.js` loads `backend/.env` and checks it;
  `routes/` → `middleware/` (auth, validation, rate limits, errors) → `controllers/` →
  `services/` (Gemini, TTS) and `models/` (User, Message).
- **Security middleware:** helmet, CORS allowlist, JSON body limit 16 kB, rate limits
  (10 requests / 15 min per IP on `/api/auth`, 30 / min on `/api/messages`), and a
  global error handler that sends only generic messages.

## Setup

Requirements: Node.js 20.19+ and a MongoDB database (Atlas or local).

```bash
# backend
cd backend
cp .env.example .env      # then fill in the values (see below)
npm ci
npm run dev               # http://localhost:5000

# frontend (second terminal)
cd frontend/mentormate
npm ci
npm run dev               # http://localhost:5173, /api is proxied to :5000
```

## Environment variables (`backend/.env`)

| Name | Required | Default | Purpose |
|---|---|---|---|
| `MONGO_URI` | yes | — | MongoDB connection string. The server refuses to start without it. |
| `JWT_SECRET` | yes | — | Secret for signing JWTs. Use a long random value. The server refuses to start without it. |
| `PORT` | no | `5000` | Port the API listens on. |
| `CLIENT_ORIGIN` | no | `http://localhost:5173` | CORS allowlist; comma-separated list of allowed origins. |
| `TRUST_PROXY` | no | unset (trust no proxy) | Express `trust proxy`. Set it when the API runs behind a reverse proxy (e.g. Nginx) so `req.ip` and the per-IP rate limits use the real client IP: `1` (one proxy hop) or `loopback` (proxy on the same host). Avoid `true`: it trusts any `X-Forwarded-For`, so clients can dodge rate limits. |
| `GEMINI_API_KEY` | for chat | — | Google AI Studio key. Sent in the `x-goog-api-key` header. Without it `POST /api/messages` returns 502. |
| `GEMINI_MODEL` | no | `gemini-3.6-flash` | Gemini model name. Check available models with the ListModels endpoint. |
| `OPENAI_API_KEY` | for server audio | — | OpenAI key for TTS. Without it, replies have no server audio and the browser speaks them. |
| `TTS_ENABLED` | no | `true` | Set to `false` to skip OpenAI TTS (browser speech is used instead). |
| `TTS_MODEL` | no | `tts-1` | OpenAI TTS model. **OpenAI has scheduled `tts-1` to shut down on 2027-01-06**; change this before then. |
| `TTS_VOICE` | no | `nova` | OpenAI TTS voice. |

## Scripts

| Where | Script | What it does |
|---|---|---|
| `backend` | `npm start` | Run the API (`node src/server.js`). |
| `backend` | `npm run dev` | Run with nodemon (restarts on change). |
| `backend` | `npm run build` | Syntax-check every file in `src/` (`node --check`); there is no compile step. |
| `backend` | `npm run lint` | ESLint. |
| `frontend/mentormate` | `npm run dev` | Vite dev server with `/api` proxy. |
| `frontend/mentormate` | `npm run build` | Production build into `dist/`. |
| `frontend/mentormate` | `npm run lint` | ESLint. |
| `frontend/mentormate` | `npm run preview` | Serve the production build locally. |

## API

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | `/api/auth/signup` | — | `username` (3–30), `email`, `password` (8–128) | 201 `{ token, user }`; 409 if the account exists |
| POST | `/api/auth/login` | — | `email`, `password` (non-empty) | 200 `{ token, user }`; 401 `Invalid email or password` |
| GET | `/api/messages` | Bearer JWT | — | All of the user's messages, oldest first |
| POST | `/api/messages` | Bearer JWT | `text` (1–2000 after trimming) | 200 `{ userMessage, mentorMessage, audio }` (`audio` is base64 mp3 or `null`); 502 if Gemini fails (nothing is saved) |

Validation errors return 400 `{ error: "Invalid input", details: [{ field, message }] }`.

## Status

### Implemented
- Signup and login with bcrypt-hashed passwords and 1-hour JWTs; `/chat` route guard; logout.
- Gemini chat with a fixed mentor system prompt.
- Messages are saved only after Gemini succeeds (no orphan user messages on a failed call).
- OpenAI TTS audio, played once per reply; browser `speechSynthesis` fallback when TTS is
  disabled, fails, or playback is blocked.
- Voice input via the browser's SpeechRecognition (Chrome/Edge/Safari only).
- Input validation, CORS allowlist, helmet, rate limiting, generic error responses,
  startup checks for required env vars.

### Not implemented / known limitations
- **No conversation context:** each message is sent to Gemini on its own; earlier messages
  are not included.
- **No separate chats:** there is no Chat model; each user has one flat message history.
  There is no "recent chats" list or way to start a new chat.
- **Token stored in `localStorage`:** readable by any script on the page, so an XSS bug
  would expose it. There are no refresh tokens; after 1 hour the user must log in again.
- **Audio is not stored:** reloading the page loses the audio for past replies.
- **Rate limits are in memory:** per process, reset on restart, and not shared between
  multiple instances.
- **Saving is not transactional:** the user message and reply are inserted together but
  not in a transaction; a database error between the two writes could leave one.
- **No tests** and no CI.
- **No deployment setup:** no Dockerfile, Nginx, PM2 or production config. In production
  the frontend `dist/` must be served and `/api` routed to the backend by your own setup.
- **TTS model:** the default `tts-1` is scheduled to shut down on 2027-01-06.
