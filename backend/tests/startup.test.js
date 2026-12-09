// Starts the real server process to check the startup guards. NODE_ENV=test
// keeps it from reading backend/.env.
const { spawnSync } = require('child_process');
const path = require('path');

const run = (env) =>
  spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: { PATH: process.env.PATH, NODE_ENV: 'test', ...env },
    encoding: 'utf8',
    timeout: 10000,
  });

test.each([
  ['MONGO_URI missing', { JWT_SECRET: 'x' }, 'MONGO_URI'],
  ['JWT_SECRET missing', { MONGO_URI: 'mongodb://127.0.0.1:1/x' }, 'JWT_SECRET'],
  ['JWT_SECRET empty', { MONGO_URI: 'mongodb://127.0.0.1:1/x', JWT_SECRET: '  ' }, 'JWT_SECRET'],
])('%s -> refuses to start (exit 1)', (_name, env, missing) => {
  const r = run(env);
  expect(r.status).toBe(1);
  expect(r.stderr).toContain(`Refusing to start: missing required env var(s): ${missing}`);
  expect(r.stdout).not.toContain('Server running');
});

test('database unreachable -> exits 1 before listening, without printing the URI credentials', () => {
  const r = run({ MONGO_URI: 'mongodb://someuser:SECRET-PASS@127.0.0.1:1/x?serverSelectionTimeoutMS=300', JWT_SECRET: 'x' });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain('Startup failed');
  expect(r.stdout).not.toContain('Server running');
  expect(r.stdout + r.stderr).not.toContain('SECRET-PASS');
});
