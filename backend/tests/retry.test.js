const nock = require('nock');
const { GENERIC_502, connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini, captureLogs } = require('./helpers');
const Message = require('../src/models/Message');

const PROMPT = 'PROMPT-SENTINEL do not log me';
let logs;

beforeAll(connectTestDb);
afterAll(async () => {
  await closeTestDb();
});
beforeEach(async () => {
  await clearDb();
  logs = captureLogs();
});
afterEach(() => {
  logs.restore();
  nock.abortPendingRequests();
  nock.cleanAll();
});

const setup = async () => {
  const user = await signup();
  const chat = await createChat(user.token);
  return { user, chat };
};
const attemptLines = () => logs.lines.filter((l) => l.startsWith('[gemini] attempt'));
const expectNoSecretsInLogs = () => {
  for (const line of logs.lines) {
    expect(line).not.toContain(process.env.GEMINI_API_KEY);
    expect(line).not.toContain('PROMPT-SENTINEL');
  }
};

describe('transient failures: 3 attempts, then 502, nothing saved', () => {
  test.each([
    ['HTTP 503', { status: 503, statusText: 'UNAVAILABLE' }, /status=503/],
    ['HTTP 429', { status: 429, statusText: 'RESOURCE_EXHAUSTED' }, /status=429/],
    ['HTTP 500', { status: 500, statusText: 'INTERNAL' }, /status=500/],
    ['timeout', { delayMs: 1000 }, /code=ECONNABORTED|code=ETIMEDOUT/],
    ['connection reset', { errorCode: 'ECONNRESET' }, /code=ECONNRESET/],
    ['connection refused', { errorCode: 'ECONNREFUSED' }, /code=ECONNREFUSED/],
    ['DNS failure', { errorCode: 'ENOTFOUND' }, /code=ENOTFOUND/],
  ])('%s', async (_name, spec, pattern) => {
    const { user, chat } = await setup();
    const { calls, scope } = mockGemini(spec, spec, spec);
    const res = await sendMessage(user.token, chat._id, PROMPT);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: GENERIC_502 });
    expect(calls).toHaveLength(3);
    expect(scope.isDone()).toBe(true);
    expect(await Message.countDocuments({})).toBe(0);

    const lines = attemptLines();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^\[gemini\] attempt 1\/3 failed: .*; retrying in \d+\.\d+s$/);
    expect(lines[1]).toMatch(/^\[gemini\] attempt 2\/3 failed: .*; retrying in \d+\.\d+s$/);
    expect(lines[2]).toMatch(/^\[gemini\] attempt 3\/3 failed: .*; giving up$/);
    lines.forEach((l) => expect(l).toMatch(pattern));
    expectNoSecretsInLogs();
  });
});

describe('non-retryable failures: 1 attempt, then 502', () => {
  test.each([
    ['HTTP 400', { status: 400 }],
    ['HTTP 401', { status: 401 }],
    ['HTTP 403', { status: 403 }],
    ['HTTP 404', { status: 404 }],
    ['200 with no reply text', { empty: true }],
  ])('%s', async (_name, spec) => {
    const { user, chat } = await setup();
    const { calls } = mockGemini(spec, 'must not be reached');
    const res = await sendMessage(user.token, chat._id, PROMPT);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: GENERIC_502 });
    expect(calls).toHaveLength(1);
    expect(await Message.countDocuments({})).toBe(0);
    const lines = attemptLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[gemini\] attempt 1\/3 failed: .*; not retryable$/);
    expectNoSecretsInLogs();
  });
});

test('503 then success: 200 after 2 attempts, both messages saved', async () => {
  const { user, chat } = await setup();
  const { calls, scope } = mockGemini({ status: 503 }, 'Recovered reply');
  const res = await sendMessage(user.token, chat._id, PROMPT);
  expect(res.status).toBe(200);
  expect(res.body.modelMessage.content).toBe('Recovered reply');
  expect(calls).toHaveLength(2);
  expect(scope.isDone()).toBe(true);
  expect(calls[1].body).toEqual(calls[0].body); // the same request is retried
  expect(await Message.countDocuments({ chatId: chat._id })).toBe(2);
  expect(attemptLines()).toHaveLength(1);
  expectNoSecretsInLogs();
});

test('timeout then success: 200 after 2 attempts', async () => {
  const { user, chat } = await setup();
  const { calls } = mockGemini({ delayMs: 1000 }, 'After timeout');
  const res = await sendMessage(user.token, chat._id, PROMPT);
  expect(res.status).toBe(200);
  expect(res.body.modelMessage.content).toBe('After timeout');
  expect(calls).toHaveLength(2);
});
