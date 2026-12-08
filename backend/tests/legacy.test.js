// Phase 1 stored messages as { userId, text, isMentor } with no chatId.
const nock = require('nock');
const mongoose = require('mongoose');
const { api, auth, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);
afterEach(() => nock.cleanAll());

test('legacy messages never appear in any response or any Gemini request, and are not deleted', async () => {
  const user = await signup();
  const legacy = mongoose.connection.collection('messages');
  await legacy.insertMany([
    { userId: new mongoose.Types.ObjectId(user.id), text: 'LEGACY-SENTINEL old question', isMentor: false, createdAt: new Date() },
    { userId: new mongoose.Types.ObjectId(user.id), text: 'LEGACY-SENTINEL old answer', isMentor: true, createdAt: new Date() },
  ]);

  const chat = await createChat(user.token);
  const g1 = mockGemini('reply one');
  const r1 = await sendMessage(user.token, chat._id, 'first');
  const g2 = mockGemini('reply two');
  const r2 = await sendMessage(user.token, chat._id, 'second');
  const list = await api().get('/api/chats').set(auth(user.token));
  const one = await api().get(`/api/chats/${chat._id}`).set(auth(user.token));

  const responses = [r1, r2, list, one].map((r) => JSON.stringify(r.body));
  responses.forEach((body) => expect(body).not.toContain('LEGACY-SENTINEL'));
  [...g1.calls, ...g2.calls].forEach((c) => expect(JSON.stringify(c.body)).not.toContain('LEGACY-SENTINEL'));
  expect(g2.calls[0].body.contents.map((c) => c.parts[0].text)).toEqual(['first', 'reply one', 'second']);
  expect(one.body.messages).toHaveLength(4);
  expect(await legacy.countDocuments({ chatId: { $exists: false } })).toBe(2);
});
