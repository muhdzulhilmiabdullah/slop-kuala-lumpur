import * as THREE from 'three/webgpu';
import { Fn, uv, float, vec2, vec3, mix, step, fract, floor, sin, abs, max, min, length, smoothstep, fwidth, attribute, positionWorld, texture } from 'three/tsl';
import { cityUniforms } from './tsl-materials.js';
import { nearestRoads } from './city-config.js';

// js/shophouses.js
// Malaysian shophouse rows on the mapped footprints of a city whose geodata asks for them (GEO.shophouseFronts), called
// by js/open-city-buildings.js building by building. A wall facing a street becomes a row of lots about 5.8 m wide, each
// in its own paint: a five-foot way (kaki lima: the ground floor set back behind columns, under the floor above), shops
// behind it, shuttered windows under fanlights (or a later strip of glass), a parapet, a signboard; the other walls are
// plain plaster and the roof is pitched in clay tiles. Everything is instanced: walls drawn by three shaders, columns,
// slabs & cornices as tinted boxes, signboards from one texture atlas.

const LOT = 5.8; // m, a lot's width
const WALK = 2.1; // m, the five-foot way's depth
const PARAPET = 0.95; // m above the roof's edge
const FRONT_RANGE = 24; // m from a street's centreline for a wall to front it

const PAINT = [0xd9b45c, 0x76ab98, 0xd08a66, 0x7fa6c4, 0xd9d2bf, 0xc47f35, 0x9fb56c, 0xc3838f, 0xdcc48e, 0x5f9599];
const SHUTTERS = [0x2f5d50, 0x6b4430, 0x3c5f7d, 0x86a08c, 0x7b2f2a, 0xe8e4d8];
const SIGNS = [
  ['KEDAI KOPI', '#8f1d1d', '#ffe9a8'], ['RESTORAN', '#12613a', '#ffffff'], ['KEDAI EMAS', '#a3171b', '#ffd34d'], ['FARMASI', '#1656a0', '#ffffff'],
  ['KLINIK', '#f3f3ee', '#b0191f'], ['KEDAI BUKU', '#20407a', '#ffe58a'], ['GUNTING RAMBUT', '#f2efe6', '#1d4e89'], ['NASI KANDAR', '#e0a100', '#5a1206'],
  ['KEDAI KAIN', '#6a1f57', '#ffe9c9'], ['PAJAK GADAI', '#b31b1b', '#ffffff'], ['ROTI CANAI', '#f5c518', '#7a1010'], ['KEDAI RUNCIT', '#0f6d58', '#fff3c4'],
  ['ELEKTRIK', '#1c1c1c', '#ffd400'], ['KEDAI JAM', '#3b2a1c', '#f1d9a6'], ['PERCETAKAN', '#ffffff', '#0a5c9e'], ['KEDAI BUNGA', '#f6e7ec', '#a5204f']
];

const nightNode = () => smoothstep(0.35, 1.3, cityUniforms.uInteriorGlow);
const rnd = Fn(([x]) => fract(sin(x.mul(12.9898).add(4.1)).mul(43758.5453)));
const rgb = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
// One of `list`'s colours by r in 0..1
const pick = (r, list) => list.slice(1).reduce((c, hex, i) => mix(c, rgb(hex), step((i + 1) / list.length, r)), rgb(list[0]));
// 1 inside (d < 0), 0 outside, blurred over a pixel
const fill = (d, aa) => float(1).sub(smoothstep(aa.negate(), aa, d));
const rect = (x, y, hw, y0, y1) => max(abs(x).sub(hw), max(float(y0).sub(y), y.sub(y1)));

