import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, float, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { cityUniforms } from './tsl-materials.js';
import { nearestRoads } from './city-config.js';
import { trackPoint, indexAt, ACCEL, BRAKE } from './mrt.js';

// js/rail-life.js
// Kuala Lumpur's railways as the city sees them (js/mrt.js the network): the LRT & MRT viaducts on their piers, the
// monorail's two beams, the stations on them with their canopies & names, signs at the underground stations'
// entrances, and trains running on every line to a timetable of its own (a simple one: each line's headway, not the
// operator's hours), whether or not you ride one. js/mrt-system.js calls update() each frame.
// The trains, stations & viaducts are typical shapes, not surveys of each. A car's local frame: +z the way it runs, y
// up from the rail (the monorail's: from its beam's top).

const DWELL = 24; // s at a station
const NEAR = 6500; // m: trains further than this from the camera aren't placed
const LOOK = { // the trains seen from outside: cars, their length, half width, roof height, how far the skirt hangs down
  mrt: { cars: 4, length: 22.5, half: 1.55, roof: 3.75, skirt: 0.35 },
  lrt: { cars: 4, length: 17, half: 1.33, roof: 3.5, skirt: 0.35 },
  monorail: { cars: 4, length: 10.6, half: 1.45, roof: 3.1, skirt: -1.0 }
};

const night = () => smoothstep(0.35, 1.3, cityUniforms.uInteriorGlow);

// --- The timetable (no three.js) ---------------------------------------------------------------------------------------

/** When a train passes each point of `track`: { t, s, total } (s, m), stopping at its stops; from the map's edge where
 * the line carries on beyond it (its first or last stop well inside the track), else from the first stop to the last */
function timetable(track) {
  const stops = track.stops.map((k) => k.s);
  const from = stops[0] > 200 ? 0 : stops[0];
  const last = stops[stops.length - 1];
  const to = track.length - last > 200 ? track.length : last;
  const t = [0], s = [from];
  let k = 0;
  let clock = 0;
  const speed = (at) => {
    const i = indexAt(track, at);
    let v = track.limit[i];
    if (k > 0) v = Math.min(v, Math.sqrt(2 * ACCEL * Math.max(0, at - stops[k - 1])));
    if (k < stops.length) v = Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, stops[k] - at)));
    return Math.max(1.2, v);
  };
  let at = from;
  while (at < to - 1e-6 || (k < stops.length && at >= stops[k] - 1e-6)) {
    if (k < stops.length && at >= stops[k] - 1e-6) {
      clock += DWELL;
      t.push(clock);
      s.push(at);
      k++;
      continue;
    }
    const next = Math.min(to, k < stops.length ? stops[k] : Infinity, at + 8);
    clock += (next - at) / ((speed(at) + speed(next)) / 2);
    at = next;
    t.push(clock);
    s.push(at);
  }
  return { t: Float32Array.from(t), s: Float32Array.from(s), total: clock };
}

/** Where the train `time` s into `table` is along its track */
function placeAt(table, time) {
  let lo = 0, hi = table.t.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table.t[m] <= time) lo = m; else hi = m; }
  const d = table.t[hi] - table.t[lo] || 1;
  return table.s[lo] + (table.s[hi] - table.s[lo]) * Math.max(0, Math.min(1, (time - table.t[lo]) / d));
}

// --- Shapes ------------------------------------------------------------------------------------------------------------

