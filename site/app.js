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

let globe;

// The newest picture of a camera, or nothing if it shows only darkness or a "not available" card. Most sources let the page look at the pixels; the others are taken as they are.
const eye = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); eye.canvas.width = 32; eye.canvas.height = 24;
function shows(i) {
  eye.drawImage(i, 0, 0, 32, 24); const d = eye.getImageData(0, 0, 32, 24).data, v = [];
  for (let k = 0; k < d.length; k += 4) v.push((d[k] + d[k + 1] + d[k + 2]) / 3);
  v.sort((a, b) => a - b); const at = (p) => v[Math.floor(v.length * p)]; return at(0.75) > 34 && at(0.45) < 245 && at(0.9) - at(0.1) > 24;
}
const load = (c, plain) => new Promise((ok) => { const i = new Image(); i.alt = c.name; i.referrerPolicy = 'no-referrer'; if (!plain) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = fresh(c.still || c.media[0]); });
const lit = (c) => { try { const h = +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: c.zone }).format(); return h > 8 && h < 16; } catch { return false; } };
const photo = async (c, strict) => { const i = await load(c); return i ? (!strict || shows(i) ? i : null) : !strict || lit(c) || c.id.startsWith('hvo:') ? load(c, true) : null; };

// ---- a screen: snow while the picture is on its way, then the picture

const flakes = Array.from({ length: 5 }, (_, n) => { const d = new ImageData(180, 120); let s = n * 7919 + 17; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const r = s >> 16 & 255, v = 18 + r * r / 480; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } return d; });
class Screen {
  constructor(glass, snow) { this.glass = $(glass); this.snow = $(snow); this.cx = this.snow.getContext('2d'); }
  noise(on) { clearInterval(this.fall); this.snow.classList.toggle('on', on); if (!on) return; let n = 0; const draw = () => this.cx.putImageData(flakes[n++ % 5], 0, 0); draw(); if (!calm) this.fall = setInterval(draw, 60); }
  off() { clearInterval(this.timer); this.hls?.destroy(); this.hls = this.now = null; this.glass.replaceChildren(); this.noise(false); }
  /** Shows a camera. say(kind) hears what is really shown: a stream that does not start falls back to its newest picture. */
  async on(c, say, lost) {
    this.off(); this.now = c; const here = () => this.now === c, clear = () => here() && this.noise(false); say(c.kind);
    if (c.kind === 'tube') { // nothing may lie on YouTube's player, so there is no snow here
      const f = document.createElement('iframe'); f.src = `https://www.youtube.com/embed/${encodeURIComponent(c.media[0])}?autoplay=1&mute=1&playsinline=1&rel=0`; f.allow = 'autoplay; encrypted-media; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = c.name; this.glass.append(f); return;
    }
    this.noise(true);
    const next = async (first) => { const i = await photo(c, this.strict); if (!here()) return; if (i) { this.glass.replaceChildren(i); clear(); } else if (first) lost(); };
    const picture = () => { if (!here()) return; say('still'); next(true); clearInterval(this.timer); this.timer = setInterval(next, Math.max(60, c.refresh) * 1000, false); };
    if (c.kind === 'still') return picture();
    const v = document.createElement('video'); Object.assign(v, { muted: true, autoplay: true, playsInline: true, loop: c.kind === 'clip' }); v.addEventListener('playing', clear); this.glass.append(v);
    const back = () => { if (!here()) return; this.hls?.destroy(); this.hls = null; c.still ? picture() : lost(); }; setTimeout(() => { if (here() && v.isConnected && v.readyState < 2) back(); }, 9000);
    if (c.kind === 'clip' || v.canPlayType('application/vnd.apple.mpegurl')) { v.src = c.media[0]; v.onerror = back; return; }
    if (!window.Hls) await new Promise((ok) => { const s = document.createElement('script'); s.src = 'hls.min.js'; s.onload = s.onerror = ok; document.head.append(s); });
    if (!here()) return; if (!window.Hls?.isSupported()) return back();
    this.hls = new Hls({ manifestLoadingTimeOut: 8000 }); this.hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) back(); }); this.hls.loadSource(c.media[0]); this.hls.attachMedia(v); v.play().catch(() => {});
  }
}
const sign = (e, c) => (k) => { e.textContent = KIND[k] + (k === 'still' && c.refresh ? `, every ${Math.max(1, Math.round(c.refresh / 60))} min` : ''); e.className = 'sign ' + (k === 'tube' ? 'live' : k); };
const credit = (c) => c.kind === 'tube' ? 'Shown in the official YouTube player. The stream belongs to its channel.' : `Source: ${c.credit}`;

