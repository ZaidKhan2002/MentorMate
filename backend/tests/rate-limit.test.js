// Uses the real default limits: 10 auth requests per 15 min, 30 sends per min.
delete process.env.AUTH_RATE_LIMIT;
delete process.env.CHATS_RATE_LIMIT;
delete process.env.SEND_RATE_LIMIT;

const nock = require('nock');
const { api, connectTestDb, closeTestDb, signup, createChat, sendMessage, mockGemini } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
afterEach(() => nock.cleanAll());

const TOO_MANY = { error: 'Too many requests, please try again later.' };

test('auth: the 11th request in 15 minutes gets 429; sending: the 31st in a minute gets 429', async () => {
  const user = await signup(); // auth request 1

  // Auth requests 2-10 are allowed (wrong password -> 401, not 429).
  for (let i = 2; i <= 10; i += 1) {
    const res = await api().post('/api/auth/login').send({ email: user.email, password: 'wrong-password' });
    expect(res.status).toBe(401);
  }
  const eleventh = await api().post('/api/auth/login').send({ email: user.email, password: user.password });
  expect(eleventh.status).toBe(429);
  expect(eleventh.body).toEqual(TOO_MANY);

  const chat = await createChat(user.token);
  const { calls } = mockGemini(...Array.from({ length: 31 }, (_, i) => `reply ${i + 1}`));
  for (let i = 1; i <= 30; i += 1) {
    const res = await sendMessage(user.token, chat._id, `message ${i}`);
    expect(res.status).toBe(200);
  }
  const thirtyFirst = await sendMessage(user.token, chat._id, 'message 31');
  expect(thirtyFirst.status).toBe(429);
  expect(thirtyFirst.body).toEqual(TOO_MANY);
  expect(thirtyFirst.headers).toHaveProperty('ratelimit-policy');
  expect(calls).toHaveLength(30); // the limited request never reached Gemini
});