// A car's body from cross-sections along it ([z, half width scale, roof drop, floor lift]), windows & stripe in its colours
function carGeometry(look, colour, nose) {
  const { length: L, half: W, roof: R, skirt: K } = look;
  const pos = [], col = [], glow = [];
  const c = (hex) => { const k = new THREE.Color(hex); return [k.r, k.g, k.b]; };
  const shell = c(0xdfe3e6), dark = c(0x14181c), stripe = c(colour), under = c(0x2b2e31), top = c(0xb9bfc4);
  // the profile up one side: [half width, height, colour of the band above it, lit]
  const F = 1.0;
  const band = [[W * 0.92, K, under, 0], [W, F - 0.15, shell, 0], [W, F + 0.42, stripe, 0], [W, F + 0.66, shell, 0], [W, F + 0.9, dark, 1], [W, F + 1.8, shell, 0], [W * 0.95, R - 0.35, top, 0], [W * 0.62, R, top, 0]];
  const back = -L / 2 + 0.25, front = L / 2 - 0.25;
  const sections = nose ? [[back, 1, 0], [front - 2.2, 1, 0], [front - 0.8, 0.94, 0.25], [front, 0.8, 0.9]] : [[back, 1, 0], [front, 1, 0]];
  const quad = (a, b, d, e, k, lit) => { for (const p of [a, b, d, a, d, e]) { pos.push(...p); col.push(...k); glow.push(lit); } };
  const at = ([z, w, drop], [x, y], side) => [side * x * w, y > F + 1.7 ? y - drop : y, z];
  for (let i = 0; i + 1 < sections.length; i++) {
    const A = sections[i], B = sections[i + 1];
    for (let j = 0; j + 1 < band.length; j++) {
      const [, , k, lit] = band[j];
      for (const side of [-1, 1]) {
        const p = [at(A, band[j], side), at(B, band[j], side), at(B, band[j + 1], side), at(A, band[j + 1], side)];
        if (side > 0) quad(p[1], p[0], p[3], p[2], k, lit); else quad(p[0], p[1], p[2], p[3], k, lit);
      }
    }
    const r = band[band.length - 1];
    quad(at(A, r, -1), at(B, r, -1), at(B, r, 1), at(A, r, 1), top, 0);
  }
  // its ends: a dark windscreen on the nose, the gangway between cars
  for (const [S, dir] of [[sections[0], -1], [sections[sections.length - 1], 1]]) {
    for (let j = 0; j + 1 < band.length; j++) {
      const isNose = nose && dir > 0;
      const k = isNose ? (j === 3 || j === 4 ? dark : band[j][2]) : under;
      const p = [at(S, band[j], -1), at(S, band[j], 1), at(S, band[j + 1], 1), at(S, band[j + 1], -1)];
      if (dir > 0) quad(p[0], p[1], p[2], p[3], k, 0); else quad(p[1], p[0], p[3], p[2], k, 0);
    }
  }
  // the doors' seams, two a side (one on the monorail's short cars), and headlamps
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const parts = [[g, col, glow]];
  const add = (w, h, d, x, y, z, hex, lit) => {
    const b = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    b.translate(x, y, z);
    b.deleteAttribute('uv');
    b.deleteAttribute('normal');
    const n = b.attributes.position.count;
    parts.push([b, Array.from({ length: n }, () => c(hex)).flat(), Array(n).fill(lit)]);
  };
  for (const side of [-1, 1]) {
    for (const z of L > 12 ? [-L * 0.32, 0, L * 0.32] : [0]) {
      for (const e of [-0.7, 0, 0.7]) add(0.03, 1.9, 0.05, side * W, F + 0.95, z + e, 0x4a5056, 0);
    }
    if (nose) add(0.3, 0.16, 0.06, side * W * 0.55, F + 0.3, front + 0.02, 0xfff4d6, 2.5);
  }
  for (const [b, k, l] of parts) {
    b.computeVertexNormals();
    b.setAttribute('tone', new THREE.Float32BufferAttribute(k, 3));
    b.setAttribute('lit', new THREE.Float32BufferAttribute(l, 1));
  }
  return mergeGeometries(parts.map(([b]) => b), false);
}

function trainMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.38, metalness: 0.2 });
  m.colorNode = attribute('tone', 'vec3');
  m.emissiveNode = vec3(1.0, 0.9, 0.72).mul(attribute('lit', 'float')).mul(night()).mul(0.9);
  return m;
}