// What the walls' shaders share: the point on the wall in metres, its lot and the lot's seed
function lotNodes() {
  const wall = attribute('wall', 'vec4'); // length, height, lots, seed
  const u = uv().x.mul(wall.x), v = uv().y.mul(wall.y);
  const seed = floor(wall.w.add(0.5));
  const lots = floor(wall.z.add(0.5));
  const at = uv().x.mul(lots);
  const lot = min(floor(at), lots.sub(1));
  const width = wall.x.div(lots);
  const x = at.sub(lot).sub(0.5).mul(width); // from the lot's middle
  const aa = max(length(fwidth(vec2(u, v))).mul(0.7), 0.004);
  const id = lot.mul(17.31).add(seed.mul(3.77));
  return { wall, u, v, seed, lot, width, x, aa, id };
}
// Rain streaks & damp down the plaster
const weathering = (u, v, seed) => {
  const streak = sin(u.mul(2.3).add(seed)).mul(sin(u.mul(5.9).add(seed.mul(1.7)))).mul(0.5).add(0.5);
  return float(1).sub(streak.mul(0.13)).sub(smoothstep(1.2, 0.0, positionWorld.y).mul(0.16)).add(v.mul(0.0));
};

// The floors above the five-foot way
function upperMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const { wall, u, v, seed, width, x, aa, id } = lotNodes();
  const floors = floor(attribute('floors', 'float').add(0.5));
  const bodyH = wall.y.sub(PARAPET);
  const fh = bodyH.div(floors);
  const fi = min(floor(v.div(fh)), floors.sub(1));
  const y = v.sub(fi.mul(fh));
  const paint = pick(rnd(mix(id, seed.mul(3.77), step(3.5, floors))), PAINT); // (a taller block is one building, one paint)
  const shutter = pick(rnd(id.add(9.0)), SHUTTERS);
  const trim = mix(vec3(0.72, 0.69, 0.61), paint, 0.14);
  // the older fronts: three tall shuttered windows a floor, each under a fanlight
  const cell = width.sub(0.9).div(3);
  const wx = x.add(width.sub(0.9).mul(0.5));
  const ci = floor(wx.div(cell));
  const cx = wx.sub(ci.add(0.5).mul(cell));
  const hw = cell.mul(0.34);
  const sill = fh.mul(0.2), head = fh.mul(0.66);
  const body = rect(cx, y, hw, sill, head);
  const fan = max(length(vec2(cx, y.sub(head))).sub(hw), head.sub(y));
  const opening = min(body, fan);
  const inRow = step(0, ci).mul(step(ci, 2));
  const frame = fill(opening.sub(0.11), aa).mul(inRow);
  const leaf = fill(body, aa).mul(inRow);
  const fanlight = fill(fan.add(0.03), aa).mul(inRow);
  const near = float(1).sub(smoothstep(0.02, 0.07, aa)); // slats only where they can be seen
  const slat = mix(float(0.82), step(0.35, fract(y.mul(8.5))).mul(0.45).add(0.58), near);
  const meeting = fill(abs(cx).sub(0.025), aa);
  const spokes = fill(abs(cx).sub(0.02), aa);
  const windowId = id.add(ci.mul(5.1)).add(fi.mul(11.7));
  const open = step(0.72, rnd(windowId)); // one leaf in four thrown open
  const dark = vec3(0.07, 0.08, 0.09);
  let old = mix(paint, trim, frame);
  old = mix(old, mix(shutter.mul(slat), dark, max(open.mul(0.85), meeting)), leaf);
  old = mix(old, mix(vec3(0.24, 0.34, 0.36), trim, spokes), fanlight);
  // the rebuilt ones: a strip of metal-framed glass, its sunshade over it
  const strip = fill(rect(x, y, width.mul(0.5).sub(0.55), fh.mul(0.3), fh.mul(0.78)), aa);
  const bars = fill(abs(fract(x.div(1.05)).sub(0.5)).sub(0.46).negate().mul(1.05), aa);
  const shade = fill(rect(x, y, width.mul(0.5).sub(0.4), fh.mul(0.79), fh.mul(0.86)), aa);
  const strips = mix(mix(paint, mix(vec3(0.14, 0.2, 0.23), vec3(0.7, 0.7, 0.68), bars), strip), trim.mul(0.9), shade);
  const rebuilt = max(step(0.68, rnd(id.add(21.0))), step(3.5, floors)); // (and all the taller ones)
  let c = mix(old, strips, rebuilt);
  // pilasters between lots, a string course at each floor
  c = mix(c, trim, fill(width.mul(0.5).sub(0.2).sub(abs(x)), aa));
  c = mix(c, trim, fill(y.sub(0.16), aa));
  // the parapet: a panel with a round vent or balusters, a moulding along its top
  const py = v.sub(bodyH);
  const inParapet = step(0, py);
  const vent = fill(abs(length(vec2(x, py.sub(0.46))).sub(0.22)).sub(0.05), aa);
  const balusters = fill(abs(fract(x.div(0.42)).sub(0.5)).mul(0.42).sub(0.07), aa).mul(step(0.16, py)).mul(step(py, 0.7));
  const panel = mix(mix(paint, trim, vent), mix(paint.mul(0.45), trim, balusters), step(0.5, rnd(id.add(33.0))));
  c = mix(c, mix(panel, trim, max(fill(float(0.76).sub(py), aa), fill(py.sub(0.12), aa))), inParapet);
  m.colorNode = c.mul(weathering(u, v, seed));
  const glass = strip.mul(rebuilt).mul(float(1).sub(bars)).mul(float(1).sub(inParapet));
  m.roughnessNode = mix(float(0.86), float(0.18), glass);
  const lit = step(0.5, rnd(windowId.add(2.0)));
  const glow = max(max(leaf.mul(open), fanlight.mul(0.8)).mul(float(1).sub(rebuilt)), glass.mul(0.8)).mul(float(1).sub(inParapet));
  m.emissiveNode = vec3(1.0, 0.72, 0.4).mul(glow).mul(lit).mul(nightNode()).mul(0.9);
  return m;
}

