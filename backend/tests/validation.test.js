const nock = require('nock');
const mongoose = require('mongoose');
const { api, auth, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini } = require('./helpers');
const Message = require('../src/models/Message');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);
afterEach(() => nock.cleanAll());

const setup = async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  return { user, chat };
};

describe('message content', () => {
  test.each([
    ['empty', ''],
    ['whitespace only', ' \n\t  '],
    ['2001 characters', 'x'.repeat(2001)],
    ['2001 after trimming', `  ${'x'.repeat(2001)}  `],
  ])('%s -> 400', async (_name, content) => {
    const { user, chat } = await setup();
    const { calls } = mockGemini('must not be reached');
    const res = await sendMessage(user.token, chat._id, content);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid input', details: [{ field: 'content', message: 'Message must be 1-2000 characters' }] });
    expect(calls).toHaveLength(0);
    expect(await Message.countDocuments({})).toBe(0);
  });

  test.each([
    ['missing', {}],
    ['a number', { content: 123 }],
    ['null', { content: null }],
    ['an array', { content: ['hi'] }],
  ])('content %s -> 400', async (_name, body) => {
    const { user, chat } = await setup();
    const res = await api().post(`/api/chats/${chat._id}/messages`).set(auth(user.token)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.details[0].field).toBe('content');
  });

  test('exactly 2000 characters -> 200', async () => {
    const { user, chat } = await setup();
    mockGemini('ok');
    const res = await sendMessage(user.token, chat._id, 'x'.repeat(2000));
    expect(res.status).toBe(200);
  });

  test('content is trimmed before it is saved and sent', async () => {
    const { user, chat } = await setup();
    const { calls } = mockGemini('ok');
    const res = await sendMessage(user.token, chat._id, '   hello there  ');
    expect(res.body.userMessage.content).toBe('hello there');
    expect(calls[0].body.contents.at(-1).parts[0].text).toBe('hello there');
  });

  test('no JSON body -> 400', async () => {
    const { user, chat } = await setup();
    const res = await api().post(`/api/chats/${chat._id}/messages`).set(auth(user.token));
    expect(res.status).toBe(400);
  });

  test('malformed JSON -> 400 "Malformed JSON body"', async () => {
    const { user, chat } = await setup();
    const res = await api().post(`/api/chats/${chat._id}/messages`).set(auth(user.token))
      .set('Content-Type', 'application/json').send('{"content": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Malformed JSON body' });
  });

  test('body over 16 kB -> 413', async () => {
    const { user, chat } = await setup();
    const res = await sendMessage(user.token, chat._id, 'x'.repeat(17 * 1024));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'Request body too large' });
  });
});

describe('unknown fields are stripped (zod objects are not strict)', () => {
  test('extra fields on a message cannot change its role, chat or anything else', async () => {
    const { user, chat } = await setup();
    const other = await createChat(user.token);
    const { calls } = mockGemini('ok');
    const res = await api().post(`/api/chats/${chat._id}/messages`).set(auth(user.token)).send({
      content: 'hello', role: 'model', chatId: other._id, isMentor: true, createdAt: '2000-01-01T00:00:00Z',
    });
    expect(res.status).toBe(200);
    expect(res.body.userMessage.role).toBe('user');
    const saved = await Message.find({ chatId: chat._id }).sort({ createdAt: 1 }).lean();
    expect(saved.map((m) => m.role)).toEqual(['user', 'model']);
    expect(new Date(saved[0].createdAt).getFullYear()).toBeGreaterThan(2000);
    expect(saved[0]).not.toHaveProperty('isMentor');
    expect(await Message.countDocuments({ chatId: other._id })).toBe(0);
    expect(calls[0].body.contents).toEqual([{ role: 'user', parts: [{ text: 'hello' }] }]);
  });

  test('extra fields at signup are ignored', async () => {
    const forcedId = new mongoose.Types.ObjectId();
    const res = await api().post('/api/auth/signup').send({
      username: 'extrafields', email: 'extra@example.com', password: 'correct-horse-9', isAdmin: true, _id: forcedId,
    });
    expect(res.status).toBe(201);
    const stored = await mongoose.connection.collection('users').findOne({ email: 'extra@example.com' });
    expect(stored).not.toHaveProperty('isAdmin');
    expect(stored._id.toString()).not.toBe(forcedId.toString());
  });
});
