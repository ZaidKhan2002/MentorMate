// HISTORY_LIMIT and MAX_HISTORY_CHARS, end to end through the API.
process.env.HISTORY_LIMIT = '4';
process.env.MAX_HISTORY_CHARS = '50';

const { connectTestDb, closeTestDb, clearDb, signup, createChat, sendMessage, mockGemini, seedMessages } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);

const sent = async (history, content = 'new question') => {
  const user = await signup();
  const chat = await createChat(user.token);
  await seedMessages(chat._id, history);
  const { calls } = mockGemini('ok');
  await sendMessage(user.token, chat._id, content).expect(200);
  return calls[0].body.contents.map((c) => [c.role, c.parts[0].text]);
};

test('a long chat is cut to the last HISTORY_LIMIT (4) messages', async () => {
  const history = [];
  for (let i = 1; i <= 6; i += 1) history.push(['user', `u${i}`], ['model', `m${i}`]);
  expect(await sent(history)).toEqual([
    ['user', 'u5'], ['model', 'm5'], ['user', 'u6'], ['model', 'm6'], ['user', 'new question'],
  ]);
});

test('MAX_HISTORY_CHARS (50) keeps whole newest messages that fit, drops older ones', async () => {
  // Newest first: m2 (20) -> 20, u2 (15) -> 35, m1 (30) -> 65 > 50: stop.
  const history = [['user', 'u'.repeat(10)], ['model', 'm'.repeat(30)], ['user', 'U'.repeat(15)], ['model', 'M'.repeat(20)]];
  expect(await sent(history)).toEqual([
    ['user', 'U'.repeat(15)], ['model', 'M'.repeat(20)], ['user', 'new question'],
  ]);
});

test('when the char cap leaves a model turn first, it is dropped', async () => {
  // Newest first: m2 (10) -> 10, u2 (10) -> 20, m1 (30) -> 50 fits, u1 (5) -> 55: stop.
  // Kept [m1, u2, m2] starts with model, so m1 is dropped.
  const history = [['user', 'u'.repeat(5)], ['model', 'm'.repeat(30)], ['user', 'U'.repeat(10)], ['model', 'M'.repeat(10)]];
  expect(await sent(history)).toEqual([
    ['user', 'U'.repeat(10)], ['model', 'M'.repeat(10)], ['user', 'new question'],
  ]);
});

test('a single message longer than the cap leaves no history; the new message is still sent', async () => {
  const history = [['user', 'short'], ['model', 'x'.repeat(60)]];
  expect(await sent(history, 'y'.repeat(100))).toEqual([['user', 'y'.repeat(100)]]);
});

test('the new message does not count against the cap', async () => {
  const history = [['user', 'u'.repeat(20)], ['model', 'm'.repeat(20)]];
  const out = await sent(history, 'n'.repeat(2000));
  expect(out.map(([r]) => r)).toEqual(['user', 'model', 'user']);
  expect(out[2][1]).toHaveLength(2000);
});
