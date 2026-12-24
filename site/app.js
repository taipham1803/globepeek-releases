// The page's globe: the app's own engine as WebAssembly. Without WebGL the page still works, with pictures only.
const $ = (s) => document.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, ask = new URLSearchParams(location.search);
const STORE = ''; // the App Store address, once there is one
for (const a of document.querySelectorAll('[data-store]')) if (STORE) { a.href = STORE; a.hidden = false; }
if (STORE) $('#soon').hidden = true;

const KIND = { live: 'Live video', tube: 'Live video', clip: 'Short clip', still: 'Picture' };
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (c) => { try { return names.of(c); } catch { return c; } };
const flag = (c) => String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt()));
const time = (z) => { try { return new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: z }).format(); } catch { return ''; } };
const where = (c) => `${flag(c.country)} ${c.place && c.place !== c.name ? c.place + ', ' : ''}${country(c.country)}`;
const fresh = (u) => u + (u.includes('?') ? '&' : '?') + 't=' + Math.floor(Date.now() / 60000);

let globe, now, hls, timer;

// ---- an open window

const dlg = $('#window'), glass = $('#glass'), pane = dlg.querySelector('.pane');
function shut() { clearInterval(timer); hls?.destroy(); hls = null; glass.replaceChildren(); pane.classList.remove('open', 'tube'); }
async function look(c) {
  shut(); now = c;
  $('#w-kind').textContent = KIND[c.kind] + (c.kind === 'still' && c.refresh ? `, every ${Math.max(1, Math.round(c.refresh / 60))} min` : ''); $('#w-kind').className = 'sign ' + (c.kind === 'tube' ? 'live' : c.kind);
  $('#w-name').textContent = c.name; $('#w-place').textContent = where(c); $('#w-time').textContent = time(c.zone); $('#w-credit').textContent = c.kind === 'tube' ? 'Shown in the official YouTube player. The stream belongs to its channel.' : `Source: ${c.credit}`;
  if (!dlg.open) dlg.showModal();
  const picture = () => { const i = new Image(); i.alt = c.name; i.referrerPolicy = 'no-referrer'; i.src = fresh(c.still || c.media[0]); i.onerror = () => { if (now === c) $('#w-credit').textContent = 'This window is dark right now. Try another one.'; }; glass.replaceChildren(i); clearInterval(timer); timer = setInterval(() => { const n = new Image(); n.alt = c.name; n.onload = () => { if (now === c && dlg.open) glass.replaceChildren(n); }; n.src = fresh(c.still || c.media[0]); }, Math.max(60, c.refresh) * 1000); };
  if (c.kind === 'tube') { // nothing may lie on YouTube's player, so there are no shutters here
    pane.classList.add('tube'); const f = document.createElement('iframe'); f.src = `https://www.youtube.com/embed/${encodeURIComponent(c.media[0])}?autoplay=1&mute=1&playsinline=1&rel=0`; f.allow = 'autoplay; encrypted-media; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = c.name; glass.append(f); return;
  }
  if (c.kind === 'still') picture(); else {
    const v = document.createElement('video'); Object.assign(v, { muted: true, autoplay: true, playsInline: true, loop: c.kind === 'clip', poster: c.still }); glass.append(v);
    const back = () => { if (now === c && c.still) { $('#w-kind').textContent = 'Picture'; $('#w-kind').className = 'sign still'; picture(); } };
    if (c.kind === 'clip' || v.canPlayType('application/vnd.apple.mpegurl')) { v.src = c.media[0]; v.onerror = back; } else {
      if (!window.Hls) await new Promise((ok) => { const s = document.createElement('script'); s.src = 'hls.min.js'; s.onload = s.onerror = ok; document.head.append(s); });
      if (now !== c) return;
      if (window.Hls?.isSupported()) { hls = new Hls({ manifestLoadingTimeOut: 8000 }); hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) { hls?.destroy(); hls = null; back(); } }); hls.loadSource(c.media[0]); hls.attachMedia(v); v.play().catch(() => {}); } else back();
    }
  }
  setTimeout(() => { if (now === c) pane.classList.add('open'); }, calm ? 0 : 350);
}
dlg.addEventListener('close', () => { shut(); now = null; if (globe) { globe.home(); globe.select(undefined, false, 0); } });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
$('#w-close').onclick = () => dlg.close();
const open = (c, wait = 1500) => { if (globe) globe.select(c.id, true, 700); setTimeout(() => look(c), globe && !calm ? wait : 0); };
function peek() { const s = globe?.peek(Math.random()); if (!s) return; const c = JSON.parse(s); if (dlg.open) dlg.close(); open(c, 1900); }
$('#peek').onclick = peek; $('#w-next').onclick = peek;

// ---- pictures in the page

function row(list) {
  $('#row').replaceChildren(...list.map((c) => {
    const b = document.createElement('button'), p = document.createElement('div'), i = new Image(); p.className = 'pic'; i.alt = ''; i.onload = () => i.classList.add('on'); i.onerror = () => b.remove(); i.src = fresh(c.still || c.media[0]); p.append(i);
    const t = document.createElement('b'), s = document.createElement('small'); t.textContent = c.name; s.textContent = `${where(c)}, ${time(c.zone)}`; b.append(p, t, s); b.onclick = () => look(c); return b;
  }));
}
const film = $('#film'), video = $('#video');
fetch('video/film.mp4', { method: 'HEAD' }).then((r) => { if (r.ok) film.hidden = false; }).catch(() => {});
$('#play').onclick = () => { video.src = 'video/film.mp4'; video.controls = true; video.play(); film.classList.add('playing'); };

