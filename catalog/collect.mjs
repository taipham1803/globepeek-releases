// Fetches every feed and turns it into one list of records. A feed that fails keeps the copy of the run before (on GitHub: from the
// cache, see the workflow). On 25 December 2026 there was no such copy, and Iceland was missing for a few hours.
import fs from 'node:fs';
import path from 'node:path';
import { readers, clean } from './sources.mjs';

const feeds = () => Object.values(readers).flatMap((r) => Object.entries(r.feeds)).filter(([, u]) => u !== 'content');
// London wants its users registered; the key is a secret of the public repo and never in a file or in the log.
const secrets = () => ({ 'tfl.json': ['app_key', process.env.TFL_APP_KEY?.trim()] });
const withKey = (url, [name, key] = []) => { if (!key) return url; const u = new URL(url); u.searchParams.set(name, key); return u; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchFeeds(dir, { offline = false, pause = [5e3, 25e3], jobs = feeds(), keys = secrets() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  if (offline) return;
  await Promise.all(jobs.map(async ([file, url]) => {
    const keyed = !!keys[file]?.[1];
    for (let i = 0; i < 3; i++) {
      try {
        // The last try goes without the key: a key that was refused must not cost a whole city.
        const r = await fetch(i < 2 ? withKey(url, keys[file]) : url, { headers: { 'user-agent': 'camera-catalog/1.0', 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(90000) });
        const b = Buffer.from(await r.arrayBuffer());
        if (!r.ok || b.length <= 500) throw new Error(`status ${r.status}, ${b.length} bytes`);
        if (/json$/.test(file)) JSON.parse(decode(b)); // half a file must not replace a whole one
        if (keyed) console.log(i < 2 ? `${file}: fetched with its key` : `::warning::${file}: its key was refused, fetched without`);
        return fs.writeFileSync(path.join(dir, file), b);
      } catch (e) {
        if (i < 2) await sleep(pause[i]);
        else console.log(`::warning::${file}: ${e.message}; ${fs.existsSync(path.join(dir, file)) ? 'using the previous copy' : 'and there is no previous copy'}`);
      }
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

/** Sources in use that had cameras in the list online and lost most of them in the new one: a fault, not news. */
export const lost = (old, now, sources) => sources.filter((s) => s.use && (old?.[s.key] ?? 0) > 5 && (now?.[s.key] ?? 0) < old[s.key] / 2).map((s) => s.key);
