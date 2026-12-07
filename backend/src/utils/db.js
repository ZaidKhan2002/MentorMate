const mongoose = require('mongoose');

// Resolves once connected; rejects on failure so the caller can refuse to start.
const connectDB = async (uri) => {
  await mongoose.connect(uri);
  // Database name only; the URI (with credentials) is never logged.
  console.log(`MongoDB connected (db: ${mongoose.connection.name})`);
};

module.exports = connectDB;
