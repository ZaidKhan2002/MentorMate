const config = require('./config/config'); // loads .env; exits if required vars are missing
const connectDB = require('./utils/db');
const app = require('./app');

const start = async () => {
  await connectDB(config.mongoUri);
  app.listen(config.port, () => console.log(`Server running on port ${config.port}`));
};

start().catch((err) => {
  console.error(`Startup failed: ${err && err.name ? err.name : 'Error'}: ${err && err.message ? err.message : ''}`);
  process.exit(1);
});
