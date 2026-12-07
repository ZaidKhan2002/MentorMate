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
// /api/messages: 30 requests per minute per IP.
const messagesLimiter = make(60 * 1000, 30);

module.exports = { authLimiter, messagesLimiter };
