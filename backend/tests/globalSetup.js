// Starts one in-memory MongoDB for the whole run. Each test file connects to
// its own database on it (see helpers.connectTestDb), so files can run in
// parallel without sharing data. No Atlas, no network.
const { MongoMemoryServer } = require('mongodb-memory-server');

module.exports = async () => {
  const mongod = await MongoMemoryServer.create();
  globalThis.__MONGOD__ = mongod;
  process.env.TEST_MONGO_URI = mongod.getUri();
};
