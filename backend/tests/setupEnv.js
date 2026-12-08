// Runs before every test file, before the app is loaded. Tests never read
// backend/.env (config.js skips it when NODE_ENV=test) and use fake keys.
// A test file can override any of these at its top, before requiring the app.
process.env.NODE_ENV = 'test';

// Start from a known state: drop any app setting inherited from the shell.
[
  'PORT', 'CLIENT_ORIGIN', 'TRUST_PROXY', 'GEMINI_MODEL', 'HISTORY_LIMIT', 'MAX_HISTORY_CHARS',
  'GEMINI_TIMEOUT_MS', 'GEMINI_MAX_ATTEMPTS', 'GEMINI_RETRY_BASE_MS', 'TTS_ENABLED', 'TTS_MODEL',
  'TTS_VOICE', 'TTS_TIMEOUT_MS', 'AUTH_RATE_LIMIT', 'CHATS_RATE_LIMIT', 'SEND_RATE_LIMIT',
].forEach((name) => delete process.env[name]);

Object.assign(process.env, {
  JWT_SECRET: 'test-jwt-secret',
  MONGO_URI: 'mongodb://not-used-by-tests', // tests connect via helpers.connectTestDb
  GEMINI_API_KEY: 'test-gemini-KEY-123',
  OPENAI_API_KEY: 'test-openai-KEY-456',
  GEMINI_MODEL: 'test-model',
  GEMINI_RETRY_BASE_MS: '5', // backoff ~5 ms, ~10 ms instead of ~1 s, ~2 s
  GEMINI_TIMEOUT_MS: '200',
  TTS_TIMEOUT_MS: '200',
  TTS_ENABLED: 'false', // tts*.test.js turn it on
  AUTH_RATE_LIMIT: '100000', // rate-limit.test.js restores the real defaults
  CHATS_RATE_LIMIT: '100000',
  SEND_RATE_LIMIT: '100000',
});