// ---- one camera, large

const dlg = $('#screen'), one = new Screen('#glass', '#snow');
function look(c) {
  $('#w-name').textContent = c.name; $('#w-place').textContent = where(c); $('#w-time').textContent = time(c.zone); $('#w-credit').textContent = credit(c); tv?.pause();
  if (!dlg.open) dlg.showModal(); one.on(c, sign($('#w-kind'), c), () => { $('#w-credit').textContent = 'No signal from this camera right now. Try another one.'; });
}
dlg.addEventListener('close', () => { one.off(); if (globe) { globe.home(); globe.select(undefined, false, 0); } });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
$('#w-close').onclick = () => dlg.close();
const open = (c, wait = 1500) => { if (globe) globe.select(c.id, true, 700); setTimeout(() => look(c), globe && !calm ? wait : 0); };
const surprise = () => JSON.parse(globe?.peek(Math.random()) || 'null');
$('#peek').onclick = () => { const c = surprise(); if (c) open(c, 1900); };
$('#w-next').onclick = () => { const c = surprise(); if (!c) return; globe.select(c.id, true, 700); look(c); };

// ---- the wall

/** Fills eight monitors with the first cameras of the list that have something to show. */
function wall(list) {
  const all = Array.from({ length: 8 }, () => { const b = document.createElement('button'); b.innerHTML = '<div class="monitor"><div class="picture"><canvas class="snow on" width="180" height="120"></canvas></div><div class="strip"><span></span><time></time></div></div>'; b.querySelector('canvas').getContext('2d').putImageData(flakes[0], 0, 0); return b; });
  $('#wall').replaceChildren(...all); let at = 0;
  all.forEach(async (b) => {
    while (at < list.length) {
      const c = list[at++], i = await photo(c, true); if (!i) continue;
      i.alt = ''; b.querySelector('.picture').prepend(i); b.querySelector('canvas').classList.remove('on'); b.querySelector('span').textContent = c.place || c.name; b.querySelector('time').textContent = time(c.zone); b.setAttribute('aria-label', `${c.name}, ${where(c)}, ${time(c.zone)}`); b.onclick = () => look(c); return;
    }
    b.remove();
  });
}

// ---- the television with its remote. Only open sources play here, never YouTube's player: snow and numbers lie on the picture.

let tv;
class Television {
  constructor(list) { this.list = list; this.at = 0; this.screen = new Screen('#tv-glass', '#tv-snow'); this.screen.strict = true; this.click = new Audio('sound/zap.m4a'); this.click.volume = 0.35; this.used = false; }
  zap(step) { this.at = (this.at + step + this.list.length) % this.list.length; this.show(); this.click.currentTime = 0; this.click.play().catch(() => {}); }
  show() {
    const c = this.list[this.at], n = String(this.at + 1).padStart(2, '0'), num = $('#tv-number'); this.used = true;
    $('#tv-no').textContent = num.textContent = n; num.classList.add('on'); clearTimeout(this.hide); this.hide = setTimeout(() => num.classList.remove('on'), 1800);
    $('#tv-name').textContent = c.name; $('#tv-place').textContent = where(c); $('#tv-time').textContent = time(c.zone); $('#tv-credit').textContent = credit(c);
    this.screen.on(c, sign($('#tv-kind'), c), () => { this.list.splice(this.at, 1); if (this.list.length) { this.at %= this.list.length; this.show(); } });
  }
  pause() { this.screen.off(); this.used = false; this.auto(false); }
  auto(on) { clearInterval(this.roll); $('#r-auto').setAttribute('aria-pressed', on); this.rolling = on; if (on) this.roll = setInterval(() => this.zap(1), 7000); }
}
$('#r-up').onclick = () => tv?.zap(1); $('#r-down').onclick = () => tv?.zap(-1); $('#r-auto').onclick = () => { if (!tv) return; tv.auto(!tv.rolling); if (tv.rolling) tv.zap(1); };
$('#r-peek').onclick = () => { if (tv) tv.zap(1 + Math.floor(Math.random() * (tv.list.length - 2))); };
const warm = new Screen('#tv-glass', '#tv-snow'); warm.noise(true); // snow until the list of cameras is here
const near = new IntersectionObserver(([e]) => { if (!tv) return; if (e.isIntersecting && !tv.used) tv.show(); else if (!e.isIntersecting && tv.used) tv.pause(); }, { threshold: 0.25 }); near.observe($('#tv'));

