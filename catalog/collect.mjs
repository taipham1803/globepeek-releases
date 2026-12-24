// Fetches every feed and turns it into one list of records. A feed that fails tonight keeps last night's copy.
import fs from 'node:fs';
import path from 'node:path';
import { readers, clean } from './sources.mjs';

export async function fetchFeeds(dir, { offline = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const jobs = Object.values(readers).flatMap((r) => Object.entries(r.feeds)).filter(([, u]) => u !== 'content');
  if (offline) return;
  await Promise.all(jobs.map(async ([file, url]) => {
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(url, { headers: { 'user-agent': 'camera-catalog/1.0', 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(90000) });
        const b = Buffer.from(await r.arrayBuffer());
        if (r.ok && b.length > 500) return fs.writeFileSync(path.join(dir, file), b);
        throw new Error(`status ${r.status}, ${b.length} bytes`);
      } catch (e) { if (i === 2) console.log(`::warning::${file}: ${e.message}; using the previous copy`); }
    }
  }));
}

const decode = (b) => (b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.toString('utf8'));

export function records(dir, contentDir, sources, removed = new Set()) {
  const out = [];
  for (const s of sources.filter((s) => s.use)) {
    try {
      const r = readers[s.key];
      const f = Object.fromEntries(Object.entries(r.feeds).map(([n, u]) => [n, decode(fs.readFileSync(path.join(u === 'content' ? contentDir : dir, n)))]));
      const l = r.read(f).filter((c) => !removed.has(c.id));
      console.log(`${s.key}: ${l.length}`);
      for (const c of l) out.push({ source: s.key, ...c, ...(s.key === 'tube' ? {} : { name: clean(c.name) || c.name }) });
    } catch (e) { console.log(`::warning::${s.key} could not be read: ${e.message}`); }
  }
  return out;
}
