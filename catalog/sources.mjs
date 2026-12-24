// One reader per camera owner: raw feed text in, plain records out. No network here, so every reader can be tested.
// Terms, wording and dates read are in docs/SOURCES.md; a source without an entry in sources.json is never published.

const DIR = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const WORDS = { north: 'N', northeast: 'NE', east: 'E', southeast: 'SE', south: 'S', southwest: 'SW', west: 'W', northwest: 'NW' };
/** "N-E", "Northeast", "SOUTH", "west" -> degrees */
export function heading(s) {
  if (!s) return undefined;
  const k = String(s).toLowerCase().replace(/[^a-z]/g, '').replace(/bound$/, '');
  return DIR[WORDS[k] ?? k.toUpperCase()];
}

const SMALL = new Set(['at', 'of', 'the', 'near', 'on', 'to', 'and', 'in', 'for', 'from', 'by', 'with', 'east', 'west', 'north', 'south', 'off']);
const KEEP = /^(?:I|US|SR|DE|RT|CA|SB|NB|EB|WB|MD|PA|NJ|II|III|IV|TV|JFK|UC|HWY|[A-Z]\d+|\d+[A-Z]?)$/;
/** ALL CAPS -> readable */
export function title(s) {
  if (/[a-z]/.test(s)) return s.trim();
  return s.trim().split(/\s+/).map((w, i) => {
    if (KEEP.test(w)) return w === 'HWY' ? 'Hwy' : w;
    const l = w.toLowerCase();
    if (i && SMALL.has(l)) return l;
    return l.replace(/(^|[-/(])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }).join(' ');
}

// Road-office shorthand into words a visitor reads. Runs last, over every open source.
const PLAIN = [
  [/\s*\((?:\d{1,4}|NB|SB|EB|WB)\)/g, ''], [/\s+(?:ED\d+\s+|EO\s+|WO\s+)?[NSEW]B(?:\s*\d+)?(?:\s+(?:EO|WO))?$/i, ''], [/\b([NSEW])\/O\b\.?/g, (_, d) => `${{ N: 'north', S: 'south', E: 'east', W: 'west' }[d]} of`], [/\s*\([CD]\d+\)/g, ''], [/^(I|SR|US)-(\d+):\s*/, '$1-$2 '], [/^[A-Z][a-z]{2}-(\d+)-\s?/, 'Highway $1 '], [/\bCr\b(?= at| near|$)/g, 'Creek'], [/\bFk\b/g, 'Fork'], [/\bLk\b/g, 'Lake'], [/\bCnty\b/g, 'County'], [/\s+(?:AK|AL|AZ|AR|CO|CT|FL|GA|ID|IL|IA|KS|KY|LA|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|PA|RI|SC|SD|TN|TX|UT|VT|VA|WV|WI|WY|Mn|Ny)$/g, ''], [/\bCrt\b/g, 'Court'], [/\bPlc\b/g, 'Place'], [/\bSr-/g, 'SR-'], [/\bUs-(?=\d)/g, 'US-'],
  [/\bHWY\b/g, 'Hwy'], [/\b(?:nr|NR|Nr)\b\.?/g, 'near'], [/\bCk\b\.?/g, 'Creek'], [/\bRv\b\.?/g, 'River'], [/\bXing\b/g, 'crossing'], [/\bJct\b\.?/g, 'junction'],
  [/\bSth\b/g, 'South'], [/\bNth\b/g, 'North'], [/\bLwr\b/g, 'Lower'], [/\bCmn\b/g, 'Common'], [/\bRdb\b|\bRDB\b|\bRbt\b/g, 'Roundabout'], [/\bGdns\b/g, 'Gardens'], [/\bSevn Sistrs\b/g, 'Seven Sisters'], [/\bBuck Palace\b/g, 'Buckingham Palace'], [/\bWandworth\b/g, 'Wandsworth'],
  [/\bStatoin\b/g, 'Station'], [/\b(North|South|East|West) Bound\b/g, (_, d) => `${d}bound`], [/\bExpress Way\b/g, 'Expressway'],
  [/\s+C(\d)$/, ', camera $1'], [/\s+Camera (\d)$/, ', camera $1'], [/\bvt\s?(\d+)\b/g, 'road $1'], [/\bkko\b/g, 'town'],
  [/ (Of|At|Near) (?=[a-zA-Z])/g, (m) => m.toLowerCase()],
  [/ (West|East|North|South|At|Of|Near|Just|To|The) (?=[a-zA-Z])/g, (m, w, i, all) => (/^(Of|At|Near|Just|To|The)$/.test(w) || /^(of|side)\b/i.test(all.slice(i + m.length)) ? m.toLowerCase() : m)],
];
export function clean(s) {
  s = s.replace(/\b[A-Z][A-Z'’]{3,}\b/g, (w) => (KEEP.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
  for (const [a, b] of PLAIN) s = s.replace(a, b);
  s = s.replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/^[\s:,-]+|[\s:,-]+$/g, '');
  return s && s[0].toUpperCase() + s.slice(1);
}

// What a name says about the view. Worth is how much people like looking at it.
const HINTS = [
  [/\b(sewer|flume|staff|culvert|outfall|outflow|stand ?pipe|weir|gage)\b/i, null, -160],
  [/\b(grand canyon|bright angel|yosemite|merced|moraine park|baker gulch|yellowstone|zion|denali|glacier bay|acadia|great smoky|olympic|valdez|homer|klukwan)\b/i, null, 420],
  [/\b(beach|surf|boardwalk|ocean|seaside|playa|plage|coastal|coastcam)\b/i, 'coast', 260],
  [/\b(harbou?r(?! river)|marina|wharf|quay|waterfront)\b/i, 'harbor', 200],
  [/\b(lake|reservoir|pond|lagoon)\b/i, 'lake', 200],
  [/\b(volcano|lava|crater|k[iī]lauea|mauna|caldera)\b/i, 'volcano', 600],
  [/\b(mountain|mount|peak|canyon|glacier|gorge)\b/i, 'mountain', 260],
  [/\b(snow|ski|avalanche)\b/i, 'snow', 220],
  [/\b(forest|refuge|preserve|national park|state park)\b/i, 'park', 70],
  [/\b(falls|waterfall|geyser)\b/i, null, 120],
];
// Street names lie ("Beach Blvd"), so a road camera only gets what its name can really promise.
const ROAD_HINTS = [
  [/\b(bay bridge|golden gate|richmond bridge|carquinez|san mateo bridge|tower (bridge|brdg)|harbour bridge|suspension bridge|tsing ma)\b(?! r(oa)?d\b)/i, 'landmark', 380],
  [/\b(bridge|viaduct|embankment)\b/i, null, 70],
  [/\b(summit|pass|mt\.?|mount|glacier|sierra)\b(?! (ave|blvd|st|rd|road|street)\b)/i, 'mountain', 200],
  [/\b(ski|avalanche)\b/i, 'snow', 200],
];
function hints(text, cats, score) {
  const c = new Set(cats);
  let best = 0;
  for (const [re, cat, worth] of c.has('road') ? ROAD_HINTS : HINTS) if (re.test(text) && !(cat === 'mountain' && c.has('city'))) { if (cat) c.add(cat); best = worth < 0 ? worth : Math.max(best, worth); if (worth < 0) break; }
  return { cats: [...c], score: Math.max(10, Math.min(1000, Math.round(score + best))) };
}
const km = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r; return Math.hypot(x, y) * 6371; };
const num = (v) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? NaN : n; };

export const readers = {
  /** London: a short clip and a photo per camera, renewed about every five minutes. */
  tfl: {
    feeds: { 'tfl.json': 'https://api.tfl.gov.uk/Place/Type/JamCam' },
    read(f) {
      return JSON.parse(f['tfl.json']).flatMap((c) => {
        const p = Object.fromEntries((c.additionalProperties ?? []).map((x) => [x.key, x.value]));
        if (p.available !== 'true' || !p.videoUrl) return [];
        const near = km(c.lat, c.lon, 51.507, -0.122);
        const name = c.commonName.replace(/\bRbt\b/g, 'Roundabout').replace(/\bUpass\b/g, 'Underpass').replace(/\bJct\b|\bJcn\b/g, 'Junction').replace(/\s*\/\s*/g, ' / ');
        return [{ id: `tfl:${c.id.replace('JamCams_', '')}`, name, place: 'London', country: 'GB', lat: c.lat, lon: c.lon, kind: 'clip', media: p.videoUrl, still: p.imageUrl, refresh: 300, heading: heading(p.view), ...hints(name, ['city', 'road'], 190 + (near < 3 ? 230 : near < 7 ? 90 : 0)) }];
      });
    },
  },

  /** Finland: road weather stations, one to four views each. */
  fin: {
    feeds: { 'fin.json': 'https://tie.digitraffic.fi/api/weathercam/v1/stations' },
    read(f) {
      return JSON.parse(f['fin.json']).features.flatMap((s) => {
        const p = s.properties, views = (p.presets ?? []).filter((v) => v.inCollection);
        if (p.collectionStatus !== 'GATHERING' || p.state || !views.length) return [];
        const [lon, lat] = s.geometry.coordinates;
        const m = /^([a-z]+)(\d+)_(.+)$/i.exec(p.name);
        const spot = (m ? m[3] : p.name).replace(/_/g, ' ').trim();
        const name = m && Number(m[2]) ? `${spot}, road ${Number(m[2])}` : spot;
        // Close-ups of the road surface end in 09 and show nothing but asphalt.
        const good = views.filter((v) => !v.id.endsWith('09'));
        const use = (good.length ? good : views).slice(0, 6);
        const north = lat > 66.5 ? 240 : lat > 64.5 ? 90 : 0;
        const h = hints(name, ['road', ...(lat > 64.5 ? ['snow'] : [])], 230 + north);
        return [{ id: `fin:${p.id}`, name, country: 'FI', lat, lon, kind: 'still', media: use.map((v) => `https://weathercam.digitraffic.fi/${v.id}.jpg`).join(' '), still: `https://weathercam.digitraffic.fi/${use[0].id}.jpg`, refresh: 600, ...h }];
      });
    },
  },

  /** Iceland: mountain passes and coast roads, up to several views per mast. */
  isl: {
    feeds: { 'isl.json': 'https://gagnaveita.vegagerdin.is/api/vefmyndavelar2014_1' },
    read(f) {
      const by = new Map();
      for (const c of JSON.parse(f['isl.json'])) {
        if (!/^https:/.test(c.Slod ?? '')) continue;
        const k = by.get(c.Maelist_nr);
        if (k) k.views.push(c.Slod); else by.set(c.Maelist_nr, { ...c, views: [c.Slod] });
      }
      return [...by.values()].map((c) => {
        const cats = ['road'];
        if (/hei[ðd]i|skar[ðd]|fjall|háls|gil/i.test(c.Myndavel)) cats.push('mountain', 'snow');
        return { id: `isl:${c.Maelist_nr}`, name: c.Myndavel, country: 'IS', lat: c.Breidd, lon: c.Lengd, kind: 'still', media: c.views.slice(0, 6).join(' '), still: c.views[0], refresh: 600, cats, score: 420 + (cats.length > 1 ? 160 : 0) };
      });
    },
  },

  /** Singapore: the address of a picture changes with every picture; the app asks for the newest one. */
  sgp: {
    feeds: { 'sgp.json': 'https://api.data.gov.sg/v1/transport/traffic-images' },
    read(f) {
      return (JSON.parse(f['sgp.json']).items?.[0]?.cameras ?? []).map((c) => {
        const { latitude: lat, longitude: lon } = c.location;
        const link = km(lat, lon, 1.447, 103.769) < 1.2 ? 'Woodlands Causeway' : km(lat, lon, 1.3487, 103.635) < 1.5 ? 'Tuas Second Link' : null;
        return { id: `sgp:${c.camera_id}`, name: link ? `${link}, camera ${c.camera_id}` : `Expressway camera ${c.camera_id}`, place: 'Singapore', country: 'SG', lat, lon, kind: 'still', media: `https://api.data.gov.sg/v1/transport/traffic-images#${c.camera_id}`, refresh: 60, cats: ['city', 'road'], score: link ? 480 : 330 };
      });
    },
  },

  /** New South Wales. */
  nsw: {
    feeds: { 'nsw.json': 'https://data.livetraffic.com/cameras/traffic-cam.json' },
    read(f) {
      return JSON.parse(f['nsw.json']).features.map((c) => {
        const p = c.properties, [lon, lat] = c.geometry.coordinates;
        const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(p.title);
        return { id: `nsw:${c.id}`, name: m ? m[1] : p.title, place: m ? m[2] : '', country: 'AU', lat, lon, kind: 'still', media: p.href, still: p.href, refresh: 60, heading: heading(p.direction), ...hints(`${p.title} ${p.view}`, ['road', ...(km(lat, lon, -33.86, 151.21) < 12 ? ['city'] : [])], 220) };
      });
    },
  },

  /** Hong Kong: a photo every two minutes. */
  hkg: {
    feeds: { 'hkg.csv': 'https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.csv' },
    read(f) {
      const [head, ...rows] = f['hkg.csv'].replace(/^\uFEFF+/, '').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
      const at = Object.fromEntries(head.map((h, i) => [h.replace(/\uFEFF/g, '').trim(), i]));
      return rows.map((r) => {
        const key = r[at.key], lat = num(r[at.latitude]), lon = num(r[at.longitude]);
        const name = r[at.description].replace(/\s*\[[^\]]*\]\s*$/, '').replace(/\s*\(\d+\)$/, '');
        const centre = km(lat, lon, 22.288, 114.165) < 3.5;
        const h = hints(name, ['city', 'road'], (key.startsWith('AID') ? 110 : 210) + (centre ? 170 : 0));
        if (/tunnel|interchange/i.test(name)) h.score -= 60;
        return { id: `hkg:${key}`, name, place: `${r[at.district]}, Hong Kong`, country: 'HK', lat, lon, kind: 'still', media: r[at.url], still: r[at.url], refresh: 120, heading: heading(/- (\w+)bound\b/i.exec(name)?.[1]), ...h };
      });
    },
  },

  /** US rivers, lakes and beaches (US Geological Survey), most with a time-lapse. */
  usgs: {
    feeds: { 'usgs.json': 'https://api.waterdata.usgs.gov/nims/v0/cameras' },
    read(f, now = Date.now()) {
      return JSON.parse(f['usgs.json']).flatMap((c) => {
        // Hidden ones, and ones that have not sent a picture for two days.
        if (c.hideCam === true || !(now - Date.parse(c.newestImageDT) < 2 * 864e5)) return [];
        const lat = num(c.lat), lon = num(c.lng), id = c.camId, base = 'https://usgs-nims-images.s3.amazonaws.com';
        const name = c.camName.replace(/_/g, ' ').replace(/\s+at\s+/i, ' at ').replace(/\b(blw?|below)\b/gi, 'below').replace(/\b(abv|above)\b/gi, 'above').replace(/\bnr\b/gi, 'near').replace(/(?<=\w )R\b(?! ?\d)/g, 'River').replace(/(?<=\w )C[RK]?\b(?! ?\d)/g, 'Creek').replace(/\s+in Grand Canyon National Park\b/i, ', Grand Canyon').replace(/\s+(up|down)stream$/i, '').trim();
        const text = `${name} ${c.camDesc ?? ''}`;
        const coast = /coastcam/i.test(text) || (/\bbeach\b/i.test(name) && !/\b(creek|river|canal|ditch|road|C|R)\b/i.test(name)); // not every creek in Beach City
        const h = hints(coast ? text : text.replace(/\b(beach|ocean|surf|coastal)\b/gi, ''), [coast ? 'coast' : /\blake\b/i.test(text) ? 'lake' : 'river'], 170 + (c.stateAbrv === 'AK' ? 200 : c.stateAbrv === 'HI' ? 220 : 0) + (coast ? 120 : 0));
        const fresh = c.TL_enabled && now - Date.parse(c.TL_lastGeneratedDT) < 2 * 864e5;
        return [{ id: `usgs:${id}`, name: title(name), country: c.stateAbrv === 'PR' ? 'PR' : c.stateAbrv === 'VI' ? 'VI' : 'US', lat, lon, kind: 'still', media: `${base}/overlay/${id}/${id}_newest.jpg`, still: `${base}/720/${id}/${id}_newest.jpg`, replay: fresh ? `${base}/timelapse/${id}/${id}_720.mp4` : '', page: `https://apps.usgs.gov/hivis/camera/${id}`, refresh: Math.max(300, (c.ingest?.intr ?? 60) * 60), ...h }];
      });
    },
  },

  /** California: twelve districts, two thirds of them with live video. */
  cal: {
    feeds: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`cal${String(i + 1).padStart(2, '0')}.json`, `https://cwwp2.dot.ca.gov/data/d${i + 1}/cctv/cctvStatusD${String(i + 1).padStart(2, '0')}.json`])),
    read(f) {
      return Object.values(f).flatMap((t) => JSON.parse(t).data).flatMap(({ cctv: c }) => {
        const l = c.location, still = c.imageData.static?.currentImageURL ?? '', video = c.imageData.streamingVideoURL ?? '';
        const key = /\/image\/([^/]+)\//.exec(still)?.[1];
        if (c.inService !== 'true' || !key) return [];
        const live = /^https:\/\/\S+\.m3u8$/.test(video);
        const name = calName(l.locationName, l.route);
        const lat = num(l.latitude), lon = num(l.longitude), ft = num(l.elevation);
        const cats = ['road'];
        if (ft > 4000) cats.push('mountain', 'snow');
        const h = hints(`${name} ${l.nearbyPlace}`, cats, (live ? 190 : 110) + (ft > 4000 ? 200 : 0) + (/^SR-1$/.test(l.route) && lat < 41 ? 60 : 0));
        return [{ id: `cal:${l.district}:${key}`, name, place: l.nearbyPlace && l.nearbyPlace !== 'Not Reported' ? l.nearbyPlace : '', country: 'US', lat, lon, kind: live ? 'live' : 'still', media: live ? video : still, still, refresh: (num(c.imageData.static.currentImageUpdateFrequency) || 5) * 60, heading: heading(l.direction), ...h }];
      });
    },
  },

  /** Delaware: live video. */
  del: {
    feeds: { 'del.json': 'https://tmc.deldot.gov/json/videocamera.json' },
    read(f) {
      return JSON.parse(f['del.json']).videoCameras.flatMap((c) => {
        if (!c.enabled || c.status !== 'Active' || !/^https:/.test(c.urls?.m3u8s ?? '')) return [];
        const name = title(c.title.replace(/\s*\(([^)]*)\)\s*$/, '')).replace(/\s*@\s*/g, ' at ');
        return [{ id: `del:${c.id}`, name, country: 'US', lat: c.lat, lon: c.lon, kind: 'live', media: c.urls.m3u8s, ...hints(`${name}${/rehoboth|dewey|bethany|fenwick|coastal/i.test(name) ? ' beach' : ''}`, ['road'], 190) }];
      });
    },
  },

  /** British Columbia: mountain highways, passes and ferries. Pictures lent by partners are left out. */
  bcs: {
    feeds: { 'bcs.json': 'https://www.drivebc.ca/api/webcams/' },
    read(f) {
      const by = new Map();
      for (const c of JSON.parse(f['bcs.json'])) {
        if (!c.is_on || !c.should_appear || /provided by|courtesy|cooperation/i.test((c.credit ?? '').replace(/power provided by/i, ''))) continue;
        const k = by.get(c.group ?? c.id);
        if (k) k.views.push(c.id); else by.set(c.group ?? c.id, { ...c, views: [c.id] });
      }
      return [...by.values()].map((c) => {
        const [lon, lat] = c.location.coordinates, img = (i) => `https://www.drivebc.ca/images/${i}.jpg`;
        const cats = ['road', ...(c.elevation > 900 ? ['mountain', 'snow'] : [])];
        const h = hints(`${c.name} ${c.caption}`, cats, 200 + (c.elevation > 900 ? 160 : 0));
        return { id: `bcs:${c.id}`, name: c.name.replace(/\s+-\s+[NSEW]{1,2}$/, ''), country: 'CA', lat, lon, kind: 'still', media: c.views.slice(0, 6).map(img).join(' '), still: img(c.id), page: `https://www.drivebc.ca/?type=webcam&id=${c.id}`, refresh: Math.min(3600, Math.max(120, Math.round(c.update_period_mean || 900))), heading: c.views.length > 1 ? undefined : heading(c.orientation), ...h };
      });
    },
  },

  /** Ocean buoys: six cameras around the mast, joined into one very wide picture. */
  buo: {
    feeds: { 'buo.json': 'https://www.ndbc.noaa.gov/buoycams.php' },
    read(f) {
      return JSON.parse(f['buo.json']).filter((c) => c.img && c.width > c.height * 4).map((c) => {
        const at = /^([A-Z][A-Z .']+?)\s*(?:-|\d|,|$)/.exec(c.name)?.[1];
        const miles = /(\d+)\s*N\.?M\.?\s*([NSEW]+|North\w*|South\w*|East|West)?/i.exec(c.name);
        const name = /[a-z]{3}/.test(at ?? '') || !at ? c.name.replace(/\s+-\s+.*$/, '') : title(at);
        const place = miles ? `${miles[1]} nautical miles from land` : 'At sea';
        return { id: `buo:${c.id}`, name: `Ocean buoy ${c.id}, ${name}`, place, country: c.lat < 0 && c.lng < -60 && c.lng > -100 ? 'CL' : 'US', lat: c.lat, lon: c.lng, kind: 'still', media: `https://www.ndbc.noaa.gov/buoycam.php?station=${c.id}`, still: `https://www.ndbc.noaa.gov/buoycam.php?station=${c.id}`, page: `https://www.ndbc.noaa.gov/station_page.php?station=${c.id}`, refresh: 3600, cats: ['ocean', 'sky'], score: 560 };
      });
    },
  },

  /** Hawaiian volcanoes (USGS Hawaiian Volcano Observatory); the list is short enough to keep by hand. */
  hvo: {
    feeds: { 'volcanoes.json': 'content' },
    read(f) {
      return JSON.parse(f['volcanoes.json']).map((c) => ({ id: `hvo:${c.cam}`, name: c.name, place: c.place, country: 'US', lat: c.lat, lon: c.lon, kind: 'still', media: `https://volcanoes.usgs.gov/observatories/hvo/cams/${c.cam}/images/M.jpg`, still: `https://volcanoes.usgs.gov/observatories/hvo/cams/${c.cam}/images/M.jpg`, page: 'https://www.usgs.gov/volcanoes/kilauea/webcams', refresh: 600, cats: c.cats ?? ['volcano', 'mountain'], score: c.score ?? 850 }));
    },
  },

  /** Hand-picked live streams, shown in the platform's own player. */
  tube: {
    feeds: { 'youtube.json': 'content' },
    read(f) {
      return JSON.parse(f['youtube.json']).map((c) => ({ id: `tube:${c.id}`, name: c.name, place: c.place, country: c.country, lat: c.lat, lon: c.lon, kind: 'tube', media: c.id, still: `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg`, page: `https://www.youtube.com/watch?v=${c.id}`, cats: c.cats, score: c.score ?? 800, credit: c.channel }));
    },
  },
};

/** "TV102 -- I-580 : West of SR-24" -> "I-580 west of SR-24" */
export function calName(raw, route = '') {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:TV|C|CCTV|CAM|CMS|D\d+)?[-_ ]?\d*[A-Z]?\d*\s*(?:--|:)\s+/i, '').replace(/^\(\w+\)\s*/, '');
  s = s.replace(/\s+[:|]\s+/g, ' ').replace(/\s*--\s*/g, ' ').replace(/_/g, ' ').replace(/\bJCT\b/gi, 'junction').replace(/\bOC\b/g, 'overcrossing').replace(/\bUC\b/g, 'undercrossing').replace(/\s*@\s*/g, ' at ');
  s = title(s).replace(/ (West|East|North|South|At|Of|Near|Just) /g, (m) => m.toLowerCase()).replace(/\s+/g, ' ').trim();
  return s.length > 2 ? s : route || 'Highway camera';
}
