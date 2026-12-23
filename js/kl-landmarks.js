import * as THREE from 'three/webgpu';
import { uv, float, vec2, vec3, mix, step, fract, floor, abs, max, min, length, smoothstep, fwidth, attribute } from 'three/tsl';
import { cityUniforms } from './tsl-materials.js';
import { GEO } from './geodata.js';
import { buildKLTowers } from './kl-towers.js';

// js/kl-landmarks.js
// Kuala Lumpur's mosques and Moorish buildings, modelled low-poly on the outlines OpenStreetMap maps
// (GEO.landmarkShapes: tools/city/build.mjs leaves them out of GEO.buildings, tools/city/cities/kualalumpur.mjs landmarks):
// - Masjid Jamek (1909): banded brick & plaster arcades, three domes over the prayer hall, two minarets
// - Bangunan Sultan Abdul Samad (1897): two storeys of arches in banded brick, the 41 m clock tower and the two round
//   stair towers under copper onion domes
// - Masjid Negara (1965): white colonnades, the folded umbrella roof in 18 points, the 73 m minaret like a closed one
// - the old railway station (1910) & KTM's headquarters (1917), Muzium Tekstil (1896), Muzium Negara (1963, its Malay
//   roof) and Thean Hou Temple (its tiers of upturned roofs)
// The towers are js/kl-towers.js's.
// - every other mapped mosque & surau (GEO.mosques): a dome where its outline has room, the larger ones a minaret; these
//   are a typical design, not each one's own
// Returns { group, colliders, footprints, update } as js/singapore-landmarks.js.

const nightNode = () => smoothstep(0.35, 1.3, cityUniforms.uInteriorGlow);
const fill = (d, aa) => float(1).sub(smoothstep(aa.negate(), aa, d));
const rgb = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

// Rows of pointed arches, `bay` m wide and `storey` m high, in a wall banded every metre (`band` null: plain)
function arcadeMaterial({ wall, trim, band, bay, storey }) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.85 });
  const u = uv().x, v = uv().y;
  const aa = max(length(fwidth(uv())).mul(0.7), 0.004);
  const x = fract(u.div(bay)).sub(0.5).mul(bay);
  const y = fract(v.div(storey)).mul(storey);
  const hw = bay * 0.31, spring = storey * 0.46;
  const arch = (grow) => {
    const legs = max(abs(x).sub(hw + grow), max(y.sub(spring), float(0.25 - grow).sub(y)));
    const head = max(length(vec2(abs(x).add(hw * 0.6), y.sub(spring))).sub(hw * 1.6 + grow), float(spring).sub(y));
    return min(legs, head);
  };
  const whole = step(v, floor(attribute('wallTop', 'float').div(storey).add(0.02)).mul(storey)); // no arch cut by the roofline
  const opening = fill(arch(0), aa).mul(whole);
  const surround = fill(arch(0.2), aa).mul(whole);
  let c = rgb(wall);
  if (band) c = mix(c, rgb(trim), mix(float(0.24), step(fract(v), 0.24), float(1).sub(smoothstep(0.1, 0.35, aa))));
  c = mix(c, rgb(trim), surround);
  c = mix(c, rgb(trim), fill(y.sub(0.2), aa));
  c = mix(c, rgb(trim), fill(attribute('wallTop', 'float').sub(0.5).sub(v), aa));
  m.colorNode = mix(c, vec3(0.1, 0.085, 0.075), opening);
  // floodlit at night, lamps in the arcades
  m.emissiveNode = mix(c.mul(vec3(1.0, 0.72, 0.42)).mul(0.3), vec3(1.0, 0.7, 0.36).mul(0.5), opening).mul(nightNode());
  return m;
}

// Plain painted solids and domes, by vertex colour
function solidMaterial(metal) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: metal ? 0.34 : 0.8, metalness: metal ? 0.55 : 0 });
  const c = attribute('color', 'vec3');
  m.colorNode = c;
  m.emissiveNode = c.mul(vec3(1.0, 0.8, 0.56)).mul(nightNode()).mul(0.28);
  return m;
}

class Builder {
  constructor() { this.pos = []; this.nrm = []; this.col = []; }
  // a three.js geometry moved to (x, y, z) & turned, in one colour
  put(geometry, hex, x = 0, y = 0, z = 0, turn = 0, flat = false) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat) g.computeVertexNormals();
    g = g.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const c = new THREE.Color(hex);
    for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nrm.push(n[i]); }
    for (let i = 0; i < p.length; i += 3) this.col.push(c.r, c.g, c.b);
  }
  mesh(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

// Dome profiles, [radius, height] over the base radius
const ONION = [[1, 0], [1.07, 0.16], [1.1, 0.34], [1.05, 0.55], [0.9, 0.78], [0.66, 0.99], [0.38, 1.17], [0.16, 1.32], [0.05, 1.46], [0, 1.52]];
const ROUND = [[1, 0], [1.0, 0.14], [0.96, 0.34], [0.86, 0.55], [0.7, 0.74], [0.5, 0.89], [0.27, 0.99], [0.08, 1.05], [0, 1.08]];

const centre = (ring) => {
  let a = 0, x = 0, z = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const k = ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
    a += k; x += (ring[j] + ring[i]) * k; z += (ring[j + 1] + ring[i + 1]) * k;
  }
  return { x: x / (3 * a), z: z / (3 * a), area: Math.abs(a / 2) };
};
// The turn (about y) that lines a box up with a ring's longest side
const turnOf = (ring) => {
  let best = 0, turn = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j], dz = ring[i + 1] - ring[j + 1], L = Math.hypot(dx, dz);
    if (L > best) { best = L; turn = Math.atan2(-dz, dx); }
  }
  return turn;
};

