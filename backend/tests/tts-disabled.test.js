process.env.TTS_ENABLED = 'false';

const nock = require('nock');
const { connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini, mockTts } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);
afterEach(() => nock.cleanAll());

test('TTS_ENABLED=false: OpenAI is never called and audio is null', async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  mockGemini('Text only reply');
  const tts = mockTts();
  const res = await sendMessage(user.token, chat._id, 'Hello');
  expect(res.status).toBe(200);
  expect(res.body.audio).toBeNull();
  expect(res.body.modelMessage.content).toBe('Text only reply');
  expect(tts.calls).toHaveLength(0);
  expect(tts.scope.isDone()).toBe(false);
});
