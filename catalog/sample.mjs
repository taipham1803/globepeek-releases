// How many cameras of each owner answer right now?  node publish/catalog/sample.mjs [per source] [seconds]
import fs from 'node:fs';
import { records } from './collect.mjs';
import { checkAll } from './health.mjs';
const R = path => new URL(`../../${path}`, import.meta.url).pathname;
const n = Number(process.argv[2] ?? 40), all = records(R('content/raw/feeds'), R('content'), JSON.parse(fs.readFileSync(R('content/sources.json'))));
const pick = [];
for (const k of new Set(all.map((c) => c.source + ':' + c.kind))) { const l = all.filter((c) => c.source + ':' + c.kind === k).sort(() => Math.random() - 0.5); pick.push(...l.slice(0, n)); }
const t = Date.now(), res = await checkAll(pick, { perHost: 16, budget: Number(process.argv[3] ?? 50) * 1000, retry: false });
const rows = {};
for (const c of pick) { if (!res.has(c.id)) continue; const r = (rows[`${c.source} ${c.kind}`] ??= { asked: 0, ok: 0, why: {} }); r.asked++; const w = res.get(c.id); if (w) r.why[w.replace(/old: .*/, 'old')] = (r.why[w.replace(/old: .*/, 'old')] ?? 0) + 1; else r.ok++; }
for (const [k, r] of Object.entries(rows)) console.log(k.padEnd(12), `${r.ok}/${r.asked}`.padEnd(8), `${Math.round((r.ok / r.asked) * 100)}%`, JSON.stringify(r.why));
console.log(`${Math.round((Date.now() - t) / 1000)} s`);
fs.writeFileSync('/dev/null', '');