// The shops at the back of the five-foot way: open fronts with their goods, folding timber doors, roller shutters
function shopMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const { wall, u, v, width, x, aa, id } = lotNodes();
  const kind = rnd(id.add(51.0));
  const front = fill(rect(x, v, width.mul(0.5).sub(0.35), 0.0, wall.y.sub(0.45)), aa);
  const wallPaint = pick(rnd(id), PAINT).mul(0.92);
  const near = float(1).sub(smoothstep(0.02, 0.08, aa));
  // goods on shelves
  const shelf = floor(v.div(0.55));
  const item = floor(u.div(0.28));
  const goods = pick(rnd(item.mul(3.1).add(shelf.mul(7.7)).add(id)), [0xb8402e, 0xe0b040, 0x3d7a5a, 0xe9e2cf, 0x39618c, 0x8a5a33]);
  const board = step(fract(v.div(0.55)), 0.14);
  const wares = mix(vec3(0.36, 0.29, 0.21), mix(goods, vec3(0.3, 0.2, 0.12), board).mul(0.75), near);
  const doorway = fill(rect(x.sub(width.mul(0.16)), v, 0.6, 0.0, 2.3), aa);
  const shop = mix(wares, vec3(0.16, 0.12, 0.09), doorway);
  const rib = mix(float(0.85), step(0.3, fract(v.mul(7.0))).mul(0.3).add(0.68), near);
  const roller = pick(rnd(id.add(3.0)), [0x8d979b, 0x5f7f92, 0x9aa38f, 0xa7a29a]).mul(rib);
  const leafX = fract(x.div(0.62));
  const timber = pick(rnd(id.add(5.0)), [0x5b3a24, 0x2f5d50, 0x7b2f2a]).mul(float(0.7).add(step(0.08, leafX).mul(0.3))).mul(float(0.8).add(step(0.5, fract(v.div(1.1))).mul(0.2)));
  const isOpen = step(kind, 0.55);
  const isRoller = step(0.8, kind);
  const face = mix(mix(timber, roller, isRoller), shop, isOpen);
  m.colorNode = mix(wallPaint, face, front);
  m.roughnessNode = float(0.8);
  const lamp = isOpen.mul(front);
  m.emissiveNode = mix(wares, vec3(1.0, 0.82, 0.58), 0.35).mul(lamp).mul(nightNode().mul(1.1).add(0.22));
  return m;
}

