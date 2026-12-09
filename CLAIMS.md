# Claims

Each claim is marked **verified** (checked by running the code, evidence noted) or
**unverified** (not checked yet). Only verified claims should be repeated elsewhere.

## Phase 2: chat history and context (checked 2026-12-08)

How it was checked:
- The backend ran locally at commits f143d16 / eaa750a / 56b9baa with
  `GEMINI_MODEL=gemini-3.5-flash-lite`.
- It used a throwaway database on the project's Atlas cluster (`mentormate_p2_verify_<ts>`),
  dropped afterwards. The server's log confirmed the database name before any request.
- Requests came from a Node script; browser checks used headless Chrome (playwright-core).
- Result: 38 of 39 automated checks passed. The one failure was in the checking script
  itself (see claim 4).

| # | Claim | Status | Evidence |
|---|---|---|---|
| 1 | Chats and messages persist across logout/login and a server restart | verified | After logging in again (new token), and again after killing and restarting the server, `GET /api/chats/:id` returned the same 6 message ids. |
| 2 | The chat list shows only my chats, newest activity first | verified | A had 2 chats and B had 1; each list held only its owner's chats. The order was `[chat2, chat1]` after activity in chat2 and `[chat1, chat2]` after a new message in chat1. |
| 3 | Another user's chat returns 404 for read, send and delete; a malformed id returns 400 | verified | B got 404 `Chat not found` for GET, POST messages and DELETE on A's chat. `/api/chats/not-an-id` gave 400. A's chat still had all 6 messages. |
| 4 | Gemini receives the previous messages in order plus `system_instruction`; the persona is not in `contents` | verified | A temporary debug log (since removed) printed the request body. Roles were `user,model,user,model,user`, with "My name is Zed…" first and "Give me one short tip for lear…" third. `system_instruction` held the persona and `contents` did not; the key was not in the body. One automated check failed only because its pattern expected "learn" while the redacted text was cut at "lear"; the logged body shows the claim holds. |
| 5 | Context follows the conversation | verified | "My name is Zed…", then a Git question, then "What's my name?". The reply was "Your name is Zed!". |
| 6 | Gemini retries only transient failures, about 1 s then 2 s apart, then returns 502 with nothing saved | verified | Using a local stub: 503 gave 3 attempts with gaps of 1.06 s and 2.21 s, then 502. 400 gave 1 attempt ("not retryable"). Connection refused gave 3 attempts. The chat's message count didn't change, and the logs contained no key or prompt text. |
| 7 | Opening a chat or refreshing the page never plays audio or speaks | verified | Headless Chrome counted `HTMLMediaElement.play` and `speechSynthesis.speak` calls: 0 and 0 after opening a 6-message chat, after refreshing it, and after refreshing it with 8 messages. |
| 8a | A new reply is voiced exactly once | verified (fallback path) | Browser counts after one send: `speak` = 1, `play` = 0. OpenAI TTS failed (`status=429 credit_balance_exhausted/insufficient_quota`), so the server returned `audio: null` and the `speechSynthesis` fallback spoke the reply. |
| 8b | A new reply is voiced with OpenAI TTS mp3 | **unverified** | OpenAI returned `credit_balance_exhausted/insufficient_quota` on every request during this check. |
| 9 | Messages without `chatId` (Phase 1 shape) never show up and never reach Gemini | verified | Two such messages were inserted for user A. They did not appear in `GET /api/chats` or `GET /api/chats/:id`, and were in none of the 4 logged Gemini bodies. Both were still in the database (ignored, not deleted). |
| 10 | The chat title is the first 40 characters of the first user message | verified | Title was `My name is Zed. Please remember it for l`. |
| 11 | No double-send | verified | While a send was in flight, Send and the mic were disabled. Enter, then a forced click, then Enter produced exactly 1 POST. |
| 12 | A reply that takes 85 s passes through the Vite dev proxy | verified | A stub replied after 85 s, sent through Vite (`:5174`) to the backend; the response was 200 after 85.3 s. |
| 13 | `npm run lint` and `npm run build` pass in `backend` and `frontend/mentormate` | verified | Run on commit 56b9baa and again before the docs commit. |