// ---- the globe

const cv = $('#globe'), box = $('#labels'), tags = new Map(); let W, H, last = 0, seen = true, D;
function size() {
  const r = cv.getBoundingClientRect(); W = r.width; H = r.height; D = Math.min(devicePixelRatio || 1, 2); const small = W < 900;
  cv.width = W * D; cv.height = H * D; if (!globe) return;
  globe.resize(cv.width, cv.height, D); globe.layout(small ? 0.36 : 0, small ? 0.86 : 0.8);
}
function loop(t) {
  requestAnimationFrame(loop); if (!seen || document.hidden || dlg.open && calm) { last = 0; return; }
  const f = JSON.parse(globe.frame(Math.min(0.05, last ? (t - last) / 1000 : 0.016))); last = t; const live = new Set();
  for (const [k, key, text, x, y, a] of f.labels) { const id = k + key; live.add(id); let e = tags.get(id); if (!e) { e = document.createElement('span'); e.className = 'k' + k; e.textContent = k === 0 ? country(text) : text; box.append(e); tags.set(id, e); } e.style.opacity = a; e.style.transform = `translate(${x * W}px,${y * H + (k === 2 ? 24 : k === 1 ? -13 : 0)}px) translate(-50%,-50%)`; }
  for (const [id, e] of tags) if (!live.has(id)) { e.remove(); tags.delete(id); }
}
function light(l) { globe.filter([], l, false, Date.now() / 1000); const list = JSON.parse(globe.highlights(1)); for (const b of $('#lights').children) b.setAttribute('aria-pressed', b.dataset.l == l); if (l && list[0]) globe.select(list[0].id, true, 0); else globe.select(undefined, false, 0); $('#count').textContent = l ? `${globe.count().toLocaleString('en')} windows have that light at this moment` : `${globe.count().toLocaleString('en')} windows in ${globe.countries()} countries and regions`; }

let hold = null, moved = 0, pts = new Map(), gap = 0;
cv.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); hold = [e.clientX, e.clientY, e.timeStamp]; moved = 0; gap = 0; cv.setPointerCapture(e.pointerId); globe?.touch(true); });
cv.addEventListener('pointermove', (e) => {
  if (!hold || !globe) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) globe.pinch(d / gap, 0.016); gap = d; moved = 99; return; }
  const dx = e.clientX - hold[0], dy = e.clientY - hold[1]; moved += Math.abs(dx) + Math.abs(dy); globe.drag(dx, dy, Math.max(0.004, (e.timeStamp - hold[2]) / 1000)); hold = [e.clientX, e.clientY, e.timeStamp];
});
const up = (e) => { if (!hold) return; pts.delete(e.pointerId); globe?.touch(false); hold = null; if (e.type === 'pointerup' && moved < 8 && globe) { const r = cv.getBoundingClientRect(), s = globe.pick((e.clientX - r.left) / W, (e.clientY - r.top) / H); if (s) open(JSON.parse(s)); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(cv);

try {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }).then((b) => new Uint8Array(b));
  size();
  const { default: init, Globe } = await import('./globe.js');
  const [ca, wo, li, la, re, st] = await Promise.all([get('data/cameras.bin'), get('data/world.bin'), get('data/lights-2k.jpg'), get('data/land-2k.jpg'), get('data/relief-2k.jpg'), fetch('data/status.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), init()]);
  const gpu = !!(navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))) && !ask.has('gl');
  globe = await Globe.start(cv, ca, wo, li, la, re, D, Date.now() / 1000, gpu);
  if (st) globe.status(st.down, st.off);
  globe.look(0, 1, calm, true); size(); light(0); globe.home();
  // One good view from each kind of place, daylight first.
  const mix = [], taken = new Set();
  for (const k of ['volcano', 'coast', 'mountain', 'city', 'harbor', 'snow', 'river', 'landmark', 'lake', 'road']) { globe.filter([k], 0, true, Date.now() / 1000); const c = JSON.parse(globe.highlights(6)).find((c) => !taken.has(c.id) && !taken.has(c.place + c.country)); if (c) { mix.push(c); taken.add(c.id).add(c.place + c.country); } }
  row(mix.slice(0, 8)); light(0);
  $('#lights').onclick = (e) => { const l = e.target.dataset?.l; if (l !== undefined) light(+l); };
  window.globe = globe; window.look = look; requestAnimationFrame(loop); cv.classList.add('on'); document.body.dataset.ready = gpu ? 'webgpu' : 'webgl';
  const c = ask.get('c') && globe.camera(ask.get('c')); if (c) open(JSON.parse(c), 900);
} catch (e) { console.error(e); $('#lights').hidden = true; $('#peek').hidden = true; $('.now').hidden = true; document.body.dataset.ready = 'none'; }