function buildKLLandmarks(scene) {
  const t0 = performance.now();
  const S = GEO.landmarkShapes || {};
  const group = new THREE.Group();
  group.name = 'KLLandmarks';
  const colliders = [], footprints = [];
  const solid = new Builder(), metal = new Builder();

  const post = (x, z, r, height) => colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: 0, maxY: height, obb: { cx: x, cz: z, hx: r, hz: r, cs: 1, sn: 0 } });
  const drum = (x, z, r0, r1, y0, y1, hex, sides = 8, turn = 0) => solid.put(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides), hex, x, (y0 + y1) / 2, z, turn, sides <= 12);
  const box = (x, z, w, d, y0, y1, hex, turn = 0) => solid.put(new THREE.BoxGeometry(w, y1 - y0, d), hex, x, (y0 + y1) / 2, z, turn);
  // a finial with its crescent
  const finial = (x, y, z, size) => {
    metal.put(new THREE.CylinderGeometry(size * 0.05, size * 0.08, size, 6), 0xd8b24a, x, y + size / 2, z);
    metal.put(new THREE.SphereGeometry(size * 0.13, 8, 6), 0xd8b24a, x, y + size * 0.35, z);
    metal.put(new THREE.TorusGeometry(size * 0.24, size * 0.055, 5, 14, Math.PI * 1.45).rotateZ(Math.PI * 0.775), 0xd8b24a, x, y + size * 1.2, z);
  };
  // raised ribs up an onion dome, and a tapering spire of rings to top it
  const ribs = (x, y, z, r, n, hex) => {
    for (let i = 0; i < n; i++) {
      const pts = ONION.slice(0, 9).map(([a, b]) => new THREE.Vector3(a * r * 1.004, b * r, 0));
      solid.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, r * 0.022, 4), hex, x, y, z, (i / n) * Math.PI * 2);
    }
  };
  const spire = (x, y, z, h, hex) => {
    for (let k = 0; k < 5; k++) drum(x, z, h * (0.17 - k * 0.028), h * (0.1 - k * 0.018), y + (h * k) / 6, y + (h * (k + 1)) / 6, hex, 12);
    metal.put(new THREE.CylinderGeometry(0.02, 0.07, h * 0.4, 6), 0xd8b24a, x, y + h * 1.0, z);
  };
  const dome = (x, y, z, r, hex, { profile = ONION, shiny = true, tip = true } = {}) => {
    const pts = profile.map(([a, b]) => new THREE.Vector2(Math.max(0, a * r), b * r));
    (shiny ? metal : solid).put(new THREE.LatheGeometry(pts, r > 3 ? 32 : 16), hex, x, y, z);
    if (tip) finial(x, y + profile[profile.length - 1][1] * r - 0.1, z, tip === true ? Math.max(0.6, r * 0.32) : tip);
  };
  // an open pavilion of columns under a dome (chhatri)
  const chhatri = (x, y, z, r, h, wall, cap, columns = 8) => {
    for (let i = 0; i < columns; i++) {
      const a = (i / columns) * Math.PI * 2;
      solid.put(new THREE.CylinderGeometry(r * 0.09, r * 0.1, h, 6), wall, x + Math.cos(a) * r * 0.82, y + h / 2, z + Math.sin(a) * r * 0.82);
    }
    drum(x, z, r * 1.08, r * 1.08, y + h, y + h + 0.3, wall, 16);
    dome(x, y + h + 0.3, z, r * 0.86, cap);
  };

  // Walls up an outline in arches, with a flat roof (`roof` a colour) and colliders
  const arcades = new Map();
  const walls = (ring, y0, y1, material, roof) => {
    if (!ring) return;
    if (!arcades.has(material)) arcades.set(material, { pos: [], nrm: [], uvs: [], tops: [] });
    const A = arcades.get(material);
    for (let i = 0; i < ring.length; i += 2) {
      const ax = ring[i], az = ring[i + 1], bx = ring[(i + 2) % ring.length], bz = ring[(i + 3) % ring.length];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L;
      // whole bays along each wall
      const bays = Math.max(1, Math.round(L / material.userData.bay)) * material.userData.bay;
      const h = y1 - y0;
      A.pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
      for (let k = 0; k < 6; k++) { A.nrm.push(-uz, 0, ux); A.tops.push(h); }
      A.uvs.push(0, 0, bays, 0, bays, h, 0, 0, bays, h, 0, h);
      const cx = (ax + bx) / 2 + uz * 0.4, cz = (az + bz) / 2 - ux * 0.4;
      const ex = Math.abs(ux) * L / 2 + Math.abs(uz) * 0.4, ez = Math.abs(uz) * L / 2 + Math.abs(ux) * 0.4;
      colliders.push({ minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, minY: y0, maxY: y1, obb: { cx, cz, hx: L / 2, hz: 0.4, cs: ux, sn: -uz } });
    }
    const contour = Array.from({ length: ring.length / 2 }, (_, k) => new THREE.Vector2(ring[k * 2], -ring[k * 2 + 1]));
    solid.put(new THREE.ShapeGeometry(new THREE.Shape(contour)).rotateX(-Math.PI / 2), roof, 0, y1 - 0.02, 0);
    if (y0 < 1) footprints.push({ pts: new Float32Array(ring), h: y1 });
  };
  const arcade = (o) => { const m = arcadeMaterial(o); m.userData.bay = o.bay; return m; };

  // --- Masjid Jamek ------------------------------------------------------------------------------------------------------
  if (S[581467267]) {
    const BRICK = 0xa8604a, CREAM = 0xe4d9c8, DOME = 0xdcd7cc;
    const jamek = arcade({ wall: BRICK, trim: CREAM, band: true, bay: 2.9, storey: 5.6 });
    walls(S[581467268], 0, 6.6, jamek, 0xcfc6b6);
    walls(S[581467269], 0, 6.6, jamek, 0xcfc6b6);
    walls(S[581467267], 0, 7.6, jamek, 0xd8d0c0);
    for (const [id, r, y] of [[581467270, 4.9, 10.4], [581467271, 3.1, 9.4], [581467272, 3.1, 9.4]]) {
      const c = S[id] && centre(S[id]);
      if (!c) continue;
      drum(c.x, c.z, r * 1.12, r * 1.08, 7.5, y - 0.5, BRICK, 8, Math.PI / 8);
      drum(c.x, c.z, r * 1.2, r * 1.2, y - 0.5, y, CREAM, 8, Math.PI / 8);
      dome(c.x, y, c.z, r, DOME, { shiny: false, tip: false });
      ribs(c.x, y, c.z, r, 24, 0xeeeae0);
      spire(c.x, y + r * 1.42, c.z, r * 0.95, DOME);
      for (let i = 0; i < 8; i++) { // merlons round the drum
        const a = (i / 8) * Math.PI * 2;
        drum(c.x + Math.cos(a) * r * 1.16, c.z + Math.sin(a) * r * 1.16, 0.22, 0.05, y, y + 1.1, CREAM, 6);
      }
    }
    // pinnacles along the wings' corners
    for (const id of [581467268, 581467269]) {
      const ring = S[id] || [];
      for (let i = 0; i < ring.length; i += 2) {
        drum(ring[i], ring[i + 1], 0.42, 0.36, 6.4, 8.2, CREAM, 8);
        dome(ring[i], 8.2, ring[i + 1], 0.55, DOME, { shiny: false });
      }
    }
    for (const id of [581467273, 581467274]) {
      const c = S[id] && centre(S[id]);
      if (!c) continue;
      box(c.x, c.z, 5.0, 5.0, 0, 7.8, BRICK, turnOf(S[id]));
      box(c.x, c.z, 5.4, 5.4, 7.8, 8.2, CREAM, turnOf(S[id]));
      // the shaft: courses of brick and plaster
      for (let k = 0; k < 11; k++) drum(c.x, c.z, 1.95 - k * 0.03, 1.92 - k * 0.03, 8.2 + k, 9.2 + k, k % 2 ? CREAM : 0xb98a72, 8);
      drum(c.x, c.z, 2.5, 2.7, 13.6, 14.0, CREAM, 16);
      drum(c.x, c.z, 2.4, 2.7, 19.2, 19.7, CREAM, 16);
      chhatri(c.x, 19.7, c.z, 1.9, 2.7, CREAM, 0xf3ede2);
      post(c.x, c.z, 2.6, 26);
    }
  }

  // --- Bangunan Sultan Abdul Samad ---------------------------------------------------------------------------------------
  if (S[801337963]) {
    const BRICK = 0xc4977a, PLASTER = 0xe9dcc0, COPPER = 0xa84a2c, ROOF = 0x9a5a44;
    const samad = arcade({ wall: BRICK, trim: PLASTER, band: true, bay: 3.3, storey: 5.9 });
    walls(S[801337963], 0, 12.6, samad, ROOF);
    walls(S[23768010], 0, 12.6, samad, ROOF);
    for (const id of [629004713, 629006669]) walls(S[id], 12.5, 14.4, samad, 0x8c5a45);
    walls(S[629006261], 12.5, 17.5, samad, ROOF);
    // the clock tower
    const ring = S.r8751727 || S[628749436];
    if (ring) {
      const c = centre(ring), turn = turnOf(ring);
      const W = 6.6;
      for (let k = 0; k < 13; k++) box(c.x, c.z, W - (k > 9 ? 0.5 : 0), W - (k > 9 ? 0.5 : 0), k * 2, k * 2 + 2, k % 2 ? 0xdcc3a2 : BRICK, turn);
      for (const y of [6.1, 12.6, 19.2, 25.9]) box(c.x, c.z, W + 0.7, W + 0.7, y, y + 0.5, PLASTER, turn);
      const cs = Math.cos(turn), sn = Math.sin(turn);
      const at = (a, b) => [c.x + a * cs + b * sn, c.z - a * sn + b * cs];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const [x, z] = at(sx * W * 0.5, sz * W * 0.5);
        drum(x, z, 0.55, 0.5, 0, 27.4, PLASTER, 8);
        dome(x, 27.4, z, 0.75, COPPER);
      }
      // its faces: a dial with hands at ten past ten on each side
      for (let k = 0; k < 4; k++) {
        const a = turn + (k * Math.PI) / 2, nx = Math.sin(a), nz = Math.cos(a);
        const off = W / 2 + 0.12;
        const dial = (g, hex, d) => solid.put(g, hex, c.x + nx * (off + d), 22.8, c.z + nz * (off + d), a);
        dial(new THREE.CylinderGeometry(1.75, 1.75, 0.2, 32).rotateX(Math.PI / 2), 0x3a2a20, 0);
        dial(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 32).rotateX(Math.PI / 2), 0xfbf7ea, 0.06);
        dial(new THREE.BoxGeometry(0.13, 1.15, 0.05).translate(0, 0.5, 0).rotateZ(-1.05), 0x15110d, 0.2);
        dial(new THREE.BoxGeometry(0.17, 0.8, 0.05).translate(0, 0.35, 0).rotateZ(1.0), 0x15110d, 0.2);
      }
      drum(c.x, c.z, 3.3, 3.1, 26.4, 30.2, BRICK, 8, Math.PI / 8);
      drum(c.x, c.z, 3.6, 3.6, 30.2, 30.8, PLASTER, 16);
      dome(c.x, 30.8, c.z, 3.2, COPPER, { tip: 3.6 });
      post(c.x, c.z, 3.4, 41);
    }
    // the stair towers either side of it
    for (const id of ['r8752587', 628733684]) {
      if (!S[id]) continue;
      const c = centre(S[id]);
      for (let k = 0; k < 10; k++) drum(c.x, c.z, 3.3, 3.3, k * 1.9, k * 1.9 + 1.9, k % 2 ? 0xdcc3a2 : BRICK, 24);
      for (const y of [5.8, 12.4, 18.8]) drum(c.x, c.z, 3.65, 3.65, y, y + 0.45, PLASTER, 24);
      chhatri(c.x, 19.2, c.z, 3.3, 3.0, PLASTER, COPPER, 12);
      post(c.x, c.z, 3.3, 28);
    }
  }

  // --- Masjid Negara -----------------------------------------------------------------------------------------------------
  if (S[585264338]) {
    const WHITE = 0xdcdbd4, TEAL = 0x3d98a4;
    const negara = arcade({ wall: WHITE, trim: 0xffffff, band: false, bay: 3.6, storey: 8.2 });
    walls(S[585264338], 0, 8.8, negara, 0xe4e2da);
    // a folded cone of `points` ridges, `r` across the eaves: ridges and valleys closing on the peak
    const umbrella = (x, y, z, r, h, points, fold, hex) => {
      const N = points * 2, rows = 10, pos = [];
      const P = (i, j) => {
        const t = 1 - j / rows, ridge = i % 2 ? 1 : -1;
        const a = (i / N) * Math.PI * 2, rr = r * t * (1 + (ridge > 0 ? 0.05 : -0.05) * t);
        return [Math.cos(a) * rr, h * Math.pow(1 - t, 1.35) + ridge * fold * t, Math.sin(a) * rr];
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) {
        const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
        pos.push(...a, ...c, ...b, ...a, ...d, ...c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      solid.put(g, hex, x, y, z);
    };
    const hall = S.r16545812;
    if (hall) {
      const c = centre(hall), r = Math.sqrt(c.area / Math.PI);
      walls(hall, 0, 8.8, negara, 0xe4e2da); // (it stands in the terrace's open corner)
      drum(c.x, c.z, r * 0.98, r * 0.98, 8.6, 13.2, 0xcfd9d8, 36);
      for (let i = 0; i < 36; i++) { // the screen's piers
        const a = (i / 36) * Math.PI * 2;
        box(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 0.5, 0.5, 8.6, 13.4, WHITE, -a);
      }
      umbrella(c.x, 14.4, c.z, r * 1.24, 13.5, 18, 1.25, TEAL);
      finial(c.x, 27.6, c.z, 3.2);
      post(c.x, c.z, r * 0.7, 26);
    }
    // the 48 small domes over the galleries
    {
      const ring = S[585264338], spots = [];
      const within = (x, z) => {
        let c = false, near = Infinity;
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const ax = ring[i], az = ring[i + 1], bx = ring[j], bz = ring[j + 1];
          if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
          const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          near = Math.min(near, Math.hypot(ax + dx * t - x, az + dz * t - z));
        }
        return c && near > 4;
      };
      const turn = turnOf(ring), m = centre(ring), cs = Math.cos(turn), sn = Math.sin(turn);
      for (let a = -90; a <= 90; a += 10) for (let b = -90; b <= 90; b += 10) {
        const x = m.x + a * cs + b * sn, z = m.z - a * sn + b * cs;
        if (within(x, z)) spots.push([x, z, Math.hypot(a, b)]);
      }
      spots.sort((p, q) => p[2] - q[2]);
      for (const [x, z] of spots.slice(0, 48)) { drum(x, z, 3.1, 3.1, 8.7, 9.3, 0xcfd9d8, 12); umbrella(x, 9.3, z, 3.2, 2.3, 9, 0.16, TEAL); }
    }
    if (S[122007489]) {
      const c = centre(S[122007489]);
      drum(c.x, c.z, 5.2, 5.2, 0.2, 0.9, 0xd9d7cf, 24); // its pool
      drum(c.x, c.z, 2.3, 1.75, 0.9, 54, WHITE, 18);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; solid.put(new THREE.BoxGeometry(0.3, 53, 0.55), 0xffffff, c.x + Math.cos(a) * 2.15, 27.3, c.z + Math.sin(a) * 2.15, -a); }
      drum(c.x, c.z, 2.0, 3.4, 52.6, 54.4, WHITE, 18);
      drum(c.x, c.z, 3.4, 3.4, 54.4, 55.3, WHITE, 18);
      drum(c.x, c.z, 1.6, 1.6, 55.3, 58, 0xcfd9d8, 12);
      umbrella(c.x, 58, c.z, 2.5, 12.5, 9, 0.35, TEAL);
      finial(c.x, 70.3, c.z, 2.2);
      post(c.x, c.z, 2.4, 73);
    }
  }

  // --- The old railway station -------------------------------------------------------------------------------------------
  // a round stair tower opening into a wide-eaved pavilion under a dome
  const kiosk = (x, z, r, h, wall, cap) => {
    drum(x, z, r, r, 0, h, wall, 16);
    for (const t of [0.34, 0.67, 1]) drum(x, z, r * 1.1, r * 1.1, h * t - 0.35, h * t, 0xf4f2ec, 16);
    for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) { // its slender arched lights
      const a = (i / 8) * Math.PI * 2 + 0.2;
      box(x + Math.cos(a) * r * 0.97, z + Math.sin(a) * r * 0.97, 0.2, r * 0.3, h * (0.42 + k * 0.33), h * (0.6 + k * 0.33), 0x3a3631, -a);
    }
    drum(x, z, r * 1.05, r * 1.7, h, h + r * 0.35, wall, 8);
    drum(x, z, r * 1.7, r * 1.7, h + r * 0.35, h + r * 0.45, 0xf4f2ec, 8);
    chhatri(x, h + r * 0.45, z, r * 1.25, r * 1.1, wall, cap, 8);
    drum(x, z, r * 1.75, r * 1.05, h + r * 1.5, h + r * 1.7, 0xf4f2ec, 8);
    post(x, z, r, h + r * 3);
  };
  // small turrets on an outline's corners, no closer than `gap`
  const turrets = (ring, y, gap, size, wall, cap) => {
    const done = [];
    for (let i = 0, n = ring.length; i < n; i += 2) {
      const x = ring[i], z = ring[i + 1], ax = x - ring[(i + n - 2) % n], az = z - ring[(i + n - 1) % n], bx = ring[(i + 2) % n] - x, bz = ring[(i + 3) % n] - z;
      if (Math.abs(ax * bz - az * bx) < 0.5 * Math.hypot(ax, az) * Math.hypot(bx, bz)) continue;
      if (done.some(([p, q]) => Math.hypot(p - x, q - z) < gap)) continue;
      done.push([x, z]);
      drum(x, z, size, size * 0.9, y - 5, y + 1.6, wall, 8);
      chhatri(x, y + 1.6, z, size * 1.1, size * 1.8, wall, cap, 6);
    }
  };
  if (S[624207709]) {
    const IVORY = 0xd9d5c9, CAP = 0xcfcac0;
    const moorish = arcade({ wall: IVORY, trim: 0xf0ede4, band: false, bay: 3.8, storey: 6.4 });
    walls(S[624207709], 0, 13.4, moorish, 0xa9836c);
    walls(S[624207710], 0, 9.6, moorish, 0xb9b4a8);
    turrets(S[624207709], 13.4, 9, 0.95, IVORY, CAP);
    for (const [x, z, r, h] of [[-2020.6, 1898.9, 3.4, 20], [-2052.3, 1936.9, 3.2, 18], [-2085.9, 2048.6, 3.2, 18], [-2081.4, 2093.1, 3.4, 20], [-2063.2, 2099.4, 3.0, 17]]) kiosk(x, z, r, h, IVORY, CAP);
    if (S[624207708]) { // the iron train shed
      const ring = S[624207708];
      const contour = Array.from({ length: ring.length / 2 }, (_, k) => new THREE.Vector2(ring[k * 2], -ring[k * 2 + 1]));
      solid.put(new THREE.ExtrudeGeometry(new THREE.Shape(contour), { depth: 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2), 0x8f8a80, 0, 9.7, 0);
    }
  }
  // KTM's headquarters across the road: grey stone bands, a dome at each corner block
  if (S[899613220]) {
    const STONE = 0x9b8b76, CAP = 0xb9b2a4;
    const ring = S[899613220];
    walls(ring, 0, 16.5, arcade({ wall: STONE, trim: 0xcdbfa6, band: true, bay: 3.6, storey: 5.5 }), 0x7a5a48);
    turrets(ring, 16.5, 14, 1.3, 0xb7a78f, CAP);
    // its domes stand where they are mapped: the great one over the middle, a smaller one on each corner tower
    for (const [id, big] of [[588258670, true], [624030132], [624032615], [624032619], [624034535]]) {
      if (!S[id]) continue;
      const c = centre(S[id]), r = Math.min(big ? 7 : 3.4, Math.max(2.2, Math.sqrt(c.area / Math.PI))), y = big ? 23 : 20;
      drum(c.x, c.z, r * 1.08, r * 1.04, 0, y, STONE, 8, Math.PI / 8);
      for (const t of [0.72, 0.86, 1]) drum(c.x, c.z, r * 1.18, r * 1.18, y * t - 0.4, y * t, 0xcdbfa6, 16);
      if (big) dome(c.x, y, c.z, r, CAP, { shiny: false }); else chhatri(c.x, y, c.z, r * 1.05, r * 0.9, 0xb7a78f, CAP, 8);
    }
  }
  // --- Muzium Tekstil ----------------------------------------------------------------------------------------------------
  if (S[24577143]) {
    const ring = S[24577143];
    walls(ring, 0, 13, arcade({ wall: 0x8a5a49, trim: 0xe6ddcb, band: true, bay: 3.4, storey: 6.2 }), 0x8a5342);
    // the domed tower on its rounded corner
    const c = centre(S[628470530] || S[585291300] || ring);
    for (let k = 0; k < 9; k++) drum(c.x, c.z, 4.4, 4.4, k * 2, k * 2 + 2, k % 2 ? 0xe6ddcb : 0x8a5a49, 16);
    drum(c.x, c.z, 4.9, 4.9, 18, 18.6, 0xe6ddcb, 16);
    chhatri(c.x, 18.6, c.z, 4.3, 3, 0xe6ddcb, 0xc4c0b4, 10);
    post(c.x, c.z, 4.4, 28);
  }
  // --- Muzium Negara: a long hall under a Malay roof, its ridges sweeping up at the gables -------------------------------
  // `L` long, `W` deep along `turn`; eaves at y0, ridge `h` higher, rising `lift` more towards the ends
  const sweptRoof = (x, y0, z, L, W, h, lift, turn, hex, trim) => {
    const pos = [], N = 14;
    const ridge = (t) => [t * L * 0.54, h + lift * Math.pow(Math.abs(t), 2.4), 0];
    const eave = (t, side) => [t * L * 0.5, lift * 0.18 * Math.pow(Math.abs(t), 3), side * W * 0.5];
    const waist = (t, side) => { const a = ridge(t), b = eave(t, side); return [(a[0] + b[0]) / 2, a[1] * 0.4 + b[1] * 0.6, b[2] * 0.52]; };
    const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < N; i++) {
      const t0 = -1 + (2 * i) / N, t1 = -1 + (2 * (i + 1)) / N;
      quad(eave(t0, 1), eave(t1, 1), waist(t1, 1), waist(t0, 1)); quad(waist(t0, 1), waist(t1, 1), ridge(t1), ridge(t0));
      quad(eave(t1, -1), eave(t0, -1), waist(t0, -1), waist(t1, -1)); quad(waist(t1, -1), waist(t0, -1), ridge(t0), ridge(t1));
      quad(eave(t0, -1), eave(t1, -1), eave(t1, 1), eave(t0, 1)); // the soffit
    }
    const gables = [];
    for (const e of [-1, 1]) {
      const a = eave(e, 1), b = eave(e, -1), c = ridge(e), p = waist(e, 1), q2 = waist(e, -1);
      const tri = e > 0 ? [a, b, q2, a, q2, p, p, q2, c] : [b, a, p, b, p, q2, q2, p, c];
      gables.push(...tri.flat());
    }
    for (const [data, colour] of [[pos, hex], [gables, trim]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
      g.computeVertexNormals();
      solid.put(g, colour, x, y0, z, turn);
    }
    // crossed finials
    const cs = Math.cos(turn), sn = Math.sin(turn);
    for (const e of [-1, 1]) for (const lean of [-0.5, 0.5]) {
      const px = e * L * 0.54;
      solid.put(new THREE.BoxGeometry(0.3, 4.4, 0.3).translate(0, 1.6, 0).rotateX(lean), trim, x + px * cs, y0 + h + lift - 0.6, z - px * sn, turn);
    }
  };
  if (S[323394984]) {
    const ring = S[323394984], c = centre(ring);
    let turn = turnOf(ring);
    if (Math.cos(turn) < 0) turn += Math.PI;
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const at = (a, b) => [c.x + a * cs + b * sn, c.z - a * sn + b * cs];
    const hall = arcade({ wall: 0xe0dbcd, trim: 0xf0ede2, band: false, bay: 4.2, storey: 12.4 });
    hall.userData.bay = 4.2;
    walls(ring, 0, 11.6, hall, 0x6d4638);
    const [lx, lz] = at(-31, 0), [rx, rz] = at(31, 0);
    sweptRoof(lx, 11.4, lz, 49, 29, 7.5, 2.4, turn, 0x5a2f26, 0xd9cfb8);
    sweptRoof(rx, 11.4, rz, 49, 29, 7.5, 2.4, turn, 0x5a2f26, 0xd9cfb8);
    box(c.x, c.z, 15, 33, 11, 17, 0xe0dbcd, turn);
    sweptRoof(c.x, 16.8, c.z, 38, 22, 9.5, 5, turn + Math.PI / 2, 0x5a2f26, 0xe8dfc8);
    if (S[773020139]) walls(S[773020139], 0, 4.6, hall, 0xb9ab95);
    for (const e of [-1, 1]) { // the entrance under the front gable
      const [x, z] = at(0, e * 16.6);
      box(x, z, 6.4, 0.5, 0.2, 8.2, 0x3b2a22, turn);
      for (const d of [-5.6, -4.2, 4.2, 5.6]) { const [p, q2] = at(d, e * 17.2); drum(p, q2, 0.4, 0.4, 0, 16.6, 0xf0ede2, 8); }
    }
    // the two long mosaics on the front
    const TILES = [0x2f6f8c, 0xc98a2b, 0xa33f2c, 0x4c8a54, 0xd8c79a, 0x5b4a86];
    for (const side of [-1, 1]) for (const face of [-1, 1]) for (let i = 0; i < 20; i++) {
      const [x, z] = at(side * (13 + i * 1.85), face * 12.75);
      for (let k = 0; k < 3; k++) box(x, z, 1.85, 0.5, 2.6 + k * 1.9, 4.5 + k * 1.9, TILES[(i * 7 + k * 5 + (side + 1)) % 6], turn);
    }
  }
  // --- Thean Hou Temple --------------------------------------------------------------------------------------------------
  // a hipped roof of glazed tiles, its corners turned up
  const hipRoof = (x, y, z, w, d, h, turn, hex) => {
    const pos = [], N = 8;
    const edge = (t, len) => 1.5 * Math.pow(Math.abs(t), 4) * Math.min(1.4, len / 14);
    const side = (L, D, rot) => {
      const P = (i, j) => {
        const t = -1 + (2 * i) / N, k = j / 5; // k: 0 at the eaves, 1 at the ridge
        const half = (L / 2) * (1 - k) + Math.max(0, (L - D) / 2) * k;
        const px = t * half, pz = (D / 2) * (1 - k), py = h * Math.pow(k, 1.55) + edge(t, L) * (1 - k) ** 2;
        const c2 = Math.cos(rot), s2 = Math.sin(rot);
        return [px * c2 + pz * s2, py, -px * s2 + pz * c2];
      };
      for (let j = 0; j < 5; j++) for (let i = 0; i < N; i++) pos.push(...P(i, j), ...P(i + 1, j), ...P(i + 1, j + 1), ...P(i, j), ...P(i + 1, j + 1), ...P(i, j + 1));
    };
    side(w, d, 0); side(w, d, Math.PI); side(d, w, Math.PI / 2); side(d, w, -Math.PI / 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    solid.put(g, hex, x, y, z, turn);
    solid.put(new THREE.BoxGeometry(w * 0.96, 0.25, d * 0.96), 0x8f2f22, x, y + 0.05, z, turn);
    if (w > d) {
      box(x, z, w - d + 1, 0.6, y + h - 0.2, y + h + 0.8, 0x3f8f6a, turn);
      const cs = Math.cos(turn), sn = Math.sin(turn);
      for (const e of [-1, 1]) solid.put(new THREE.ConeGeometry(0.5, 2.2, 6).rotateZ(e * -0.7), 0x3f8f6a, x + e * ((w - d) / 2 + 0.6) * cs, y + h + 1.4, z - e * ((w - d) / 2 + 0.6) * sn, turn);
    }
  };
  if (S[453802547]) {
    const ring = S[453802547], c = centre(ring);
    const TILE = 0xc9762b, RED = 0xa42a1e, STONE = 0xe6e0d2;
    walls(ring, 0, 12.4, arcade({ wall: STONE, trim: 0xf4f0e6, band: false, bay: 4.4, storey: 4.1 }), 0xc9b79c);
    const hall = (dx, dz, w, d, y, floors) => {
      for (let f = 0; f < floors; f++) {
        const k = 1 - f * 0.2, W = w * k, D = d * k, y0 = y + f * 5.4;
        box(c.x + dx, c.z + dz, W * 0.72, D * 0.72, y0, y0 + 4.4, 0xd9c9a8);
        const nx = Math.max(2, Math.round(W / 4.5)), nz = Math.max(2, Math.round(D / 4.5));
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (i === 0 || j === 0 || i === nx || j === nz) drum(c.x + dx + (i / nx - 0.5) * W * 0.86, c.z + dz + (j / nz - 0.5) * D * 0.86, 0.32, 0.32, y0, y0 + 4.4, RED, 8);
        hipRoof(c.x + dx, y0 + 4.3, c.z + dz, W * 1.12, D * 1.12, f === floors - 1 ? 4.6 : 2.8, 0, TILE);
      }
    };
    hall(0, -14, 27, 19, 12.4, 3);
    hall(-20, 13, 9, 9, 12.4, 2);
    hall(20.5, 12, 9, 9, 12.4, 2);
    hall(4, 28, 19, 9, 12.4, 1);
    // strings of lanterns across the court
    for (const e of [-1, 1]) for (let i = 1; i < 12; i++) for (let k = 0; k < 4; k++) {
      const t = i / 12;
      solid.put(new THREE.SphereGeometry(0.42, 6, 5), 0xd4281c, c.x + e * 11 * (1 - t) + k * 2.2 - 3.3, 20 - Math.sin(t * Math.PI) * 2.4 - t * 2, c.z - 3 + t * 27);
    }
  }

  // --- The other mosques & suraus ----------------------------------------------------------------------------------------
  const CAPS = [0xd3a431, 0x2f8f90, 0x2f7a50, 0x2f5f9f, 0xc9cfd2, 0xd3a431];
  const mosques = GEO.mosques || [];
  const pale = arcade({ wall: 0xe9e2d0, trim: 0xf8f5ec, band: false, bay: 3.2, storey: 5.6 });
  mosques.forEach((q, i) => {
    const hex = /syakirin/i.test(q.name) ? 0xcdd3d6 : CAPS[i % CAPS.length]; // (KLCC's mosque has a steel dome)
    const r = Math.min(13, q.r * 0.7);
    const y = q.top;
    if (q.outline) walls(q.outline, 0, y, pale, 0xcbc6ba);
    drum(q.x, q.z, r * 1.08, r * 1.08, y - 0.1, y + r * 0.34, 0xefece2, 24);
    drum(q.x, q.z, r * 1.14, r * 1.14, y + r * 0.34, y + r * 0.34 + 0.3, 0xffffff, 24);
    dome(q.x, y + r * 0.34 + 0.3, q.z, r, hex, { profile: i % 3 === 1 ? ONION : ROUND });
    if (q.area < 500) return;
    // the minaret, just inside the furthest corner
    const dx = q.x - q.corner[0], dz = q.z - q.corner[1], L = Math.hypot(dx, dz) || 1;
    const x = q.corner[0] + (dx / L) * 2.6, z = q.corner[1] + (dz / L) * 2.6;
    const H = Math.min(42, 17 + Math.sqrt(q.area) * 0.38);
    drum(x, z, 1.7, 1.3, 0, H, 0xf2efe6, 8);
    for (const t of [0.55, 0.96]) drum(x, z, 1.5, 2.3, H * t, H * t + 0.8, 0xffffff, 16);
    chhatri(x, H, z, 1.6, 2.4, 0xf2efe6, hex);
    post(x, z, 1.7, H);
  });

  for (const [material, A] of arcades) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(A.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uvs, 2));
    g.setAttribute('wallTop', new THREE.Float32BufferAttribute(A.tops, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'KLLandmarks_arcade';
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.add(solid.mesh(solidMaterial(false), 'KLLandmarks_solid'), metal.mesh(solidMaterial(true), 'KLLandmarks_domes'));
  const towers = buildKLTowers(S);
  group.add(...towers.meshes);
  colliders.push(...towers.colliders);
  footprints.push(...towers.footprints);
  scene.add(group);
  console.info(`[landmarks] Masjid Jamek, Sultan Abdul Samad, Masjid Negara & ${mosques.length} mosques (${(solid.pos.length + metal.pos.length) / 9} triangles) in ${Math.round(performance.now() - t0)} ms`);
  return { group, colliders, footprints, update() {} };
}

export { buildKLLandmarks };