// Tinted boxes, one draw for all of them
class Boxes {
  constructor() { this.m = []; this.c = []; this.g = []; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color(); }
  put(x, y, z, w, h, d, hex, yaw = 0, { pitch = 0, roll = 0, glow = 0 } = {}) {
    this._q.setFromEuler(this._e.set(pitch, yaw, roll));
    this.m.push(...this._m.compose(this._p.set(x, y, z), this._q, this._s.set(w, h, d)).elements);
    this._c.setHex(hex);
    this.c.push(this._c.r, this._c.g, this._c.b);
    this.g.push(glow);
  }
  mesh(name) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3));
    geo.setAttribute('glow', new THREE.InstancedBufferAttribute(new Float32Array(this.g), 1));
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
    mat.colorNode = attribute('tint', 'vec3');
    mat.emissiveNode = attribute('tint', 'vec3').mul(attribute('glow', 'float')).mul(night());
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, this.g.length));
    mesh.instanceMatrix.array.set(this.m);
    mesh.count = this.g.length;
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    if (mesh.count) mesh.computeBoundingSphere();
    return mesh;
  }
}

// The point of `other` nearest (x, z) on its own height, within `range` m: { d, x, z, y } or null
function across(points, x, z, y, range) {
  let best = null;
  const cx = Math.floor(x / 32), cz = Math.floor(z / 32);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const p of points.get(`${i},${j}`) || []) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= range && Math.abs(p.y - y) < 2.5 && (!best || d < best.d)) best = { d, ...p };
  }
  return best;
}
function gridOf(tracks) {
  const grid = new Map();
  const p = {};
  for (const t of tracks) for (let s = 0; s < t.length; s += 3) {
    trackPoint(t, s, p);
    const key = `${Math.floor(p.x / 32)},${Math.floor(p.z / 32)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push({ x: p.x, y: p.y, z: p.z });
  }
  return grid;
}

class RailLife {
  constructor(scene, net) {
    this.net = net;
    this.group = new THREE.Group();
    this.group.name = 'Railways';
    scene.add(this.group);
    // each track's other way
    this.pair = new Map(net.tracks.map((t) => [t, net.tracks.filter((o) => o !== t && o.line === t.line)]));
    this.grids = new Map(net.tracks.map((t) => [t, gridOf(this.pair.get(t))]));
    this.viaducts = this.buildWays();
    this.buildStations();
    this.buildTrains();
    this._a = {};
    this._b = {};
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._v = new THREE.Vector3();
    this._one = new THREE.Vector3(1, 1, 1);
  }

  // The viaducts' decks & parapets or the monorail's beams, the piers under them, the bed of a line at the ground
  buildWays() {
    const out = new Boxes();
    const laid = new Map(); // where a deck already lies (the Ampang & Sri Petaling lines share theirs)
    const key = (x, y, z) => `${Math.round(x / 3)},${Math.round(y / 3)},${Math.round(z / 3)}`;
    const has = (x, y, z) => {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of laid.get(key(x + i * 3, y, z + j * 3)) || []) if (Math.hypot(p[0] - x, p[1] - z) < 1.3) return true;
      return false;
    };
    let decks = 0, piers = 0;
    const p = {}, q = {};
    const pierAt = [];
    for (const t of this.net.tracks) {
      const mono = t.line.kind === 'monorail';
      const step = 8;
      const fresh = [];
      let since = 20;
      for (let s = 0; s + 1 < t.length; s += step) {
        const e = Math.min(t.length, s + step);
        trackPoint(t, s, p);
        trackPoint(t, e, q);
        const y = (p.y + q.y) / 2;
        const x = (p.x + q.x) / 2, z = (p.z + q.z) / 2;
        since += step;
        if (Math.min(p.y, q.y) < 0.35 || has(x, y, z)) continue;
        const yaw = Math.atan2(q.x - p.x, q.z - p.z), run = Math.hypot(q.x - p.x, q.z - p.z), pitch = -Math.atan2(q.y - p.y, run);
        const len = Math.hypot(run, q.y - p.y) + 0.12;
        const nx = Math.cos(yaw), nz = -Math.sin(yaw); // (to its left)
        for (let k = 0; k < step; k += 2.5) fresh.push([p.x + (q.x - p.x) * (k / step), y, p.z + (q.z - p.z) * (k / step)]);
        decks++;
        if (mono) out.put(x, y - 0.75, z, 0.8, 1.5, len, 0xb9b6ae, yaw, { pitch });
        else if (y < 2.6) {
          // on the ground, or a ramp up from it: a ballasted bank
          out.put(x, y / 2 - 0.15, z, 3.6, Math.max(0.3, y), len, 0x77716a, yaw, { pitch });
          for (const r of [-0.72, 0.72]) out.put(x + nx * r, y + 0.02, z + nz * r, 0.08, 0.14, len, 0x8b8f94, yaw, { pitch });
        } else {
          out.put(x, y - 0.75, z, 4.3, 0.5, len, 0xb7b4ad, yaw, { pitch });
          out.put(x, y - 1.35, z, 2.3, 0.8, len, 0xa9a69f, yaw, { pitch });
          for (const r of [-2.1, 2.1]) out.put(x + nx * r, y - 0.05, z + nz * r, 0.16, 1.0, len, 0xc3c0b8, yaw, { pitch });
        }
        if (y < 2.6 || since < 28) continue;
        // a pier: in the middle of the two ways where they run side by side, off the roadway if one within a few metres is
        const other = across(this.grids.get(t), x, z, y, mono ? 7 : 9);
        const mx = other ? (x + other.x) / 2 : x, mz = other ? (z + other.z) / 2 : z;
        if (pierAt.some((o) => Math.hypot(o[0] - mx, o[1] - mz) < 18 && Math.abs(o[2] - y) < 3)) continue;
        const road = nearestRoads(mx, mz, 16)[0];
        if (road && road.dist > 1.5 && road.dist < 5 && since < 44) continue; // (in a lane: try a little further on)
        since = 0;
        piers++;
        pierAt.push([mx, mz, y]);
        const under = y - (mono ? 1.5 : 1.75);
        const span = other ? other.d + (mono ? 1.0 : 2.4) : mono ? 1.2 : 2.6;
        out.put(mx, under - 0.45, mz, span, 0.9, 1.7, 0xb0ada6, yaw);
        out.put(mx, (under - 0.9) / 2 - 0.3, mz, mono ? 1.1 : 1.8, under - 0.9 + 0.6, mono ? 1.1 : 1.6, 0xaba8a1, yaw);
      }
      for (const [x, y, z] of fresh) { const k = key(x, y, z); if (!laid.has(k)) laid.set(k, []); laid.get(k).push([x, z]); }
    }
    this.group.add(out.mesh('Rail viaducts'));
    return { decks, piers };
  }

  // The stations above ground: platforms either side of the ways (or between them where they part), a pitched canopy,
  // the name along it; a sign at each entrance of the underground ones
  buildStations() {
    const out = new Boxes();
    const built = [], names = [];
    const posts = new Set();
    const p = {};
    for (const t of this.net.tracks) for (const st of t.stops) {
      trackPoint(t, st.s, p);
      const line = t.line;
      const look = LOOK[line.kind] || LOOK.lrt;
      const colour = new THREE.Color(line.colour).getHex();
      if (p.y < -3) {
        if (posts.has(st.station)) continue;
        posts.add(st.station);
        for (const [x, z] of st.station.exits) {
          out.put(x, 1.7, z, 0.22, 3.4, 0.22, 0x55595e);
          out.put(x, 3.3, z, 1.0, 1.0, 0.3, colour, 0, { glow: 0.9 });
          out.put(x, 3.3, z, 0.6, 0.16, 0.34, 0xffffff, 0, { glow: 0.9 });
        }
        continue;
      }
      const other = across(this.grids.get(t), p.x, p.z, p.y, 16);
      const x = other ? (p.x + other.x) / 2 : p.x, z = other ? (p.z + other.z) / 2 : p.z;
      if (built.some((b) => Math.hypot(b[0] - x, b[1] - z) < 40 && Math.abs(b[2] - p.y) < 3)) continue;
      built.push([x, z, p.y]);
      const yaw = Math.atan2(p.dx, p.dz);
      const nx = Math.cos(yaw), nz = -Math.sin(yaw);
      const gap = other ? other.d / 2 : 0; // each way's centre from the middle
      const cars = line.id === 'AGL' || line.id === 'SPL' ? 6 : look.cars;
      const H = cars * look.length + 8;
      const floor = p.y + 0.95;
      const put = (across_, y, along, w, h, d, hex, o) => out.put(x + nx * across_ + p.dx * along, y, z + nz * across_ + p.dz * along, w, h, d, hex, yaw, o);
      const edge = look.half + 0.12;
      const island = gap * 2 - edge * 2 > 3.4;
      const reach = island ? gap + 2.4 : gap + edge + 3.6;
      if (island) put(0, floor - 0.25, 0, gap * 2 - edge * 2, 0.5, H, 0xb9b6b0);
      else for (const s of [-1, 1]) {
        put(s * (gap + edge + 1.8), floor - 0.25, 0, 3.6, 0.5, H, 0xb9b6b0);
        put(s * (gap + edge + 0.35), floor + 0.01, 0, 0.3, 0.04, H, 0xe6b800);
      }
      if (p.y > 4) put(0, p.y - 2.0, 0, reach * 2, 0.9, H, 0xa6a39c);
      // walls along the outer sides, half height, then open under the canopy
      for (const s of [-1, 1]) put(s * reach, floor + 0.55, 0, 0.18, 1.3, H, 0xd9dcde);
      const eave = floor + 3.9, rise = reach * 0.24;
      for (const s of [-1, 1]) {
        const slope = Math.atan2(rise, reach + 0.8);
        put((s * (reach + 0.8)) / 2, eave + rise / 2 + 0.1, 0, Math.hypot(reach + 0.8, rise) + 0.1, 0.22, H + 3, 0xd3d8db, { roll: -s * slope });
        put(s * (reach + 0.8), eave - 0.1, 0, 0.25, 0.85, H + 3, colour, { glow: 0.12 });
        put(s * reach * 0.45, eave - 0.05, 0, 0.3, 0.08, H - 6, 0xfff2d8, { glow: 1.6 });
        for (let a = -H / 2 + 5; a <= H / 2 - 4; a += (H - 10) / Math.max(2, Math.round(H / 15))) {
          put(s * reach, (floor + eave) / 2, a, 0.35, eave - floor, 0.35, 0x9aa1a6);
          if (p.y > 4) put(s * (reach - 0.9), (p.y - 2.4) / 2, a, 0.9, p.y - 2.4, 0.9, 0xaba8a1);
        }
      }
      names.push({ name: st.station.name, colour: line.colour, sides: [1, -1].map((s) => [x + nx * s * (reach + 0.98), eave - 0.1, z + nz * s * (reach + 0.98), yaw + (s * Math.PI) / 2]) });
    }
    this.stationsMesh = new THREE.Group();
    this.stationsMesh.add(out.mesh('Rail stations'));
    if (names.length) this.stationsMesh.add(this.nameBoards(names));
    this.group.add(this.stationsMesh);
    this.stationCount = built.length;
  }

  // The names, one texture for them all
  nameBoards(names) {
    const COLS = 4, rows = Math.ceil(names.length / COLS), W = 512, H = 64;
    const canvas = document.createElement('canvas');
    canvas.width = COLS * W;
    canvas.height = rows * H;
    const g = canvas.getContext('2d');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const m = [], slot = [];
    const mat4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    names.forEach((n, i) => {
      const x = (i % COLS) * W, y = Math.floor(i / COLS) * H;
      g.fillStyle = '#ffffff';
      g.fillRect(x, y, W, H);
      g.fillStyle = n.colour;
      g.fillRect(x, y, 14, H);
      g.fillStyle = '#14202c';
      g.font = '700 42px Overpass, Inter, Arial, sans-serif';
      g.fillText(n.name, x + W / 2 + 6, y + H / 2 + 2, W - 50);
      for (const [px, py, pz, yaw] of n.sides) {
        mat4.compose(new THREE.Vector3(px, py, pz), quat.setFromAxisAngle(up, yaw), new THREE.Vector3(9.6, 1.2, 1));
        m.push(...mat4.elements);
        slot.push(i % COLS, Math.floor(i / COLS));
      }
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('slot', new THREE.InstancedBufferAttribute(new Float32Array(slot), 2));
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
    const at = attribute('slot', 'vec2');
    const face = texture(tex, vec2(at.x.add(uv().x).div(COLS), float(1).sub(at.y.add(float(1).sub(uv().y)).div(rows)))).rgb;
    mat.colorNode = face;
    mat.emissiveNode = face.mul(night()).mul(0.7);
    const mesh = new THREE.InstancedMesh(geo, mat, m.length / 16);
    mesh.instanceMatrix.array.set(m);
    mesh.name = 'Rail station names';
    mesh.computeBoundingSphere();
    return mesh;
  }

  buildTrains() {
    this.runs = [];
    const material = trainMaterial();
    this.fleets = this.net.lines.map((line) => {
      const look = { ...(LOOK[line.kind] || LOOK.lrt) };
      if (line.id === 'AGL' || line.id === 'SPL') look.cars = 6;
      let trains = 0;
      for (const track of this.net.tracks.filter((t) => t.line === line)) {
        const table = timetable(track);
        const headway = line.headway || 300;
        const n = Math.max(1, Math.ceil(table.total / headway));
        // (each way starts at its own moment)
        this.runs.push({ line, track, table, n, cycle: n * headway, headway, offset: track.index * 97 });
        trains += n;
      }
      const make = (nose, count) => {
        const mesh = new THREE.InstancedMesh(carGeometry(look, line.colour, nose), material, Math.max(1, count));
        mesh.name = `Trains ${line.id}`;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      };
      return { line, look, ends: make(true, trains * 2), mids: make(false, trains * (look.cars - 2)) };
    });
    this.fleetOf = new Map(this.fleets.map((f) => [f.line, f]));
  }

  /** The trains where they are at `elapsed` s; `ride` (js/mrt.js MrtRide), when you're on one, keeps its way clear */
  update(elapsed, camera, ride = null, rideStations = null) {
    // (the ride builds its own stations, with doors & signs, over these)
    this.stationsMesh.visible = !ride;
    for (const f of this.fleets) f.e = f.m = 0;
    const cam = camera.position;
    const below = cam.y < -1.5;
    const a = this._a, b = this._b;
    this.trains = 0;
    for (const r of this.runs) {
      const f = this.fleetOf.get(r.line);
      const L = f.look.length;
      for (let k = 0; k < r.n; k++) {
        const time = (elapsed + r.offset + k * r.headway) % r.cycle;
        if (time > r.table.total) continue;
        const mid = placeAt(r.table, time);
        trackPoint(r.track, mid, a);
        if ((a.y < -4 && !below) || Math.hypot(a.x - cam.x, a.z - cam.z) > NEAR) continue;
        if (ride) {
          if (ride.track === r.track && Math.abs(ride.front - ride.trainLength / 2 - mid) < 350) continue;
          let blocked = false;
          for (const st of rideStations?.values() || []) if (Math.hypot(st.group.position.x - a.x, st.group.position.z - a.z) < 130 && Math.abs(st.group.position.y - a.y) < 3) blocked = true;
          if (blocked) continue;
        }
        this.trains++;
        for (let c = 0; c < f.look.cars; c++) {
          const at = mid + ((f.look.cars - 1) / 2 - c) * L;
          if (at < L / 2 || at > r.track.length - L / 2) continue;
          trackPoint(r.track, at + L * 0.35, a);
          trackPoint(r.track, at - L * 0.35, b);
          if (a.y < -4 && !below) continue;
          const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
          const last = c === f.look.cars - 1;
          const slope = Math.atan2(dy, Math.hypot(dx, dz));
          this._q.setFromEuler(this._e.set(last ? slope : -slope, Math.atan2(dx, dz) + (last ? Math.PI : 0), 0));
          this._m.compose(this._v.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), this._q, this._one);
          if (c === 0 || last) f.ends.setMatrixAt(f.e++, this._m); else f.mids.setMatrixAt(f.m++, this._m);
        }
      }
    }
    for (const f of this.fleets) {
      f.ends.count = f.e;
      f.mids.count = f.m;
      f.ends.instanceMatrix.needsUpdate = f.mids.instanceMatrix.needsUpdate = true;
    }
  }
}

export { RailLife, timetable, placeAt };
