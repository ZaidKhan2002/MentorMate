const config = require('./config/config'); // loads .env; exits if required vars are missing
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const connectDB = require('./utils/db');
const authRoutes = require('./routes/authRoutes');
const messageRoutes = require('./routes/messageRoutes');
const { authLimiter, messagesLimiter } = require('./middleware/rateLimits');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.set('trust proxy', config.trustProxy);
app.disable('x-powered-by');

app.use(helmet());
app.use(cors({ origin: config.clientOrigins }));
app.use(express.json({ limit: '16kb' }));

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/messages', messagesLimiter, messageRoutes);

app.use(notFound);
app.use(errorHandler);

const start = async () => {
  await connectDB(config.mongoUri);
  app.listen(config.port, () => console.log(`Server running on port ${config.port}`));
};

start().catch((err) => {
  console.error(`Startup failed: ${err && err.name ? err.name : 'Error'}: ${err && err.message ? err.message : ''}`);
  process.exit(1);
});
