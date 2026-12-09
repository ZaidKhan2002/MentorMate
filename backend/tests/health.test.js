// /health uses no rate limiter; run with the real default limits to show it.
delete process.env.AUTH_RATE_LIMIT;
delete process.env.CHATS_RATE_LIMIT;
delete process.env.SEND_RATE_LIMIT;

const mongoose = require('mongoose');
const { api, connectTestDb, closeTestDb } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);

test('200 {"status":"ok"} when the database is connected; no auth needed', async () => {
  const res = await api().get('/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});

test('not rate-limited: 150 rapid calls all return 200 (above every default limit)', async () => {
  const statuses = [];
  for (let i = 0; i < 150; i += 1) statuses.push((await api().get('/health')).status);
  expect(new Set(statuses)).toEqual(new Set([200]));
});

test('not under /api: GET /api/health is a 404', async () => {
  expect((await api().get('/api/health')).status).toBe(404);
});

test('503 {"status":"unavailable"} when the database connection is down', async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  const res = await api().get('/health');
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ status: 'unavailable' });
});
