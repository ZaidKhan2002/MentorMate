const { PERSONA, auth, api, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini, seedMessages } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);

const texts = (body) => body.contents.map((c) => c.parts[0].text);
const roles = (body) => body.contents.map((c) => c.role);

test('previous messages are sent in order with user/model roles, new message last; persona only in system_instruction', async () => {
  const user = await signup();
  const chat = await createChat(user.token);

  mockGemini('Nice to meet you, Zed.');
  await sendMessage(user.token, chat._id, 'My name is Zed.').expect(200);
  mockGemini('Commit small and often.');
  await sendMessage(user.token, chat._id, 'One tip for Git?').expect(200);

  const { calls } = mockGemini('Your name is Zed.');
  const res = await sendMessage(user.token, chat._id, "What's my name?");
  expect(res.status).toBe(200);
  expect(calls).toHaveLength(1);
  const { body, path, headers } = calls[0];

  expect(roles(body)).toEqual(['user', 'model', 'user', 'model', 'user']);
  expect(texts(body)).toEqual(['My name is Zed.', 'Nice to meet you, Zed.', 'One tip for Git?', 'Commit small and often.', "What's my name?"]);
  expect(body.system_instruction).toEqual({ parts: [{ text: PERSONA }] });
  expect(JSON.stringify(body.contents)).not.toContain('You are a mentor');
  expect(Object.keys(body).sort()).toEqual(['contents', 'system_instruction']);

  // Key goes in the header, never in the URL.
  expect(path).not.toMatch(/key=/i);
  expect(path).toBe('/v1beta/models/test-model:generateContent');
  expect(headers['x-goog-api-key']).toBe(process.env.GEMINI_API_KEY);
});

test('first message of a chat is sent with no history', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  const { calls } = mockGemini('Hello!');
  await sendMessage(user.token, chat._id, 'Hi there').expect(200);
  expect(roles(calls[0].body)).toEqual(['user']);
  expect(texts(calls[0].body)).toEqual(['Hi there']);
});

test('a leading model turn in the history window is dropped', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  await seedMessages(chat._id, [['model', 'orphan model turn'], ['user', 'u1'], ['model', 'm1']]);
  const { calls } = mockGemini('ok');
  await sendMessage(user.token, chat._id, 'next').expect(200);
  expect(roles(calls[0].body)).toEqual(['user', 'model', 'user']);
  expect(texts(calls[0].body)).toEqual(['u1', 'm1', 'next']);
});

test("another chat's messages are never included", async () => {
  const user = await signup();
  const chatA = await createChat(user.token);
  const chatB = await createChat(user.token);
  await seedMessages(chatA._id, [['user', 'from chat A'], ['model', 'reply in chat A']]);
  const { calls } = mockGemini('ok');
  await api().post(`/api/chats/${chatB._id}/messages`).set(auth(user.token)).send({ content: 'in chat B' }).expect(200);
  expect(texts(calls[0].body)).toEqual(['in chat B']);
});
