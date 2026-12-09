const axios = require('axios');
const config = require('../config/config');
const { capHistory } = require('./history');
const { summarizeError } = require('../utils/logError');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const SYSTEM_PROMPT = 'You are a mentor for Mentormate, providing concise, helpful advice.';

// Retry only transient failures: timeouts, network errors, 429/500/503.
// Everything else (400/401/403/404, empty reply, ...) fails immediately.
const RETRY_STATUSES = new Set([429, 500, 503]);
const RETRY_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ERR_NETWORK']);

const isRetryable = (err) => {
  if (!err || !err.isAxiosError) return false;
  if (err.response) return RETRY_STATUSES.has(err.response.status);
  return RETRY_CODES.has(err.code);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// base, then 2x base, ... plus up to 25% of base as jitter (defaults: ~1 s, ~2 s, +0-250 ms).
const backoffMs = (attempt) => {
  const base = config.gemini.retryBaseMs;
  return base * 2 ** (attempt - 1) + Math.floor(Math.random() * base * 0.25);
};

// The persona goes in system_instruction, never in contents. contents is the
// capped history (roles 'user' / 'model') followed by the new user message.
const buildRequestBody = (history, content) => ({
  system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
  contents: [
    ...capHistory(history, config.gemini.maxHistoryChars).map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
    { role: 'user', parts: [{ text: content }] },
  ],
});

const extractText = (data) => {
  const candidate = data && data.candidates && data.candidates[0];
  const parts = candidate && candidate.content ? candidate.content.parts || [] : [];
  const reply = parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();
  if (!reply) throw new Error('Gemini returned no text');
  return reply;
};

// Returns the mentor's reply. Throws after the last failed attempt.
// Logs attempt number and error summary only: never the key or the prompt.
const generateMentorReply = async (history, content) => {
  if (!config.gemini.apiKey) throw new Error('GEMINI_API_KEY is not set');

  const { model, maxAttempts, timeoutMs } = config.gemini;
  const url = `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`;
  const body = buildRequestBody(history, content);

  for (let attempt = 1; ; attempt += 1) {
    try {
      const { data } = await axios.post(url, body, {
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.gemini.apiKey },
        timeout: timeoutMs,
      });
      return extractText(data);
    } catch (err) {
      const prefix = `[gemini] attempt ${attempt}/${maxAttempts} failed: ${summarizeError(err)}`;
      if (!isRetryable(err)) {
        console.error(`${prefix}; not retryable`);
        throw err;
      }
      if (attempt >= maxAttempts) {
        console.error(`${prefix}; giving up`);
        throw err;
      }
      const delay = backoffMs(attempt);
      console.error(`${prefix}; retrying in ${(delay / 1000).toFixed(2)}s`);
      await sleep(delay);
    }
  }
};

module.exports = { generateMentorReply, buildRequestBody };
