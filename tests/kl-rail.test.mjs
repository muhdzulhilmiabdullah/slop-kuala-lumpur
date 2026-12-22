import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { parseMrt, planTrip, trackPoint, MrtRide } from '../js/mrt.js';

// Kuala Lumpur's LRT, MRT & monorail (tiles/kualalumpur/mrt.json, built from OpenStreetMap by tools/city/mrt.mjs)
const net = parseMrt(JSON.parse(fs.readFileSync(new URL('../tiles/kualalumpur/mrt.json', import.meta.url), 'utf8')));
const st = (name) => {
  const s = net.stations.find((x) => x.name === name);
  assert.ok(s, `${name} is a station`);
  return s;
};
const heights = (name, line) => net.tracks.filter((t) => t.line.id === line).flatMap((t) => t.stops.filter((s) => s.station === st(name)).map((s) => trackPoint(t, s.s).y));

test('the six lines run both ways, their stops in order, under their Malay names', () => {
  assert.deepEqual(net.lines.map((l) => l.id), ['KJL', 'AGL', 'SPL', 'KGL', 'PYL', 'MRL']);
  for (const l of net.lines) {
    const tracks = net.tracks.filter((t) => t.line === l);
    assert.equal(tracks.length, 2, `${l.id}: both ways`);
    for (const t of tracks) for (let k = 1; k < t.stops.length; k++) assert.ok(t.stops[k].s > t.stops[k - 1].s, `${l.id} stops in order`);
  }
  for (const name of ['Bandaraya', 'Muzium Negara', 'Sentul Timur', 'Ampang']) st(name);
  assert.equal(net.tracks.find((t) => t.line.id === 'MRL').stops.length, 11, 'the whole monorail, both ends too');
  assert.deepEqual(net.linesAt(st('Titiwangsa')).map((l) => l.id).sort(), ['AGL', 'MRL', 'PYL', 'SPL']);
});

test('underground in the middle, up on viaducts outside it, the monorail never in a tunnel', () => {
  for (const y of [...heights('KLCC', 'KJL'), ...heights('Bukit Bintang', 'KGL')]) assert.ok(y < -8);
  for (const y of [...heights('Bangsar', 'KJL'), ...heights('Bukit Bintang', 'MRL'), ...heights('Masjid Jamek', 'AGL')]) assert.ok(y > 6);
  for (const t of net.tracks.filter((x) => x.line.id === 'MRL')) assert.ok(Math.min(...t.y) > 6);
});

test('trips change at interchanges, or across a walkway between two stations, and arrive', () => {
  const legs = planTrip(net, st('KLCC'), st('Bukit Bintang'));
  assert.deepEqual(legs.map((l) => `${l.track.line.id}:${l.track.stops[l.from].station.name}>${l.track.stops[l.to].station.name}`), ['KJL:KLCC>Dang Wangi', 'MRL:Bukit Nanas>Bukit Bintang']);
  const r = new MrtRide(net, legs, {});
  for (let i = 0; i < 20000 && !r.done; i++) r.update(0.5);
  assert.ok(r.done);
  assert.equal(r.station.name, 'Bukit Bintang');
});