## Phase 3: automated tests and browser checks (checked 2026-12-08)

### Backend test suite
`cd backend && npm test`: **116 passed, 0 failed**, 12 files.
- Parallel runs: about 4.5–6.7 s. Serial (`--runInBand`): 13.7 s.
- Repeated 5 times with the same result. `--detectOpenHandles` reported nothing.
- No real network: MongoDB is mongodb-memory-server (MongoDB 8.3.16, downloaded by the package).
- Gemini and OpenAI are mocked at the HTTP layer with nock; all other network access is
  blocked. The suite uses fake keys and never reads `backend/.env`.
- The same commands (`npm ci`, `lint`, `build`, `test`) also passed in a fresh clone in
  `/tmp` with no `.env`.

| # | Claim | Status | Evidence |
|---|---|---|---|
| 14 | Signup validation (password 8–128, username 3–30, email format), duplicate user → 409, wrong password and unknown email give the same 401 | verified | `auth.test.js` |
| 15 | Every `/api/chats` route (5) returns 401 for a missing, non-Bearer, malformed, wrong-signature, expired or `alg: none` token | verified | `auth.test.js`: 30 route × token cases |
| 16 | Another user's chat → 404 on GET, POST messages and DELETE, with no Gemini call; malformed id → 400; the owner's data is unchanged | verified | `ownership.test.js` |
| 17 | User and model messages are saved and returned in order; a failed Gemini call saves nothing and leaves the chat untouched | verified | `persistence.test.js` |
| 18 | Title is the first 40 characters (whitespace collapsed, emoji never split); later messages don't change it | verified | `persistence.test.js` |
| 19 | The list holds only my chats, sorted by `updatedAt` desc, at most 20 | verified | `persistence.test.js` |
| 20 | Gemini gets the previous messages in order with `user`/`model` roles and the new message last; the persona is only in `system_instruction`; the key is in the `x-goog-api-key` header, not the URL | verified | `context.test.js`, which checks the recorded request bodies and headers |
| 21 | `HISTORY_LIMIT` and `MAX_HISTORY_CHARS` cut a long chat end to end; a leading `model` turn is dropped; the new message doesn't count against the cap | verified | `context-limits.test.js`, through the API with `HISTORY_LIMIT=4` and `MAX_HISTORY_CHARS=50` |
| 22 | 503, 429, 500, timeout, ECONNRESET, ECONNREFUSED and ENOTFOUND → 3 attempts, then 502; 400, 401, 403, 404 and an empty reply → 1 attempt; 503 then 200 → 200; no key or prompt text in logs | verified | `retry.test.js` |
| 23 | `content` that is empty, whitespace-only, over 2000 characters or not a string → 400; unknown fields are stripped (they can't change role, chat or timestamps; `isAdmin`/`_id` are ignored at signup) | verified | `validation.test.js` |
| 24 | When OpenAI fails (429, 500, timeout), the reply is still saved and returned with `audio: null`; `TTS_ENABLED=false` never calls OpenAI | verified | `tts.test.js`, `tts-disabled.test.js` (OpenAI mocked; see 8b) |
| 25 | Phase 1 messages without `chatId` never appear in any response or Gemini request | verified | `legacy.test.js` |
| 26 | The 11th auth request in 15 minutes and the 31st send in a minute get 429 (real default limits); a limited send never reaches Gemini | verified | `rate-limit.test.js` |
| 27 | The server refuses to start without `MONGO_URI`/`JWT_SECRET`, and exits before listening if MongoDB is unreachable, without printing URI credentials | verified | `startup.test.js` |

### Frontend in headless Chrome (against a stub API)
How it was checked:
- The real frontend (Vite dev server) talked to a **stub API** in the scratchpad that
  implements the documented `/api` contract in memory and can be switched into failure modes.
- These checks cover **frontend behaviour only**. The real backend's contract is covered by
  the test suite above.
- Result: 22 of 22 checks passed.
- Two frontend bugs found on the first run were fixed in commit b14b3ae:
  - every chat switch refetched the chat list
  - the timeout notice stayed on screen after recovery.

| # | Claim | Status | Evidence |
|---|---|---|---|
| 28 | The first message in a new chat creates it (POST `/api/chats`, then POST messages), the URL becomes `/chat/:id`, and the chat shows in the sidebar, active and titled | verified (stub API) | Request log: exactly `POST /api/chats \| POST /api/chats/:id/messages` |
| 29 | Opening a chat sends exactly one `GET /api/chats/:id` and doesn't refetch the list | verified (stub API) | Request log, after fix b14b3ae |
| 30 | Delete asks for confirmation. Cancel keeps the chat; OK deletes it. Deleting the open chat returns to `/chat` | verified (stub API) | Dialog dismissed, then accepted; request log and URL |
| 31 | A failed first message deletes the empty chat again; the URL goes back to `/chat` and the input text is restored | verified (stub API) | Request log: `POST /api/chats \| POST …/messages (502) \| DELETE /api/chats/:id` |
| 32 | A send error shows the error line, removes the pending bubble and restores the input | verified (stub API) | |
| 33 | Loading states: "Loading chats…" and "Loading chat…" (composer disabled meanwhile) | verified (stub API) | Delayed stub responses; screenshots |
| 34 | Error states: sidebar error plus Retry, thread error plus Retry (both recover), and "Chat not found." for an unknown id | verified (stub API) | Stub 500s and 404; screenshots |
| 35 | The frontend gives up after 100 s, shows "taking longer than expected", reloads the chat to show the late-saved reply, then clears the notice | verified (stub API) | Notice appeared at 100.2 s; the reply was shown and the notice cleared |

## Deploy config (checked 2026-12-09)
Checked locally only. No Render or Vercel account was used.

| # | Claim | Status | Evidence |
|---|---|---|---|
| 36 | `GET /health` returns 200 `{"status":"ok"}` with MongoDB connected and 503 `{"status":"unavailable"}` without it. It needs no auth, isn't rate-limited and isn't under `/api` | verified | `health.test.js` (4 tests); full suite now **120 passed, 0 failed** |
| 37 | With `NODE_ENV=production` (as in `render.yaml`), `npm ci` installs only runtime dependencies | verified | Fresh clone in `/tmp`: 118 packages. jest, supertest, nock, mongodb-memory-server, eslint and nodemon were not installed, and no test MongoDB was downloaded |
| 38 | The production install starts with the demo settings and serves the API | verified | Fresh clone, `NODE_ENV=production PORT=10000 TRUST_PROXY=1 TTS_ENABLED=false`, against a temporary local MongoDB. It connected before listening; `/health` returned 200; `/api/chats` without a token returned 401; signup returned 201 (native `bcrypt` works); helmet headers were present |
| 39 | `/health` reports a lost database | verified | Same run: after the temporary MongoDB was stopped, `/health` returned 503 `{"status":"unavailable"}` |
| 40 | `render.yaml` uses only documented Blueprint fields and has no secret values; `vercel.json` is valid JSON | verified | Parsed both files. Service keys were checked against Render's Blueprint reference. Secrets are `sync: false` or `generateValue` |

### Unverified (not yet checked)
- **8b:** a new reply played from OpenAI mp3. The OpenAI account balance is 0.
- Voice input (SpeechRecognition) in a real browser; it can't be driven in headless Chrome.
- After a timeout, the "mentor is still working" notice when the reloaded chat doesn't yet
  contain the reply. Only the case where the reply was already saved was checked.
- The GitHub Actions workflow on GitHub itself. The same commands passed locally in a clean
  clone, but the workflow hasn't run on GitHub yet (not pushed).
- The frontend checks above against the real backend. They were run against a stub API;
  the Phase 2 browser run against the real backend covered only claims 7, 8a and 11.
- **Deploy (Render + Vercel):**
  - Render accepting the Blueprint, building, and passing the `/health` check.
  - Vercel's `/api/*` rewrite to Render and the `index.html` fallback.
  - The real client IP behind Vercel and Render (`TRUST_PROXY`; see README "Deploy").
  - Cold-start time.
  - Atlas reachable from Render with `0.0.0.0/0`.
