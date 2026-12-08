// Before publishing: bump the offline cache version and stamp it, with today's
// date, onto the splash. Run with `npm run stamp`.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const sw = readFileSync(at('sw.js'), 'utf8');
const n = Number(sw.match(/secondbrain-shell-v(\d+)/)[1]) + 1;
writeFileSync(at('sw.js'), sw.replace(/secondbrain-shell-v\d+/, `secondbrain-shell-v${n}`));
const date = new Date().toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });
const html = readFileSync(at('index.html'), 'utf8')
  .replace(/<p class="splash-build" data-build="\d+">[^<]*<\/p>/, `<p class="splash-build" data-build="${n}">v${n} · ${date}</p>`);
writeFileSync(at('index.html'), html);
console.log(`v${n} · ${date}`);
