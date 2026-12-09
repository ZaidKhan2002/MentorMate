const mongoose = require('mongoose');
const nock = require('nock');
const { api, auth, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini } = require('./helpers');
const Chat = require('../src/models/Chat');
const Message = require('../src/models/Message');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);
afterEach(() => nock.cleanAll());

const snapshot = async (chatId) => ({
  chat: await Chat.findById(chatId).lean(),
  messages: await Message.find({ chatId }).sort({ createdAt: 1 }).lean(),
});

describe("user B cannot touch user A's chat", () => {
  let A;
  let B;
  let chatA;
  let before;

  beforeEach(async () => {
    A = await signup();
    B = await signup();
    chatA = await createChat(A.token);
    mockGemini('reply for A');
    await sendMessage(A.token, chatA._id, 'message from A').expect(200);
    before = await snapshot(chatA._id);
  });

  test('GET -> 404', async () => {
    const res = await api().get(`/api/chats/${chatA._id}`).set(auth(B.token));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Chat not found' });
  });

  test('POST messages -> 404, and Gemini is never called', async () => {
    const { calls, scope } = mockGemini('must not be used');
    const res = await sendMessage(B.token, chatA._id, 'message from B');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Chat not found' });
    expect(calls).toHaveLength(0);
    expect(scope.isDone()).toBe(false);
  });

  test('DELETE -> 404', async () => {
    const res = await api().delete(`/api/chats/${chatA._id}`).set(auth(B.token));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Chat not found' });
  });

  test("A's chat and messages are unchanged after all three attempts", async () => {
    await api().get(`/api/chats/${chatA._id}`).set(auth(B.token));
    await sendMessage(B.token, chatA._id, 'message from B');
    await api().delete(`/api/chats/${chatA._id}`).set(auth(B.token));
    expect(await snapshot(chatA._id)).toEqual(before);
    expect(before.messages).toHaveLength(2);
    const res = await api().get(`/api/chats/${chatA._id}`).set(auth(A.token));
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.content)).toEqual(['message from A', 'reply for A']);
  });

  test("A's chat is not in B's list", async () => {
    const res = await api().get('/api/chats').set(auth(B.token));
    expect(res.body.chats).toEqual([]);
  });
});

describe('ids', () => {
  test.each([
    ['GET', 'not-an-id'],
    ['GET', '123'],
    ['GET', 'zzzzzzzzzzzzzzzzzzzzzzzz'],
    ['POST', 'not-an-id'],
    ['DELETE', 'not-an-id'],
  ])('%s /api/chats/%s (malformed) -> 400', async (method, id) => {
    const user = await signup();
    let req = method === 'POST'
      ? api().post(`/api/chats/${id}/messages`).send({ content: 'hi' })
      : api()[method.toLowerCase()](`/api/chats/${id}`);
    req = req.set(auth(user.token));
    const res = await req;
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ field: 'id', message: 'Invalid chat id' }]);
  });

  test('well-formed id that does not exist -> 404', async () => {
    const user = await signup();
    const id = new mongoose.Types.ObjectId().toString();
    expect((await api().get(`/api/chats/${id}`).set(auth(user.token))).status).toBe(404);
  });
});
