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

### Unverified (not yet checked)
- New reply played from OpenAI mp3 (8b above).
- In the browser UI: the first message in a new chat creates the chat and the URL changes to
  `/chat/:id`. (Only the API was checked; in the browser, the message was sent in an
  existing chat.)
- In the browser UI: delete with confirm; deleting the open chat returns to `/chat`.
- A failed first message in a new chat deletes the empty chat again.
- The frontend's 100 s send timeout and the "reloading this chat" recovery.
- Loading and error states in the sidebar and thread (only the normal state was seen in a
  screenshot).
- Voice input (SpeechRecognition) in a real browser.
- `HISTORY_LIMIT` / `MAX_HISTORY_CHARS` cutting a long chat: checked only by calling the
  helper directly, not end to end.
