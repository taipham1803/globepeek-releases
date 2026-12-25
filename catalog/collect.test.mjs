import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fetchFeeds, lost } from './collect.mjs';

const good = JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ id: i, name: 'camera' })));
async function serve(answers) {
  let n = 0;
  const s = http.createServer((q, r) => { const [code, body] = answers[Math.min(n++, answers.length - 1)]; if (!code) return q.socket.destroy(); r.writeHead(code); r.end(body); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}/`, tries: () => n, stop: () => s.close() };
}
async function run(answers, before) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feeds-')), f = path.join(dir, 'x.json'), s = await serve(answers);
  if (before) fs.writeFileSync(f, before);
  await fetchFeeds(dir, { pause: [1, 1], jobs: [['x.json', s.url]] });
  s.stop(); const out = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; fs.rmSync(dir, { recursive: true }); return [out, s.tries()];
}

test('a feed that answers on the third try is used', async () => assert.deepEqual(await run([[0], [503, 'busy'], [200, good]], 'old'), [good, 3]));
test('a feed that never answers keeps the previous copy', async () => assert.deepEqual(await run([[0]], good), [good, 3]));
test('half a file does not replace a whole one', async () => assert.deepEqual(await run([[200, good.slice(0, 900)]], good), [good, 3]));
test('without a previous copy nothing is invented', async () => assert.deepEqual(await run([[500, 'x']]), [null, 3]));

test('a source that vanishes is noticed, small changes and sources taken out on purpose are not', () => {
  const s = [{ key: 'isl', use: true }, { key: 'cal', use: true }, { key: 'sgp', use: true }, { key: 'nsw', use: false }];
  assert.deepEqual(lost({ isl: 166, cal: 2693, sgp: 8, nsw: 200 }, { cal: 2600, sgp: 8 }, s), ['isl']);
  assert.deepEqual(lost({ isl: 166 }, { isl: 160 }, s), []);
  assert.deepEqual(lost(undefined, { isl: 166 }, s), []);
  assert.deepEqual(lost({ cal: 2693 }, { isl: 166, cal: 2693 }, s), []);
});
