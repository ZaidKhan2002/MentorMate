// Builds the Express app. No database connection or listening here, so tests
// can import it directly (see src/server.js for startup).
const config = require('./config/config'); // loads .env; exits if required vars are missing
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const authRoutes = require('./routes/authRoutes');
const chatRoutes = require('./routes/chatRoutes');
const { authLimiter, chatsLimiter } = require('./middleware/rateLimits');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.set('trust proxy', config.trustProxy);
app.disable('x-powered-by');

app.use(helmet());
app.use(cors({ origin: config.clientOrigins }));
app.use(express.json({ limit: '16kb' }));

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/chats', chatsLimiter, chatRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
