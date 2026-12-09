const { rateLimit } = require('express-rate-limit');
const config = require('../config/config');

const make = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });

// /api/auth: AUTH_RATE_LIMIT (default 10) requests per 15 minutes per IP.
const authLimiter = make(15 * 60 * 1000, config.rateLimits.auth);
// /api/chats (list, open, create, delete): CHATS_RATE_LIMIT (default 120) per minute per IP.
const chatsLimiter = make(60 * 1000, config.rateLimits.chats);
// POST /api/chats/:id/messages (calls Gemini and TTS): SEND_RATE_LIMIT (default 30) per minute per IP.
const sendLimiter = make(60 * 1000, config.rateLimits.send);

module.exports = { authLimiter, chatsLimiter, sendLimiter };