// The sides and backs: painted plaster, damp-stained, with a few small windows
function plainMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.9 });
  const { wall, u, v, seed, aa } = lotNodes();
  const paint = mix(pick(rnd(seed.mul(3.77)), PAINT), vec3(0.72, 0.7, 0.65), 0.45);
  const fv = v.div(3.2), fy = fract(fv).mul(3.2);
  const cu = u.div(3.4), cx = fract(cu).sub(0.5).mul(3.4);
  const pane = rnd(floor(cu).mul(3.7).add(floor(fv).mul(9.1)).add(seed));
  const has = step(mix(float(0.55), float(0.12), step(12, wall.y)), pane).mul(step(2.6, wall.x));
  const w = fill(rect(cx, fy, 0.45, 1.2, 2.2), aa).mul(has);
  m.colorNode = mix(paint, vec3(0.13, 0.16, 0.18), w).mul(weathering(u, v, seed)).mul(0.96);
  m.emissiveNode = vec3(1.0, 0.75, 0.45).mul(w).mul(step(0.8, pane)).mul(nightNode()).mul(0.8);
  return m;
}

// The signboards, two columns of eight
function signMaterial() {
  const W = 1024, H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  SIGNS.forEach(([text, bg, ink], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
    g.fillStyle = bg;
    g.fillRect(x, y, 512, 128);
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.strokeRect(x + 9, y + 9, 494, 110);
    g.fillStyle = ink;
    g.font = '800 62px Overpass, Inter, Arial, sans-serif';
    g.fillText(text, x + 256, y + 68, 450);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.6 });
  const i = floor(attribute('sign', 'float').add(0.5));
  const col = i.mod(2), row = floor(i.div(2));
  const at = vec2(uv().x.add(col).div(2), float(1).sub(row.add(float(1).sub(uv().y)).div(8)));
  const face = texture(tex, at).rgb;
  m.colorNode = face;
  m.emissiveNode = face.mul(nightNode()).mul(0.55);
  return m;
}

const inRing = (x, z, pts) => {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    if ((pts[i + 1] > z) !== (pts[j + 1] > z) && x < pts[i] + ((z - pts[i + 1]) * (pts[j] - pts[i])) / (pts[j + 1] - pts[i + 1])) c = !c;
  }
  return c;
};

