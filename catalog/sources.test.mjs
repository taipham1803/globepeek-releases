// node --test publish/catalog
import test from 'node:test';
import assert from 'node:assert/strict';
import { readers, title, calName, heading, clean } from './sources.mjs';
import { check } from './health.mjs';
const one = (k, f, ...a) => readers[k].read(f, ...a);

test('directions and names', () => {
  assert.deepEqual(['N-E', 'West', 'SOUTH', 'southbound', '', 'Not Reported'].map(heading), [45, 270, 180, 180, undefined, undefined]);
  assert.equal(title('DE 1 @ MILFORD NECK RD'), 'DE 1 @ Milford Neck Rd');
  assert.equal(calName('TV102 -- I-580 : West of SR-24'), 'I-580 west of SR-24');
  assert.equal(calName('', 'I-5'), 'I-5');
});
test('London keeps only cameras in service', () => {
  const cam = (av) => ({ id: 'JamCams_00002.00865', commonName: 'Tower Bridge Rd / Tooley St', lat: 51.5, lon: -0.08, additionalProperties: [['available', av], ['imageUrl', 'https://x/a.jpg'], ['videoUrl', 'https://x/a.mp4'], ['view', 'West']].map(([key, value]) => ({ key, value })) });
  const r = one('tfl', { 'tfl.json': JSON.stringify([cam('true'), cam('false')]) });
  assert.equal(r.length, 1);
  assert.equal(r[0].kind, 'clip'); assert.equal(r[0].heading, 270); assert.deepEqual(r[0].cats, ['city', 'road']);
});
test('Finland joins the views of one mast and drops the asphalt close-up', () => {
  const st = (o, pr) => ({ geometry: { coordinates: [23.99, 60.05, 0] }, properties: { id: 'C01503', name: 'kt51_Inkoo', collectionStatus: 'GATHERING', state: null, presets: pr.map(([id, inCollection]) => ({ id, inCollection })), ...o } });
  const r = one('fin', { 'fin.json': JSON.stringify({ features: [st({}, [['C0150301', true], ['C0150302', false], ['C0150309', true]]), st({ collectionStatus: 'REMOVED_TEMPORARILY' }, [['C1', true]]), st({}, [])] }) });
  assert.equal(r.length, 1); assert.equal(r[0].name, 'Inkoo, road 51'); assert.equal(r[0].media, 'https://weathercam.digitraffic.fi/C0150301.jpg');
});
test('Iceland joins views and spots passes', () => {
  const c = (n, u) => ({ Maelist_nr: n, Myndavel: 'Hellisheiði', Slod: u, Breidd: 64, Lengd: -21 });
  const r = one('isl', { 'isl.json': JSON.stringify([c(1, 'https://x/1.jpg'), c(1, 'https://x/2.jpg'), c(2, 'http://x/3.jpg')]) });
  assert.equal(r.length, 1); assert.equal(r[0].media, 'https://x/1.jpg https://x/2.jpg'); assert.ok(r[0].cats.includes('mountain'));
});
test('Hong Kong reads tabs, byte order marks and codes in names', () => {
  const r = one('hkg', { 'hkg.csv': '\uFEFF\uFEFFkey\tregion\tdistrict\tdescription\teasting\tnorthing\tlatitude\tlongitude\turl\r\nH429F\tHong Kong Island\tSouthern\tAberdeen Praya Road near Fish Market [H429F]\t1\t2\t22.24845\t114.1505\thttps://tdcctv.data.one.gov.hk/H429F.JPG\r\n' });
  assert.equal(r[0].name, 'Aberdeen Praya Road near Fish Market'); assert.equal(r[0].id, 'hkg:H429F'); assert.deepEqual(r[0].cats, ['city', 'road']); // a street name is not a view
});
test('USGS leaves out hidden and silent cameras', () => {
  const now = Date.parse('2026-12-24T15:00:00Z'), c = (o) => ({ camId: 'AK_River', camName: 'Kenai River at Soldotna', stateAbrv: 'AK', lat: '60.4', lng: '-151', hideCam: false, newestImageDT: '2026-12-24T14:45:01Z', TL_enabled: true, TL_lastGeneratedDT: '2026-12-24T14:40:00Z', ingest: { intr: 15 }, ...o });
  const r = one('usgs', { 'usgs.json': JSON.stringify([c({}), c({ hideCam: true }), c({ newestImageDT: '2026-12-20T00:00:00Z' }), c({ newestImageDT: null })]) }, now);
  assert.equal(r.length, 1); assert.equal(r[0].refresh, 900); assert.match(r[0].replay, /AK_River_720\.mp4$/);
});
test('California: video when there is some, photo otherwise', () => {
  const c = (o, u = '') => ({ cctv: { inService: 'true', location: { district: '3', locationName: 'I-80 : Donner Summit', nearbyPlace: 'Truckee', latitude: '39.3', longitude: '-120.3', elevation: '7200', direction: 'East', route: 'I-80' }, imageData: { streamingVideoURL: u, static: { currentImageURL: 'https://cwwp2.dot.ca.gov/data/d3/cctv/image/donner/donner.jpg', currentImageUpdateFrequency: 'Not Reported' } }, ...o } });
  const r = one('cal', { 'cal03.json': JSON.stringify({ data: [c({}, 'https://wzmedia.dot.ca.gov/D3/x.stream/playlist.m3u8'), c({}), c({ inService: 'false' })] }) });
  assert.deepEqual(r.map((x) => x.kind), ['live', 'still']); assert.equal(r[0].id, 'cal:3:donner'); assert.equal(r[1].refresh, 300); assert.ok(r[0].cats.includes('snow') && r[0].score > 500);
});
test('Delaware needs an encrypted stream', () => {
  const r = one('del', { 'del.json': JSON.stringify({ videoCameras: [{ id: 'K1', title: 'DE 1 @ DEWEY BEACH (NORTH OFF)', lat: 38, lon: -75, enabled: true, status: 'Active', urls: { m3u8s: 'https://video.deldot.gov:443/live/K1.stream/playlist.m3u8' } }, { id: 'K2', title: 'X', enabled: true, status: 'Unavailable', urls: {} }] }) });
  assert.equal(r.length, 1); assert.equal(r[0].name, 'DE 1 at Dewey Beach'); assert.deepEqual(r[0].cats, ['road']);
});
test('British Columbia leaves out partner pictures and joins one spot', () => {
  const c = (id, o) => ({ id, name: 'Kootenay Pass - N', caption: 'Highway 3 at Kootenay Pass summit, looking north.', credit: '', location: { coordinates: [-117, 49] }, elevation: 1775, orientation: 'N', is_on: true, should_appear: true, update_period_mean: 900, group: 1, ...o });
  const r = one('bcs', { 'bcs.json': JSON.stringify([c(1), c(2), c(3, { group: 3, credit: 'Images courtesy of <a href="x">TransLink</a>' }), c(4, { group: 4, is_on: false }), c(5, { group: 5, credit: 'Camera power provided by Brenda Mines.' })]) });
  assert.deepEqual(r.map((x) => x.id), ['bcs:1', 'bcs:5']); assert.equal(r[0].media.split(' ').length, 2); assert.equal(r[0].name, 'Kootenay Pass'); assert.ok(r[0].cats.includes('snow') && r[0].score > 500);
});
test('buoys need a picture', () => {
  const r = one('buo', { 'buo.json': JSON.stringify([{ id: '41004', name: 'EDISTO - 41 NM Southeast of Charleston, SC', lat: 32.5, lng: -79, img: 'a.jpg', width: 2880, height: 300 }, { id: '41013', name: 'X', img: null, width: null, height: null }]) });
  assert.equal(r.length, 1); assert.equal(r[0].name, 'Ocean buoy 41004, Edisto'); assert.equal(r[0].place, '41 nautical miles from land');
});
test('names lose the road-office shorthand', () => {
  for (const [a, b] of Object.entries({ 'I-5 (20) Daly St': 'I-5 Daly St', 'Pioneer Trail ED50 EB 1': 'Pioneer Trail', 'Sr-85 at Almaden Express Way': 'SR-85 at Almaden Expressway', 'Squirrel Creek at Squirrel Ck Road nr Beulah': 'Squirrel Creek at Squirrel Creek Road near Beulah', 'A406 WATERWORKS RDB': 'A406 Waterworks Roundabout', 'Teller C2': 'Teller, camera 2', 'A40 / Greenford Flyover': 'A40 / Greenford Flyover', 'I-80 just West of Cummings Skwy': 'I-80 just west of Cummings Skwy', 'Bonner Bridge North Of Pass': 'Bonner Bridge north of Pass', 'Hvolsvöllur': 'Hvolsvöllur', 'Lwr Mortlake Rd / Manor Circus': 'Lower Mortlake Rd / Manor Circus' })) assert.equal(clean(a), b);
});
test('a dead address gives a reason, never an exception', async () => {
  assert.match(await check({ kind: 'still', media: 'https://127.0.0.1:9/x.jpg' }), /error|timeout/);
  assert.match(await check({ kind: 'live', media: 'https://127.0.0.1:9/x.m3u8' }), /error|timeout/);
});
test('knows day from night', async () => {
  const { sunny } = await import('./health.mjs'), noon = Date.UTC(2026, 5, 21, 12), jan = Date.UTC(2026, 0, 1, 17);
  assert.equal(sunny(51.5, 0, noon), true); assert.equal(sunny(51.5, 0, noon + 432e5), false);
  assert.equal(sunny(37.8, -122.4, jan + 3 * 36e5), true); assert.equal(sunny(-33.9, 151.2, jan), false); assert.equal(sunny(70, 25, jan), false);
});
test('a card with a clock is recognized, a view is not', async () => {
  const { print, suspects } = await import('./health.mjs');
  const jpg = (body, end) => Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xda, 0, 4, 9, 9, ...body, ...end]), white = Array(200).fill(7);
  assert.equal(print(jpg(white, [1, 2, 3])), print(jpg(white, [8, 9]))); assert.notEqual(print(jpg(white, [])), print(jpg([1, ...white], [])));
  const l = Array.from({ length: 300 }, (_, i) => ({ id: `x:${i}`, source: 'x' })), sizes = new Map(l.map((c, i) => [c.id, i < 40 ? 13600 + i : 5000 + i * 173]));
  const s = suspects(l, sizes).map((c) => c.id); assert.ok(s.length >= 40 && s.length < 50 && s.includes('x:3'), `${s.length}`);
});
