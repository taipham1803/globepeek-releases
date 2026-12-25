// Rebuilds the camera list and the health report into <site>/data.
//   node nightly.mjs <site> [status]    "status" only refreshes the health report
// If anything looks wrong, what is already online stays.
import fs from 'node:fs';
import path from 'node:path';
import { fetchFeeds, lost, records } from './collect.mjs';
import { checkAll, twins } from './health.mjs';
globalThis.fs = fs; // the wasm builder reads and writes through it

const here = import.meta.dirname, [site, mode = 'full'] = process.argv.slice(2), data = path.join(site, 'data');
const ONLINE = process.env.DATA_URL ?? 'https://taipham1803.github.io/globepeek-releases/data/';
const FILES = ['cameras.bin', 'version.json', 'status.json'];
const read = (f, or) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : or);
const lines = (f) => new Set(read(f, '').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));
fs.mkdirSync(data, { recursive: true });

async function keep() {
  for (const f of FILES) {
    const r = await fetch(ONLINE + f).catch(() => null);
    if (r?.ok) fs.writeFileSync(path.join(data, f), Buffer.from(await r.arrayBuffer()));
  }
}

try {
  const sources = JSON.parse(read(`${here}/sources.json`)), feeds = `${here}/raw/feeds`;
  await fetchFeeds(feeds, { offline: process.env.OFFLINE === '1' });
  const all = records(feeds, here, sources, lines(`${here}/removed.txt`));
  const sizes = new Map(), res = await checkAll(all, { perHost: 16, budget: 12 * 60e3, sizes });
  // Video gone but the photo of the same view still comes in: show that, and say so.
  const second = all.filter((c) => res.get(c.id) && c.kind === 'live' && c.still);
  for (const c of second) Object.assign(c, { kind: 'still', media: c.still });
  for (const [id, why] of await checkAll(second, { perHost: 16, budget: 4 * 60e3, sizes })) res.set(id, why);
  const cards = await twins(all, sizes), noPhoto = [];
  for (const c of all) if (cards.has(c.id)) { if (c.kind === 'still') res.set(c.id, 'not a view'); else { c.still = ''; noPhoto.push(c.id); } }
  console.log(`${second.length} videos shown as photos, ${cards.size - noPhoto.length} cards instead of a view, ${noPhoto.length} videos without a photo`);
  const down = new Set(JSON.parse(read(`${here}/tube_down.json`, '[]')));
  const usable = [], bySource = {};
  for (const c of all) {
    const s = (bySource[c.source] ??= { cameras: 0, up: 0, video: 0 });
    if (res.get(c.id)) down.add(c.id);
    s.cameras++; if (!down.has(c.id)) { s.up++; if (c.kind === 'live') s.video++; }
    if (res.get(c.id) !== 'not a view') usable.push(c); // a card is not a camera; the feed brings it back once it shows something
  }
  for (const [k, s] of Object.entries(bySource)) console.log(k, JSON.stringify(s));
  const why = {}; for (const w of res.values()) if (w) why[w] = (why[w] ?? 0) + 1;
  console.log('reasons', JSON.stringify(why));
  // A whole source that stopped answering is switched off until it is back.
  const off = [...lines(`${here}/off.txt`), ...Object.entries(bySource).filter(([, s]) => s.cameras > 5 && s.up / s.cameras < 0.3).map(([k]) => k)];
  if (off.length) console.log('::warning::switched off:', off.join(', '));
  const status = { checked: Math.round(Date.now() / 1000), off: [...new Set(off)], down: [...down].filter((id) => usable.some((c) => c.id === id)) };
  if (status.down.length > usable.length / 2) throw new Error(`${status.down.length} of ${usable.length} down: not believable`);
  if (mode === 'full') {
    fs.writeFileSync(`${here}/raw/cameras.json`, JSON.stringify({ sources, cameras: usable }));
    const { catalog } = await import('./catalog.mjs');
    fs.mkdirSync(`${here}/new`, { recursive: true });
    catalog(`${here}/raw`, `${here}/raw/cameras.json`, `${here}/new`);
    const v = JSON.parse(read(`${here}/new/version.json`));
    const old = await fetch(ONLINE + 'version.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (v.cameras < 3000 || v.countries < 20 || (old && v.cameras < old.cameras * 0.6)) throw new Error(`suspicious list: ${JSON.stringify(v)}`);
    const gone = lost(old?.sources, v.sources, sources);
    if (gone.length) throw new Error(`lost most of ${gone.join(', ')}: ${JSON.stringify(v)}`);
    await keep();
    for (const f of ['cameras.bin', 'version.json']) fs.copyFileSync(`${here}/new/${f}`, path.join(data, f));
    console.log('new list', JSON.stringify(v));
  } else await keep();
  fs.writeFileSync(path.join(data, 'status.json'), JSON.stringify(status));
  console.log(`status: ${status.down.length} down, off: ${status.off}`);
} catch (e) {
  console.log('::warning::keeping what is online:', e.message);
  await keep();
}
