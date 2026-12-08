// The splash: an upside-down power icon and the build stamp, which must match the cache version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the splash shows the icon and a build stamp that matches the offline cache', () => {
  const html = read('index.html');
  assert.match(html, /<div id="splash"[^>]*>\s*<svg class="splash-icon"/);
  const stamp = html.match(/data-build="(\d+)">v(\d+) · (\d{1,2} \w{3} \d{4})</);
  assert.ok(stamp, 'build stamp present');
  assert.equal(stamp[1], stamp[2]);
  assert.equal(read('sw.js').match(/secondbrain-shell-v(\d+)/)[1], stamp[1], 'run npm run stamp to bump both');
});