const film = $('#film'), video = $('#video');
fetch('video/film.mp4', { method: 'HEAD' }).then((r) => { if (r.ok) film.hidden = false; }).catch(() => {});
$('#play').onclick = () => { video.src = 'video/film.mp4'; video.controls = true; video.play(); film.classList.add('playing'); };
video.onloadedmetadata = () => { $('#film-time').textContent = `0:${String(Math.round(video.duration)).padStart(2, '0')}`; };
const utc = () => { $('#utc').textContent = new Date().toISOString().slice(11, 19) + ' UTC'; }; utc(); setInterval(utc, 1000);

// ---- the globe

const cv = $('#globe'), box = $('#labels'), tags = new Map(); let W, H, last = 0, seen = true, D;
function size() {
  const r = cv.getBoundingClientRect(); W = r.width; H = r.height; D = Math.min(devicePixelRatio || 1, 2); const small = W < 600;
  cv.width = W * D; cv.height = H * D; if (!globe) return;
  globe.resize(cv.width, cv.height, D); globe.layout(0, small ? 0.9 : 0.86);
}
function loop(t) {
  requestAnimationFrame(loop); if (!seen || document.hidden || dlg.open && calm) { last = 0; return; }
  const f = JSON.parse(globe.frame(Math.min(0.05, last ? (t - last) / 1000 : 0.016))); last = t; const live = new Set();
  for (const [k, key, text, x, y, a] of f.labels) { const id = k + key; live.add(id); let e = tags.get(id); if (!e) { e = document.createElement('span'); e.className = 'k' + k; e.textContent = k === 0 ? country(text) : text; box.append(e); tags.set(id, e); } e.style.opacity = a; e.style.transform = `translate(${x * W}px,${y * H + (k === 2 ? 24 : k === 1 ? -13 : 0)}px) translate(-50%,-50%)`; }
  for (const [id, e] of tags) if (!live.has(id)) { e.remove(); tags.delete(id); }
}
function light(l) { globe.filter([], l, false, Date.now() / 1000); const list = JSON.parse(globe.highlights(1)); for (const b of $('#lights').children) b.setAttribute('aria-pressed', b.dataset.l == l); if (l && list[0]) globe.select(list[0].id, true, 0); else globe.select(undefined, false, 0); $('#count').textContent = l ? `${globe.count().toLocaleString('en')} cameras have that light right now` : `${globe.count().toLocaleString('en')} cameras in ${globe.countries()} countries`; }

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
  // Good views from each kind of place, daylight first: the first of each kind for the wall, the rest for the television.
  const dull = /Lemon_Creek/; // mostly sky and a sign
  const taken = new Set(), pick = (kinds, each, ok = () => true) => { const out = []; for (const k of kinds) { globe.filter([k], 0, true, Date.now() / 1000); const got = []; for (const c of JSON.parse(globe.highlights(40))) { if (got.length === each) break; if (!ok(c) || dull.test(c.id) || taken.has(c.id) || taken.has(c.place + c.country)) continue; got.push(c); taken.add(c.id).add(c.place + c.country); } out.push(got); } return Array.from({ length: each }, (_, n) => out.map((g) => g[n]).filter(Boolean)).flat(); };
  const places = ['volcano', 'coast', 'mountain', 'city', 'harbor', 'snow', 'river', 'landmark', 'lake', 'road'];
  wall(pick(places, 3, (c) => c.kind !== 'tube' || c.still)); const day = (c) => (lit(c) ? 0 : 1);
  tv = new Television(pick(places, 4, (c) => c.kind !== 'tube').sort((a, b) => day(a) - day(b))); // where it is light comes first
  warm.off(); near.unobserve($('#tv')); near.observe($('#tv')); // asks again, for somebody who is already looking at the television light(0);
  $('#lights').onclick = (e) => { const l = e.target.dataset?.l; if (l !== undefined) light(+l); };
  window.globe = globe; window.look = look; window.tv = tv; requestAnimationFrame(loop); cv.classList.add('on'); document.body.dataset.ready = gpu ? 'webgpu' : 'webgl';
  const c = ask.get('c') && globe.camera(ask.get('c')); if (c) open(JSON.parse(c), 900);
} catch (e) { console.error(e); $('#lights').hidden = true; $('#peek').hidden = true; $('.now').hidden = $('#channels').hidden = true; $('#count').textContent = 'The globe needs a newer browser'; document.body.dataset.ready = 'none'; }
