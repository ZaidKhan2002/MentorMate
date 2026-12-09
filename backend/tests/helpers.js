// Shared test helpers. Gemini and OpenAI are mocked at the HTTP layer with
// nock, so the real services (request building, headers, retry loop,
// timeouts) run; only the remote servers are fake.
const mongoose = require('mongoose');
const nock = require('nock');
const request = require('supertest');

const GEMINI_HOST = 'https://generativelanguage.googleapis.com';
const OPENAI_HOST = 'https://api.openai.com';
const PERSONA = 'You are a mentor for Mentormate, providing concise, helpful advice.';
const GENERIC_502 = 'The mentor is unavailable right now. Please try again.';
const MP3_BYTES = Buffer.from('ID3-mock-mp3-bytes');

// No real network: only Supertest's local server is reachable.
nock.disableNetConnect();
nock.enableNetConnect(/^(127\.0\.0\.1|localhost|\[::1\]|::1)(:\d+)?$/);

const app = () => require('../src/app');
const api = () => request(app());
const auth = (token) => ({ Authorization: `Bearer ${token}` });

const connectTestDb = async () => {
  app(); // register models before building their indexes
  const dbName = `t_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await mongoose.connect(process.env.TEST_MONGO_URI, { dbName });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
};

const closeTestDb = async () => {
  nock.abortPendingRequests();
  nock.cleanAll();
  // nock patches Node's shared http module; deactivate it so it can't catch
  // requests from the next test file that runs in this Jest worker.
  nock.restore();
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};

const clearDb = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
};

let userCounter = 0;
const signup = async (overrides = {}) => {
  userCounter += 1;
  const tag = `${userCounter}${Date.now() % 100000}`;
  const user = { username: `user${tag}`, email: `user${tag}@example.com`, password: 'correct-horse-9', ...overrides };
  const res = await api().post('/api/auth/signup').send(user);
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...user, token: res.body.token, id: res.body.user.id };
};

const createChat = async (token) => {
  const res = await api().post('/api/chats').set(auth(token));
  if (res.status !== 201) throw new Error(`createChat failed: ${res.status}`);
  return res.body.chat;
};

const sendMessage = (token, chatId, content) =>
  api().post(`/api/chats/${chatId}/messages`).set(auth(token)).send({ content });

const recordRequests = (scope) => {
  const calls = [];
  scope.on('request', (req, _interceptor, body) => {
    const headers = typeof req.getHeaders === 'function' ? req.getHeaders() : req.headers;
    calls.push({ path: req.path, headers, body: body ? JSON.parse(body) : null });
  });
  return calls;
};

const geminiPath = () => `/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL)}:generateContent`;
const geminiReply = (text) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] });

// Queue one Gemini behaviour per expected attempt, in order:
//   'text' or { text }          -> 200 with that reply
//   { status: 503 }             -> that HTTP error
//   { delayMs: 1000 }           -> 200, but too late (timeout)
//   { errorCode: 'ECONNRESET' } -> network error
//   { empty: true }             -> 200 with no candidates
// Returns { calls, scope }; calls records path, headers and parsed body.
const mockGemini = (...specs) => {
  const scope = nock(GEMINI_HOST);
  const calls = recordRequests(scope);
  for (const raw of specs) {
    const spec = typeof raw === 'string' ? { text: raw } : raw;
    let interceptor = scope.post(geminiPath());
    if (spec.delayMs) interceptor = interceptor.delay(spec.delayMs);
    // Must be a real Error: nock 14 silently drops a plain object, and the
    // request would only fail later by timing out.
    if (spec.errorCode) interceptor.replyWithError(Object.assign(new Error(`mock ${spec.errorCode}`), { code: spec.errorCode }));
    else if (spec.empty) interceptor.reply(200, { candidates: [] });
    else if (spec.status && spec.status !== 200) {
      interceptor.reply(spec.status, { error: { code: spec.status, status: spec.statusText || 'MOCK_ERROR', message: 'mock' } });
    } else interceptor.reply(200, geminiReply(spec.text ?? 'Mock mentor reply'));
  }
  return { calls, scope };
};

// One OpenAI TTS response: default 200 with MP3_BYTES; { status } for an
// error; { delayMs } to exceed TTS_TIMEOUT_MS.
const mockTts = (spec = {}) => {
  const scope = nock(OPENAI_HOST);
  const calls = recordRequests(scope);
  let interceptor = scope.post('/v1/audio/speech');
  if (spec.delayMs) interceptor = interceptor.delay(spec.delayMs);
  if (spec.status && spec.status !== 200) {
    interceptor.reply(spec.status, { error: { message: 'mock', type: 'insufficient_quota', code: 'insufficient_quota' } });
  } else interceptor.reply(200, MP3_BYTES, { 'Content-Type': 'audio/mpeg' });
  return { calls, scope };
};

// Captures console output (and keeps it out of the test report).
const captureLogs = () => {
  const lines = [];
  const fmt = (x) => (typeof x === 'string' ? x : (x && x.stack) || JSON.stringify(x));
  const spies = ['log', 'info', 'warn', 'error'].map((m) =>
    jest.spyOn(console, m).mockImplementation((...args) => lines.push(args.map(fmt).join(' ')))
  );
  return { lines, restore: () => spies.forEach((s) => s.mockRestore()) };
};

// Insert messages directly (oldest first) to build a long history quickly.
const seedMessages = async (chatId, items) => {
  const Message = require('../src/models/Message');
  const t0 = Date.now() - items.length * 1000 - 60000;
  await Message.insertMany(
    items.map(([role, content], i) => ({ chatId, role, content, createdAt: new Date(t0 + i * 1000) }))
  );
};

module.exports = {
  PERSONA, GENERIC_502, MP3_BYTES,
  api, auth, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage,
  mockGemini, mockTts, captureLogs, seedMessages, geminiPath,
};
