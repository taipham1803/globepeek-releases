import { createHash } from 'node:crypto';
// Does a camera really answer? One light request per photo or clip, up to three per stream.
const UA = 'camera-catalog/1.0';
const GENTLE = { 'weathercam.digitraffic.fi': [4, 900] }; // owners with a tight limit: [at a time, ms between]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Is the sun well up there? Good to about a degree. */
export function sunny(lat, lon, ms) {
  const r = Math.PI / 180, d = ms / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * r, l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = (280.46061837 + 360.98564736629 * d + lon) * r - ra;
  return Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(h) > Math.sin(6 * r);
}

async function ask(url, { method = 'GET', headers = {}, ms = 12000, text = false } = {}) {
  const r = await fetch(url, { method, headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(ms), redirect: 'follow' });
  const body = text ? await r.text() : (r.body?.cancel?.().catch(() => {}), '');
  return { status: r.status, type: r.headers.get('content-type') ?? '', size: Number(r.headers.get('content-length') ?? NaN), at: Date.parse(r.headers.get('last-modified') ?? ''), body, url: r.url };
}

/** Resolves to null when fine, else a short reason. `sizes` collects picture sizes for `twins`. */
export async function check(c, now = Date.now(), sizes) {
  try {
    if (c.kind === 'tube') return null; // checked separately, see tube.mjs
    if (c.media.startsWith('https://api.data.gov.sg/')) return null; // the feed itself lists what exists
    if (c.kind === 'live') {
      const a = await ask(c.media, { text: true });
      if (a.status !== 200) return `list ${a.status}`;
      if (!a.body.startsWith('#EXTM3U')) return 'not a stream';
      const line = (t) => t.split(/\r?\n/).find((l) => l && l[0] !== '#');
      let b = a, seg = line(a.body);
      if (/#EXT-X-STREAM-INF/.test(a.body)) {
        if (!seg) return 'empty stream';
        b = await ask(new URL(seg, a.url).href, { text: true });
        if (b.status !== 200) return `inner list ${b.status}`;
        seg = line(b.body);
      }
      if (!seg || !/#EXTINF/.test(b.body)) return 'no pictures in the stream';
      const s = await ask(new URL(seg, b.url).href, { headers: { range: 'bytes=0-1' } });
      if (s.status !== 200 && s.status !== 206) return `picture ${s.status}`;
      if (c.still && sizes) { const p = await ask(c.still, { method: 'HEAD' }).catch(() => null); if (p?.status === 200 && p.size > 0) sizes.set(c.id, p.size); }
      return null;
    }
    const r = await ask(c.media.split(' ')[0], { method: 'HEAD' });
    if (r.status !== 200) return `status ${r.status}`;
    if (!(c.kind === 'clip' ? /^video\// : /^image\//).test(r.type)) return `is ${r.type || 'unknown'}`;
    if (r.size < 1500) return 'empty picture';
    if (c.kind === 'still' && r.size > 0) sizes?.set(c.id, r.size);
    // Some cameras only work by day, so two days without anything new is the limit.
    if (now - r.at > 2 * 864e5) return `old: ${Math.round((now - r.at) / 864e5)} days`;
    // Bright day outside, but still last night's picture: it is stuck.
    const old = (now - r.at) / 36e5;
    if (c.kind === 'still' && old > 5 && sunny(c.lat, c.lon, now) && sunny(c.lat, c.lon, now - 3 * 36e5)) return `stuck for ${Math.round(old / 6) * 6} hours`;
    return null;
  } catch (e) {
    return e.name === 'TimeoutError' ? 'timeout' : `error ${e.cause?.code ?? e.name}`;
  }
}

/** The first drawn lines of a JPEG. Cards with a clock on them differ only further down; two real views never start alike. */
export function print(b) {
  for (let i = 2; i + 4 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] === 0xda) { const at = i + 2 + b.readUInt16BE(i + 2); return createHash('sha1').update(b.subarray(at, at + 150)).digest('hex'); }
  return createHash('sha1').update(b).digest('hex');
}
/** Pictures whose size is suspiciously common at their source: exactly the same three times, or a sharp peak. */
export function suspects(list, sizes) {
  const by = new Map(), out = [];
  for (const c of list) if (sizes.has(c.id)) by.has(c.source) ? by.get(c.source).push(c) : by.set(c.source, [c]);
  for (const l of by.values()) {
    l.sort((a, b) => sizes.get(a.id) - sizes.get(b.id)); const n = l.map((c) => sizes.get(c.id));
    const near = n.map((v, i) => { let a = i, b = i; while (a > 0 && v - n[a - 1] <= 60) a--; while (b < n.length - 1 && n[b + 1] - v <= 60) b++; return b - a + 1; }), usual = [...near].sort((a, b) => a - b)[near.length >> 2];
    l.forEach((c, i) => { if ((n[i] === n[i - 2] || n[i] === n[i + 2] || (n[i] === n[i - 1] && n[i] === n[i + 1])) || (near[i] >= 8 && near[i] > 3 * usual)) out.push(c); });
  }
  return out;
}
/** Finds "Temporarily unavailable" cards: three or more suspects of one source that start with the very same lines. */
export async function twins(list, sizes, { perHost = 12 } = {}) {
  const q = suspects(list, sizes), prints = new Map();
  await Promise.all(Array.from({ length: perHost }, async () => {
    for (let c; (c = q.shift()); ) try {
      const r = await fetch((c.kind === 'still' ? c.media : c.still).split(' ')[0], { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12000) });
      const k = c.source + print(Buffer.from(await r.arrayBuffer()));
      prints.has(k) ? prints.get(k).push(c.id) : prints.set(k, [c.id]);
    } catch { /* it answered a moment ago, so leave it in */ }
  }));
  return new Set([...prints.values()].filter((v) => v.length > 2).flat());
}

/** Checks everything, never more than `perHost` requests at one owner at a time. Slow ones get a second chance. */
export async function checkAll(list, { perHost = 12, pause = 0, budget = Infinity, retry = true, sizes } = {}) {
  const by = new Map(), out = new Map(), end = Date.now() + budget;
  for (const c of list) {
    const h = c.kind === 'tube' ? 'tube' : new URL(c.media.split(' ')[0]).host;
    if (!by.has(h)) by.set(h, []);
    by.get(h).push(c);
  }
  await Promise.all([...by].flatMap(([h, q]) => Array.from({ length: Math.min(GENTLE[h]?.[0] ?? perHost, q.length) }, async () => {
    for (let c; (c = q.shift()) && Date.now() < end; ) {
      let why = await check(c, Date.now(), sizes);
      if (why && retry && /timeout|error|429|50\d/.test(why)) { await sleep(/429/.test(why) ? 4000 : 400); why = await check(c, Date.now(), sizes); }
      out.set(c.id, /429/.test(why ?? '') ? null : why); // "too many questions" says nothing about the camera
      if (GENTLE[h] || pause) await sleep(GENTLE[h]?.[1] ?? pause);
    }
  })));
  return out;
}
