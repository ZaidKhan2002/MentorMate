// Loads and checks environment variables once, at startup.
// Values are never logged.
const path = require('path');

// backend/.env, regardless of the working directory the server is started from.
// Skipped under tests (Jest sets NODE_ENV=test): tests set their own env and
// must never read real keys from .env.
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
}

const REQUIRED = ['MONGO_URI', 'JWT_SECRET'];
const missing = REQUIRED.filter((name) => !process.env[name] || !process.env[name].trim());
if (missing.length > 0) {
  console.error(`Refusing to start: missing required env var(s): ${missing.join(', ')}. See backend/.env.example.`);
  process.exit(1);
}

const parseBool = (value, fallback) => {
  if (value === undefined || value.trim() === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(value.trim().toLowerCase());
};

// Express 'trust proxy' setting. Unset/false: trust no proxy (req.ip is the
// socket address). A number is a hop count (1 = one reverse proxy such as
// Nginx in front). Any other string is passed through (e.g. 'loopback' or a
// comma-separated list of proxy IPs/subnets).
const parseTrustProxy = (value) => {
  if (value === undefined || value.trim() === '' || value.trim().toLowerCase() === 'false') return false;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v);
  if (v.toLowerCase() === 'true') return true;
  return v;
};

// Positive integer from env, or the fallback (with a warning if set but invalid).
const parsePositiveInt = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw.trim());
  if (Number.isInteger(n) && n > 0) return n;
  console.warn(`Warning: ${name} must be a positive integer; using default ${fallback}.`);
  return fallback;
};

const config = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: '1h',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    // gemini-1.5-flash is retired and gemini-2.5-flash is closed to new users.
    model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    // Context: last N messages of the chat, capped at this many characters.
    historyLimit: parsePositiveInt('HISTORY_LIMIT', 10),
    maxHistoryChars: parsePositiveInt('MAX_HISTORY_CHARS', 8000),
    // Retry: per-attempt timeout and attempt count. Worst case with defaults:
    // 3 x 20 s + ~1 s + ~2 s backoff = ~63.5 s (frontend waits 100 s).
    timeoutMs: parsePositiveInt('GEMINI_TIMEOUT_MS', 20000),
    maxAttempts: parsePositiveInt('GEMINI_MAX_ATTEMPTS', 3),
    // Backoff base: waits ~base, then ~2x base, plus up to 25% jitter.
    retryBaseMs: parsePositiveInt('GEMINI_RETRY_BASE_MS', 1000),
  },
  // Requests per IP per window (see middleware/rateLimits.js).
  rateLimits: {
    auth: parsePositiveInt('AUTH_RATE_LIMIT', 10), // per 15 minutes
    chats: parsePositiveInt('CHATS_RATE_LIMIT', 120), // per minute
    send: parsePositiveInt('SEND_RATE_LIMIT', 30), // per minute
  },
  tts: {
    enabled: parseBool(process.env.TTS_ENABLED, true),
    apiKey: process.env.OPENAI_API_KEY,
    // NOTE: OpenAI has scheduled tts-1 to shut down on 2027-01-06.
    // Point TTS_MODEL at a supported model before then.
    model: (process.env.TTS_MODEL || 'tts-1').trim(),
    voice: (process.env.TTS_VOICE || 'nova').trim(),
    // Single attempt, after Gemini. Backend worst case: ~63.5 s + 15 s = ~79 s.
    timeoutMs: parsePositiveInt('TTS_TIMEOUT_MS', 15000),
  },
};

if (!config.gemini.apiKey) {
  console.warn('Warning: GEMINI_API_KEY is not set; POST /api/messages will return 502.');
}
if (config.tts.enabled && !config.tts.apiKey) {
  console.warn('Warning: OPENAI_API_KEY is not set; replies will have no server audio (browser speech fallback).');
}

module.exports = config;
