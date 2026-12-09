process.env.TTS_ENABLED = 'true';

const nock = require('nock');
const { MP3_BYTES, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini, mockTts, captureLogs } = require('./helpers');
const Message = require('../src/models/Message');

let logs;
beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(async () => {
  await clearDb();
  logs = captureLogs();
});
afterEach(() => {
  logs.restore();
  nock.abortPendingRequests();
  nock.cleanAll();
});

const send = async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  mockGemini('Spoken reply');
  const res = await sendMessage(user.token, chat._id, 'Say something');
  return { res, chat };
};

test('OpenAI 200: audio is the base64 of the returned mp3; request uses TTS_MODEL/TTS_VOICE and the reply text', async () => {
  const { calls } = mockTts();
  const { res } = await send();
  expect(res.status).toBe(200);
  expect(Buffer.from(res.body.audio, 'base64')).toEqual(MP3_BYTES);
  expect(calls).toHaveLength(1);
  expect(calls[0].body).toEqual({ model: 'tts-1', voice: 'nova', input: 'Spoken reply', response_format: 'mp3' });
  expect(calls[0].headers.authorization).toBe(`Bearer ${process.env.OPENAI_API_KEY}`);
});

test.each([
  ['429 insufficient_quota', { status: 429 }, /\[tts\] upstream request failed: status=429 .*insufficient_quota/],
  ['500', { status: 500 }, /\[tts\] upstream request failed: status=500/],
  ['timeout', { delayMs: 1000 }, /\[tts\] upstream request failed: status=no-response code=(ECONNABORTED|ETIMEDOUT)/],
])('OpenAI %s: 200 with audio null, both messages still saved', async (_name, spec, logPattern) => {
  mockTts(spec);
  const { res, chat } = await send();
  expect(res.status).toBe(200);
  expect(res.body.audio).toBeNull();
  expect(res.body.modelMessage.content).toBe('Spoken reply');
  expect(await Message.countDocuments({ chatId: chat._id })).toBe(2);
  expect(logs.lines.some((l) => logPattern.test(l))).toBe(true);
  logs.lines.forEach((l) => expect(l).not.toContain(process.env.OPENAI_API_KEY));
});
