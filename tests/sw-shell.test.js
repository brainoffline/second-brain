import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (
  e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []
));

test('every js file under js/ is precached', () => {
  const missing = walk('js').filter((f) => !shell.includes(f));
  assert.deepEqual(missing, []);
});

test('every SHELL path exists and none is duplicated', () => {
  const gone = shell.filter((p) => p !== './' && !existsSync(join(root, p)));
  assert.deepEqual(gone, []);
  assert.equal(new Set(shell).size, shell.length);
});
