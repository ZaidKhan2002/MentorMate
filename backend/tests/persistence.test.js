const nock = require('nock');
const { GENERIC_502, api, auth, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini } = require('./helpers');
const Chat = require('../src/models/Chat');
const Message = require('../src/models/Message');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);
afterEach(() => nock.cleanAll());

test('send, then GET shows the user message and the reply, oldest first', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  mockGemini('First reply');
  const sent = await sendMessage(user.token, chat._id, 'First question');
  expect(sent.status).toBe(200);
  expect(sent.body.userMessage).toMatchObject({ role: 'user', content: 'First question' });
  expect(sent.body.modelMessage).toMatchObject({ role: 'model', content: 'First reply' });
  expect(sent.body.audio).toBeNull();
  mockGemini('Second reply');
  await sendMessage(user.token, chat._id, 'Second question').expect(200);

  const res = await api().get(`/api/chats/${chat._id}`).set(auth(user.token));
  expect(res.status).toBe(200);
  expect(res.body.messages.map((m) => [m.role, m.content])).toEqual([
    ['user', 'First question'],
    ['model', 'First reply'],
    ['user', 'Second question'],
    ['model', 'Second reply'],
  ]);
  const times = res.body.messages.map((m) => new Date(m.createdAt).getTime());
  expect([...times].sort((a, b) => a - b)).toEqual(times);
  expect(Object.keys(res.body.messages[0]).sort()).toEqual(['_id', 'content', 'createdAt', 'role']);
});

test('a failed Gemini call returns 502 and saves nothing; the chat is untouched', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  const before = await Chat.findById(chat._id).lean();
  mockGemini({ status: 400 });
  const res = await sendMessage(user.token, chat._id, 'This will fail');
  expect(res.status).toBe(502);
  expect(res.body).toEqual({ error: GENERIC_502 });
  expect(await Message.countDocuments({})).toBe(0);
  expect(await Chat.findById(chat._id).lean()).toEqual(before);
});

describe('title', () => {
  test.each([
    ['first 40 characters of the first message', 'This is a rather long first message that goes past forty characters', 'This is a rather long first message that'],
    ['short message is used whole', 'Hello mentor', 'Hello mentor'],
    ['whitespace and newlines collapsed', '  Hello \n\n  world\t again  ', 'Hello world again'],
    ['an emoji is never split at the 40 limit', `${'a'.repeat(39)}😀bbb`, 'a'.repeat(39)],
  ])('%s', async (_name, content, expected) => {
    const user = await signup();
    const chat = await createChat(user.token);
    expect(chat.title).toBe('New chat');
    mockGemini('ok');
    const res = await sendMessage(user.token, chat._id, content);
    expect(res.body.chat.title).toBe(expected);
    expect((await Chat.findById(chat._id)).title).toBe(expected);
  });

  test('later messages do not change the title', async () => {
    const user = await signup();
    const chat = await createChat(user.token);
    mockGemini('ok', 'ok');
    await sendMessage(user.token, chat._id, 'First title').expect(200);
    const res = await sendMessage(user.token, chat._id, 'Something else entirely');
    expect(res.body.chat.title).toBe('First title');
  });
});

describe('chat list', () => {
  test('only my chats, sorted by updatedAt desc; sending moves a chat to the top', async () => {
    const A = await signup();
    const B = await signup();
    const c1 = await createChat(A.token);
    const c2 = await createChat(A.token);
    const c3 = await createChat(A.token);
    const cb = await createChat(B.token);

    mockGemini('ok');
    await sendMessage(A.token, c1._id, 'bump the oldest chat').expect(200);

    const res = await api().get('/api/chats').set(auth(A.token));
    const ids = res.body.chats.map((c) => c._id);
    expect(ids).toHaveLength(3);
    expect(ids).not.toContain(cb._id);
    expect(ids[0]).toBe(c1._id);
    expect(new Set(ids)).toEqual(new Set([c1._id, c2._id, c3._id]));
    const updated = res.body.chats.map((c) => new Date(c.updatedAt).getTime());
    expect([...updated].sort((a, b) => b - a)).toEqual(updated);
    expect(Object.keys(res.body.chats[0]).sort()).toEqual(['_id', 'createdAt', 'title', 'updatedAt']);
  });

  test('returns at most 20 chats, the most recent ones', async () => {
    const user = await signup();
    const created = [];
    for (let i = 0; i < 21; i += 1) created.push(await createChat(user.token));
    // Make updatedAt strictly increasing so the expected order is unambiguous.
    await Promise.all(created.map((c, i) => Chat.updateOne({ _id: c._id }, { $set: { updatedAt: new Date(Date.now() - (21 - i) * 1000) } }, { timestamps: false })));
    const res = await api().get('/api/chats').set(auth(user.token));
    expect(res.body.chats).toHaveLength(20);
    expect(res.body.chats.map((c) => c._id)).toEqual(created.slice(1).reverse().map((c) => c._id));
  });
});

test('DELETE removes the chat and its messages; then 404', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  const keep = await createChat(user.token);
  mockGemini('a', 'b');
  await sendMessage(user.token, chat._id, 'to delete').expect(200);
  await sendMessage(user.token, keep._id, 'to keep').expect(200);
  const res = await api().delete(`/api/chats/${chat._id}`).set(auth(user.token));
  expect(res.status).toBe(204);
  expect(await Message.countDocuments({ chatId: chat._id })).toBe(0);
  expect(await Message.countDocuments({ chatId: keep._id })).toBe(2);
  expect((await api().get(`/api/chats/${chat._id}`).set(auth(user.token))).status).toBe(404);
});
