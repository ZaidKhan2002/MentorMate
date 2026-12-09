const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { api, auth, connectTestDb, closeTestDb, clearDb, signup } = require('./helpers');

beforeAll(connectTestDb);
afterAll(closeTestDb);
beforeEach(clearDb);

const valid = { username: 'validuser', email: 'valid@example.com', password: 'correct-horse-9' };

describe('signup validation', () => {
  test.each([
    ['password shorter than 8', { password: 'short77' }, 'password'],
    ['password longer than 128', { password: 'x'.repeat(129) }, 'password'],
    ['username shorter than 3', { username: 'ab' }, 'username'],
    ['username longer than 30', { username: 'u'.repeat(31) }, 'username'],
    ['username missing', { username: undefined }, 'username'],
    ['username not a string', { username: 12345 }, 'username'],
    ['email malformed', { email: 'not-an-email' }, 'email'],
    ['email missing', { email: undefined }, 'email'],
  ])('%s -> 400 with field details', async (_name, override, field) => {
    const res = await api().post('/api/auth/signup').send({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid input');
    expect(res.body.details.map((d) => d.field)).toContain(field);
  });

  test('valid signup -> 201 with token; password stored as bcrypt hash, never returned', async () => {
    const res = await api().post('/api/auth/signup').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), username: 'validuser', email: 'valid@example.com' });
    expect(JSON.stringify(res.body)).not.toContain(valid.password);
    expect(jwt.verify(res.body.token, process.env.JWT_SECRET).id).toBe(res.body.user.id);
    const stored = await mongoose.connection.collection('users').findOne({ email: valid.email });
    expect(stored.password).toMatch(/^\$2[aby]\$10\$/);
  });

  test('duplicate email -> 409', async () => {
    await api().post('/api/auth/signup').send(valid).expect(201);
    const res = await api().post('/api/auth/signup').send({ ...valid, username: 'otheruser' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Account already exists' });
  });

  test('duplicate username -> 409', async () => {
    await api().post('/api/auth/signup').send(valid).expect(201);
    const res = await api().post('/api/auth/signup').send({ ...valid, email: 'other@example.com' });
    expect(res.status).toBe(409);
  });
});

describe('login', () => {
  test('correct credentials -> 200 with a valid 1-hour token', async () => {
    const user = await signup();
    const res = await api().post('/api/auth/login').send({ email: user.email, password: user.password });
    expect(res.status).toBe(200);
    const payload = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(payload.id).toBe(user.id);
    expect(payload.exp - payload.iat).toBe(3600);
  });

  test('wrong password and unknown email give the same generic 401', async () => {
    const user = await signup();
    const wrong = await api().post('/api/auth/login').send({ email: user.email, password: 'wrong-password' });
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever-pw' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual({ error: 'Invalid email or password' });
    expect(unknown.body).toEqual(wrong.body);
  });

  test('empty password -> 400; short non-empty password -> 401 (8-char rule is signup only)', async () => {
    const user = await signup();
    const empty = await api().post('/api/auth/login').send({ email: user.email, password: '' });
    expect(empty.status).toBe(400);
    const short = await api().post('/api/auth/login').send({ email: user.email, password: 'abc' });
    expect(short.status).toBe(401);
  });

  test('malformed email at login -> 400', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'nope', password: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('JWT required on every /api/chats route', () => {
  const someId = new mongoose.Types.ObjectId().toString();
  const routes = [
    ['post', '/api/chats'],
    ['get', '/api/chats'],
    ['get', `/api/chats/${someId}`],
    ['post', `/api/chats/${someId}/messages`],
    ['delete', `/api/chats/${someId}`],
  ];
  const userId = new mongoose.Types.ObjectId().toString();
  const badTokens = [
    ['no Authorization header', null],
    ['non-Bearer scheme', 'Basic dXNlcjpwYXNz'],
    ['malformed token', 'Bearer not-a-jwt'],
    ['wrong signature', `Bearer ${jwt.sign({ id: userId }, 'some-other-secret')}`],
    ['expired token', `Bearer ${jwt.sign({ id: userId, exp: Math.floor(Date.now() / 1000) - 60 }, 'test-jwt-secret')}`],
    ['alg none', `Bearer ${jwt.sign({ id: userId }, null, { algorithm: 'none' })}`],
  ];
  const cases = routes.flatMap(([method, path]) => badTokens.map(([label, header]) => [method.toUpperCase(), path, label, header]));

  test.each(cases)('%s %s with %s -> 401', async (method, path, _label, header) => {
    let req = api()[method.toLowerCase()](path);
    if (header) req = req.set('Authorization', header);
    if (method === 'POST') req = req.send({ content: 'hello' });
    const res = await req;
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/No token provided|Invalid or expired token/);
  });

  test('a valid token for the same routes is accepted (control)', async () => {
    const user = await signup();
    const res = await api().get('/api/chats').set(auth(user.token));
    expect(res.status).toBe(200);
  });
});
