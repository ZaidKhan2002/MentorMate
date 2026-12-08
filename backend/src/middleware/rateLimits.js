const { rateLimit } = require('express-rate-limit');

const make = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });

// /api/auth: 10 requests per 15 minutes per IP.
const authLimiter = make(15 * 60 * 1000, 10);
// /api/chats (list, open, create, delete): 120 requests per minute per IP.
const chatsLimiter = make(60 * 1000, 120);
// POST /api/chats/:id/messages (calls Gemini and TTS): 30 per minute per IP.
const sendLimiter = make(60 * 1000, 30);

module.exports = { authLimiter, chatsLimiter, sendLimiter };