/** Collects the shophouses among `buildings` (js/open-city-buildings.js decode): add() each, then meshes() */
function createShophouseRows(buildings) {
  const CELL = 40;
  const cells = new Map();
  buildings.forEach((b, i) => {
    const p = b.rings[0];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const key = `${cx},${cz}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
  });
  // Another building stands at (x, z)
  const taken = (x, z, self) => (cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []).some((i) => i !== self && buildings[i].type !== 'roof' && inRing(x, z, buildings[i].rings[0]));

  const upper = { m: [], wall: [], extra: [] }, shops = { m: [], wall: [] }, plain = { m: [], wall: [] };
  const boxes = { m: [], c: [] };
  const signs = { m: [], id: [] };
  const mat = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let count = 0, fronts = 0;
  const seeded = (n) => { const s = Math.sin(n * 91.17 + 3.3) * 43758.5453; return s - Math.floor(s); };

  function add(b, bi, { box, boxy, roofPos, roofCol, colliders, obbCollider }) {
    count++;
    const pts = b.rings[0];
    const n = pts.length / 2;
    const top = Math.max(b.top, 6.2); // (a shophouse has a floor over its shop)
    const seed = bi % 1000;
    const depth = box ? 2 * Math.min(box.hx, box.hz) : 0;
    const ground = Math.min(3.7, Math.max(2.9, top * 0.42));
    const put = (list, x, y, z, angle, sx, sy, sz = 1) => {
      mat.compose(pos.set(x, y, z), quat.setFromAxisAngle(up, angle), scl.set(sx, sy, sz));
      list.push(...mat.elements);
    };
    const brick = (x, y, z, angle, sx, sy, sz, hex) => { put(boxes.m, x, y, z, angle, sx, sy, sz); tint.setHex(hex); boxes.c.push(tint.r, tint.g, tint.b); };
    let shrink = null;
    let mainFront = null;
    for (let k = 0; k < n; k++) {
      const ax = pts[k * 2], az = pts[k * 2 + 1], bx = pts[((k + 1) % n) * 2], bz = pts[((k + 1) % n) * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.4) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux; // n: outward
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, angle = Math.atan2(-uz, ux);
      let front = false;
      if (L >= 3.2 && !taken(mx + nx * 1.4, mz + nz * 1.4, bi)) {
        const here = nearestRoads(mx, mz, FRONT_RANGE)[0]?.dist ?? Infinity;
        const out = nearestRoads(mx + nx * 3, mz + nz * 3, FRONT_RANGE)[0]?.dist ?? Infinity;
        front = out < here - 1.5;
      }
      if (!front) {
        put(plain.m, mx, top / 2, mz, angle, L, top);
        plain.wall.push(L, top, 1, seed);
        continue;
      }
      fronts++;
      if (!mainFront || L > mainFront.L) mainFront = { L, ux, uz };
      const lots = Math.max(1, Math.round(L / LOT));
      const w = L / lots;
      const walk = depth > 7 ? WALK : 0.3;
      const floors = Math.max(1, Math.round((top - ground) / 3.3));
      const H = top - ground + PARAPET;
      const id = (seed + k * 37) % 1000;
      put(upper.m, mx, ground + H / 2, mz, angle, L, H);
      upper.wall.push(L, H, lots, id);
      upper.extra.push(floors);
      put(shops.m, mx - nx * walk, ground / 2, mz - nz * walk, angle, L, ground);
      shops.wall.push(L, ground, lots, id);
      // the way's floor (terracotta or grey tiles) and the slab over it; the ledge over the columns & the cornice
      const inX = mx - nx * walk * 0.5, inZ = mz - nz * walk * 0.5;
      brick(inX, 0.2, inZ, angle, L, 0.16, walk, seeded(id) < 0.5 ? 0x9a5b45 : 0x9d978c);
      brick(inX, ground + 0.06, inZ, angle, L, 0.14, walk, 0xc9c3b4);
      brick(mx + nx * 0.06, ground + 0.02, mz + nz * 0.06, angle, L, 0.24, 0.3, 0xcdc6b6);
      brick(mx + nx * 0.08, top - 0.02, mz + nz * 0.08, angle, L, 0.2, 0.34, 0xcdc6b6);
      for (let c = 0; c <= lots; c++) {
        const s = Math.min(L - 0.2, Math.max(0.2, c * w));
        const px = ax + ux * s - nx * 0.21, pz = az + uz * s - nz * 0.21;
        brick(px, ground / 2, pz, angle, 0.4, ground, 0.4, 0xcfc8b8);
        brick(px, ground - 0.28, pz, angle, 0.54, 0.16, 0.5, 0xc0b9a8);
      }
      for (let c = 0; c < lots; c++) {
        const r = seeded(id * 1.7 + c * 5.3);
        if (r > 0.82) continue; // (some lots have none)
        const s = (c + 0.5) * w, sw = Math.min(w - 0.7, 4.6);
        const px = ax + ux * s, pz = az + uz * s;
        brick(px + nx * 0.12, ground + 0.52, pz + nz * 0.12, angle, sw + 0.08, 0.74, 0.16, 0x3a3a38);
        put(signs.m, px + nx * 0.21, ground + 0.52, pz + nz * 0.21, angle, sw, 0.66);
        signs.id.push(Math.floor((r / 0.82) * SIGNS.length));
      }
      if (walk > 1) (shrink ||= []).push({ nx, nz, walk });
      if (!boxy) colliders.push(obbCollider(mx - nx * (walk + 0.4), mz - nz * (walk + 0.4), L / 2, 0.4, ux, uz, 0, top));
    }
    // What the player bumps into: the building less its five-foot ways, which can be walked
    if (boxy) {
      let { cx, cz, hx, hz } = box;
      for (const s of shrink || []) {
        const along = s.nx * box.ux + s.nz * box.uz, across = -s.nx * box.uz + s.nz * box.ux;
        if (Math.abs(along) > 0.96 && hx > s.walk) hx -= s.walk / 2; else if (Math.abs(across) > 0.96 && hz > s.walk) hz -= s.walk / 2; else continue;
        cx -= (s.nx * s.walk) / 2;
        cz -= (s.nz * s.walk) / 2;
      }
      colliders.push(obbCollider(cx, cz, hx, hz, box.ux, box.uz, 0, top));
    } else if (box) {
      colliders.push(obbCollider(box.cx, box.cz, box.hx * 0.55, box.hz * 0.55, box.ux, box.uz, 0, top));
    }
    // The roof: clay tiles, pitched back from the street over a box-shaped building, else flat behind its parapet
    const shade = 0.8 + seeded(seed) * 0.35;
    const face = (tris, r, g, bl) => { for (const p of tris) { roofPos.push(...p); roofCol.push(r * shade, g * shade, bl * shade); } };
    const tile = [0.62, 0.25, 0.155];
    if (boxy && depth > 4 && depth < 26 && top < 17) {
      // the ridge runs along the street (or the long side)
      let [ux, uz, hu, hv] = [box.ux, box.uz, box.hx, box.hz];
      const alongU = mainFront ? Math.abs(mainFront.ux * ux + mainFront.uz * uz) > 0.7 : hu >= hv;
      if (!alongU) [ux, uz, hu, hv] = [-uz, ux, hv, hu];
      const rise = Math.min(2.6, hv * 0.36);
      const P = (a, c, y) => [box.cx + a * ux - c * uz, y, box.cz + a * uz + c * ux];
      const y0 = top - 0.05, y1 = top + rise;
      const [A, B, C, D, E, F] = [P(-hu, -hv, y0), P(hu, -hv, y0), P(hu, hv, y0), P(-hu, hv, y0), P(-hu, 0, y1), P(hu, 0, y1)];
      face([A, E, F, A, F, B, D, C, F, D, F, E], ...tile);
      face([A, D, E, B, F, C], 0.85, 0.8, 0.7);
    } else {
      const contour = Array.from({ length: n }, (_, k) => new THREE.Vector2(pts[k * 2], pts[k * 2 + 1]));
      for (const t of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const [p, q, r] = t.map((i) => contour[i]);
        const cross = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        const [q1, q2] = cross < 0 ? [q, r] : [r, q];
        face([[p.x, top, p.y], [q1.x, top, q1.y], [q2.x, top, q2.y]], 0.72, 0.7, 0.66);
      }
    }
  }

  function instanced(geometry, material, list, name, shadow) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.m.length / 16);
    mesh.instanceMatrix.array.set(list.m);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = name;
    return mesh;
  }
  function meshes() {
    const out = [];
    const quad = () => new THREE.PlaneGeometry(1, 1);
    const give = (g, name, values, size) => { g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size)); return g; };
    if (upper.m.length) {
      out.push(instanced(give(give(quad(), 'wall', upper.wall, 4), 'floors', upper.extra, 1), upperMaterial(), upper, 'Shophouses_upper', true));
      out.push(instanced(give(quad(), 'wall', shops.wall, 4), shopMaterial(), shops, 'Shophouses_shops', false));
    }
    if (plain.m.length) out.push(instanced(give(quad(), 'wall', plain.wall, 4), plainMaterial(), plain, 'Shophouses_plain', true));
    if (boxes.m.length) {
      const g = give(new THREE.BoxGeometry(1, 1, 1), 'tint', boxes.c, 3);
      const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
      m.colorNode = attribute('tint', 'vec3');
      out.push(instanced(g, m, boxes, 'Shophouses_trim', true));
    }
    if (signs.m.length) out.push(instanced(give(quad(), 'sign', signs.id, 1), signMaterial(), signs, 'Shophouses_signs', false));
    console.info(`[shophouses] ${count} shophouses, ${fronts} street fronts, ${boxes.m.length / 16} columns, slabs & boards, ${signs.id.length} signs`);
    return out;
  }
  return { add, meshes };
}

export { createShophouseRows };
