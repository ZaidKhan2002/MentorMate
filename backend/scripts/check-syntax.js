// "Build" for a plain Node.js backend: there is no compile step, so this
// syntax-checks every .js file under src/ with `node --check`.
const { readdirSync, statSync } = require('fs');
const { join } = require('path');
const { spawnSync } = require('child_process');

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });

const files = walk(join(__dirname, '..', 'src'));
let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (r.status !== 0) failed += 1;
}
console.log(`Syntax-checked ${files.length} files, ${failed} failed.`);
process.exit(failed ? 1 : 0);
