import * as THREE from 'three/webgpu';
import { uv, float, vec2, vec3, mix, step, fract, floor, abs, max, min, length, sin, smoothstep, fwidth, dot, attribute } from 'three/tsl';
import { cityUniforms } from './tsl-materials.js';

// js/kl-towers.js
// Kuala Lumpur's towers, modelled on the plans OpenStreetMap maps (GEO.landmarkShapes) and their published heights:
// - Petronas Twin Towers (451.9 m): the eight-pointed star of two squares with a round bay in each inner corner, stepping
//   in at 240, 295, 325 & 355 m, ribbons of glass under steel sunshades, the 44-storey annexes, the skybridge on its
//   raking legs at 170 m, the pinnacles
// - Menara Kuala Lumpur (421 m), Merdeka 118 (678.9 m, folded glass triangles), The Exchange 106 (its latticed crown),
//   Menara Dayabumi (white arches and screens) & Menara Maybank (two slabs on battered feet)
// Used by js/kl-landmarks.js: buildKLTowers(shapes) returns { meshes, colliders, footprints, triangles }.

const nightNode = () => smoothstep(0.35, 1.3, cityUniforms.uInteriorGlow);
const rgb = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const hash2 = (p) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
// 1 inside [a, b] of a cell, its edges as soft as a pixel (`w`), fading to its mean where the cells are too small to draw
const band = (x, a, b, w) => mix(smoothstep(float(a).sub(w), float(a).add(w), x).mul(float(1).sub(smoothstep(float(b).sub(w), float(b).add(w), x))), float(b - a), smoothstep(0.3, 0.9, w));

// uv: metres along the wall, metres above the ground.
// Storeys of glass between ribbons of steel, each shaded by a round sunshade
function ribbonMaterial({ steel, glass, storey, bay, floodlit }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const cell = uv().div(vec2(bay, storey));
  const w = fwidth(cell).mul(0.7).max(0.002);
  const f = fract(cell), id = floor(cell);
  const pane = band(f.y, 0.22, 0.76, w.y).mul(band(f.x, 0.04, 0.96, w.x));
  const shade = band(f.y, 0.78, 0.94, w.y); // the bright tube of the sunshade
  const under = band(f.y, 0.64, 0.76, w.y); // and its shadow on the glass
  const wall = mix(rgb(steel), rgb(steel).mul(1.45), shade);
  m.colorNode = mix(wall, rgb(glass).mul(float(1).sub(under.mul(0.6))), pane);
  m.metalnessNode = mix(float(0.62), float(0.8), pane);
  m.roughnessNode = mix(float(0.34), float(0.12), pane);
  const on = step(0.72, hash2(id));
  const far = smoothstep(0.3, 0.9, w.x.max(w.y));
  const lit = mix(on, float(0.28), far).mul(pane).mul(vec3(1.0, 0.86, 0.62)).mul(0.6);
  // floodlit from every ledge
  const flood = mix(vec3(0.62, 0.72, 0.85), vec3(1.0, 1.0, 0.98), smoothstep(120, 380, uv().y)).mul(wall).mul(float(1).sub(pane)).mul(floodlit);
  m.emissiveNode = lit.add(flood).mul(nightNode());
  return m;
}

// Curtain wall: panes in a fine grid
function glassMaterial({ glass, frame, storey, bay, rough = 0.1, lit = 0.4 }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const cell = uv().div(vec2(bay, storey));
  const w = fwidth(cell).mul(0.7).max(0.002);
  const f = fract(cell), id = floor(cell);
  const pane = band(f.x, 0.035, 0.965, w.x).mul(band(f.y, 0.05, 0.95, w.y));
  const tone = mix(hash2(id).mul(0.16).add(0.92), float(1), smoothstep(0.3, 0.9, w.x.max(w.y)));
  m.colorNode = mix(rgb(frame), rgb(glass).mul(tone), pane);
  m.metalnessNode = mix(float(0.4), float(0.85), pane);
  m.roughnessNode = mix(float(0.4), float(rough), pane);
  const office = hash2(floor(uv().div(vec2(bay * 2, storey))));
  const on = mix(step(1 - lit, office), float(lit), smoothstep(0.15, 0.5, w.x.max(w.y)));
  m.emissiveNode = pane.mul(on).mul(mix(vec3(1.0, 0.84, 0.58), vec3(0.8, 0.9, 1.0), hash2(id.y.add(3.3).mul(vec2(1, 0))).mul(0.6))).mul(0.5).mul(nightNode());
  return m;
}

// The Exchange 106's crown: a white diamond lattice over pale glass
function latticeMaterial(cellW, cellH) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.15 });
  const c = uv().div(vec2(cellW, cellH));
  const d1 = abs(fract(c.x.add(c.y)).sub(0.5)), d2 = abs(fract(c.x.sub(c.y)).sub(0.5));
  const w = length(fwidth(c)).mul(0.6).max(0.004);
  const line = (d, t) => smoothstep(float(t).sub(w), float(t).add(w), d);
  const bars = max(line(d1, 0.4), line(d2, 0.4));
  const rails = line(abs(fract(c.y.mul(2)).sub(0.5)), 0.44);
  const frame = max(bars, rails);
  m.colorNode = mix(vec3(0.16, 0.27, 0.36), vec3(0.7, 0.73, 0.75), frame);
  m.emissiveNode = mix(vec3(0.2, 0.32, 0.5), vec3(0.95, 0.98, 1.0), frame).mul(0.7).mul(nightNode());
  return m;
}

// Dayabumi's faces: a tall pointed arch over the whole height in a white frame, filled with a fine screen.
// uv.x runs 0..1 across each face; `size` is its width & the tower's height
function screenMaterial(height) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  const wide = attribute('wallTop', 'float');
  const x = abs(uv().x.sub(0.5)).mul(wide), y = uv().y;
  const w = fwidth(y).add(fwidth(x)).mul(0.6).max(0.02);
  const half = wide.mul(0.3);
  const pointed = (spring, r) => max(length(vec2(x.add(half.mul(0.9)), max(y.sub(spring), 0))).sub(half.mul(1.9)), x.sub(half)).sub(r);
  const inside = (d) => float(1).sub(smoothstep(w.negate(), w, d));
  const tall = inside(pointed(float(height - 14), 0)).mul(step(20, y));
  const foot = inside(pointed(float(9), 0)).mul(step(y, 18));
  const sc = vec2(uv().x.mul(wide).div(0.8), y.div(1.3));
  const sw = fwidth(sc).mul(0.7).max(0.01);
  const holes = band(fract(sc.x), 0.22, 0.78, sw.x).mul(band(fract(sc.y), 0.16, 0.84, sw.y));
  const white = vec3(0.62, 0.62, 0.6);
  const screen = mix(vec3(0.42, 0.43, 0.43), vec3(0.09, 0.11, 0.14), holes);
  m.colorNode = mix(mix(white, screen, tall), vec3(0.12, 0.13, 0.15), foot);
  m.emissiveNode = mix(white.mul(vec3(0.75, 0.85, 1.0)).mul(0.34), vec3(1.0, 0.85, 0.6).mul(0.2), max(tall, foot)).mul(mix(float(1.15), float(0.5), smoothstep(10, 150, y))).mul(nightNode());
  return m;
}

// Maybank's slabs: dark glass between white piers
function pierMaterial(bay) {
  const m = new THREE.MeshStandardNodeMaterial();
  const x = uv().x.div(bay), y = uv().y.div(4);
  const wx = fwidth(x).mul(0.7).max(0.003), wy = fwidth(y).mul(0.7).max(0.003);
  const slot = band(fract(x), 0.3, 0.7, wx);
  const pane = slot.mul(band(fract(y), 0.12, 1.0, wy));
  m.colorNode = mix(vec3(0.86, 0.85, 0.82), mix(vec3(0.3, 0.31, 0.32), vec3(0.07, 0.1, 0.13), pane), slot);
  m.metalnessNode = pane.mul(0.6);
  m.roughnessNode = mix(float(0.75), float(0.2), pane);
  const on = mix(step(0.78, hash2(vec2(floor(x), floor(y)))), float(0.22), smoothstep(0.3, 0.9, wx));
  m.emissiveNode = mix(vec3(0.9, 0.75, 0.45).mul(0.22), vec3(1.0, 0.84, 0.55).mul(0.6).mul(on), pane).mul(nightNode());
  return m;
}

// Painted concrete & metal in vertex colours
function paintMaterial(metal) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: metal ? 0.28 : 0.8, metalness: metal ? 0.75 : 0 });
  const c = attribute('color', 'vec3');
  m.colorNode = c;
  m.emissiveNode = c.mul(metal ? vec3(1.0, 1.0, 0.98) : vec3(0.9, 0.9, 1.0)).mul(metal ? 0.75 : 0.26).mul(nightNode());
  return m;
}

class Skin {
  constructor() { this.pos = []; this.nrm = []; this.uvs = []; this.col = []; this.wide = []; }
  vertex(p, n, u, v, c, wide = 0) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uvs.push(u, v);
    this.col.push(c.r, c.g, c.b); this.wide.push(wide);
  }
  mesh(material, name) {
    const g = new THREE.BufferGeometry();
    const set = (key, a, n) => g.setAttribute(key, new THREE.Float32BufferAttribute(a, n));
    set('position', this.pos, 3); set('normal', this.nrm, 3); set('uv', this.uvs, 2); set('color', this.col, 3); set('wallTop', this.wide, 1);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const cross = (a, b, c) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const L = Math.hypot(...n) || 1;
  return n.map((k) => k / L);
};
const middle = (ring) => {
  let x = 0, z = 0;
  for (let i = 0; i < ring.length; i += 2) { x += ring[i]; z += ring[i + 1]; }
  return [(2 * x) / ring.length, (2 * z) / ring.length];
};

function buildKLTowers(S) {
  const colliders = [], footprints = [];
  const skins = new Map();
  const skin = (name, make) => { if (!skins.has(name)) skins.set(name, { skin: new Skin(), make }); return skins.get(name).skin; };
  const steel = () => skin('steel', () => ribbonMaterial({ steel: 0x8d979e, glass: 0x24404a, storey: 4, bay: 1.5, floodlit: 0.62 }));
  const paint = () => skin('paint', () => paintMaterial(false));
  const metal = () => skin('metal', () => paintMaterial(true));

  // A triangle with its outward normal away from (cx, cz); uv along it & up it
  const facet = (s, a, b, c, uvs, hex, wide) => {
    const n = cross(a, b, c), colour = hex === undefined ? WHITE : new THREE.Color(hex);
    [a, b, c].forEach((p, i) => s.vertex(p, n, uvs[i][0], uvs[i][1], colour, wide));
  };
  // Walls from ring `A` (at heights ya) to ring `B` (at yb), the same number of points, clockwise in (x, z) seen from above.
  // `smooth`: share normals over corners gentler than ~40°. `faceUV`: u from 0 to 1 across each face
  const loft = (s, A, ya, B, yb, { smooth = false, faceUV = false, hex, flip = false } = {}) => {
    const n = A.length / 2;
    const at = (R, y, i) => [R[(i % n) * 2], typeof y === 'number' ? y : y[i % n], R[(i % n) * 2 + 1]];
    const flat = [];
    for (let i = 0; i < n; i++) {
      const a = at(A, ya, i), b = at(A, ya, i + 1), d = at(B, yb, i), c = at(B, yb, i + 1);
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || Math.hypot(c[0] - d[0], c[2] - d[2]);
      flat.push({ a, b, c, d, L, n: cross(a, b, Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]) > 0.01 ? c : d) });
    }
    let u = 0;
    flat.forEach((q, i) => {
      const colour = hex === undefined ? WHITE : new THREE.Color(hex);
      const near = (o) => { // the shared normal with neighbour o
        const k = q.n[0] * o.n[0] + q.n[1] * o.n[1] + q.n[2] * o.n[2];
        if (!smooth || k < 0.76) return q.n;
        const m = q.n.map((v, j) => v + o.n[j]), l = Math.hypot(...m);
        return m.map((v) => v / l);
      };
      const nl = near(flat[(i + n - 1) % n]), nr = near(flat[(i + 1) % n]);
      const u0 = faceUV ? 0 : u, u1 = faceUV ? 1 : u + q.L;
      u += q.L;
      const { a, b, c, d } = q;
      const quad = flip ? [[a, nl, u0], [b, nr, u1], [d, nl, u0], [b, nr, u1], [c, nr, u1], [d, nl, u0]] : [[a, nl, u0], [b, nr, u1], [c, nr, u1], [a, nl, u0], [c, nr, u1], [d, nl, u0]];
      if (!smooth) { // each triangle its own plane
        for (let t = 0; t < 6; t += 3) {
          const T = quad.slice(t, t + 3), nn = cross(T[0][0], T[1][0], T[2][0]);
          for (const [p, , uu] of T) s.vertex(p, nn, uu, p[1], colour, q.L);
        }
      } else for (const [p, nn, uu] of quad) s.vertex(p, nn, uu, p[1], colour, q.L);
    });
  };
  const contourOf = (R) => Array.from({ length: R.length / 2 }, (_, i) => new THREE.Vector2(R[i * 2], R[i * 2 + 1]));
  // A lid over a ring, at one height or one for each point
  const lid = (s, R, y, hex) => {
    const pts = contourOf(R), P = (i) => [R[i * 2], typeof y === 'number' ? y : y[i], R[i * 2 + 1]];
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const up = cross(P(a), P(b), P(c))[1] > 0;
      const T = up ? [P(a), P(b), P(c)] : [P(a), P(c), P(b)];
      facet(s, ...T, T.map((p) => [p[0], p[2]]), hex);
    }
  };
  // rings must run so that cross(a, b, up) points outwards
  const oriented = (R) => {
    let area = 0;
    const n = R.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) area += R[j * 2] * R[i * 2 + 1] - R[i * 2] * R[j * 2 + 1];
    if (area < 0) return Array.from(R);
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(R[i * 2], R[i * 2 + 1]);
    return out;
  };
  const scaled = (R, k, [cx, cz] = middle(R)) => R.map((v, i) => (i % 2 ? cz + (v - cz) * k : cx + (v - cx) * k));
  const round = (cx, cz, r, n = 24, turn = 0) => oriented(Array.from({ length: n * 2 }, (_, i) => {
    const a = turn + (Math.floor(i / 2) / n) * Math.PI * 2;
    return i % 2 ? cz + Math.sin(a) * r : cx + Math.cos(a) * r;
  }));
  // A turned solid: [radius, height] from the bottom up
  const lathe = (s, cx, cz, profile, n, hex) => {
    for (let k = 1; k < profile.length; k++) {
      const [r0, y0, c] = profile[k - 1], [r1, y1] = profile[k];
      loft(s, round(cx, cz, Math.max(r0, 0.02), n), y0, round(cx, cz, Math.max(r1, 0.02), n), y1, { smooth: true, hex: c ?? hex });
    }
  };
  // A bar of square section between two points
  const bar = (s, p, q, r, hex) => {
    const g = new THREE.CylinderGeometry(r, r, 1, 8).toNonIndexed();
    const A = new THREE.Vector3(...p), B = new THREE.Vector3(...q), D = B.clone().sub(A);
    const M = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().normalize()), new THREE.Vector3(1, D.length(), 1));
    g.applyMatrix4(M);
    const P = g.attributes.position.array, N = g.attributes.normal.array, c = new THREE.Color(hex);
    for (let i = 0; i < P.length; i += 3) s.vertex([P[i], P[i + 1], P[i + 2]], [N[i], N[i + 1], N[i + 2]], 0, P[i + 1], c);
  };
  // What stops a car, a walker or the helicopter: a box turned to the ring's longest side
  const collide = (R, y0, y1, ground = y0 < 1) => {
    const n = R.length / 2;
    let best = 0, ux = 1, uz = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = R[j * 2] - R[i * 2], dz = R[j * 2 + 1] - R[i * 2 + 1], L = Math.hypot(dx, dz);
      if (L > best) { best = L; ux = dx / L; uz = dz / L; }
    }
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = R[i * 2] * ux + R[i * 2 + 1] * uz, b = -R[i * 2] * uz + R[i * 2 + 1] * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, hx = (a1 - a0) / 2, hz = (b1 - b0) / 2;
    const cx = ca * ux - cb * uz, cz = ca * uz + cb * ux;
    const ex = Math.abs(ux) * hx + Math.abs(uz) * hz, ez = Math.abs(uz) * hx + Math.abs(ux) * hz;
    colliders.push({ minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, minY: y0, maxY: y1, obb: { cx, cz, hx, hz, cs: ux, sn: -uz } });
    if (ground) footprints.push({ pts: new Float32Array(R), h: y1 });
  };

  // --- Petronas Twin Towers ----------------------------------------------------------------------------------------------
  const twins = [[137396348, 137396374, 137396360], [137331252, 137331263, 137331255]].filter((t) => t.every((id) => S[id]));
  // the star of two squares, `R` to its points, with a round bay in each inner corner
  const star = (cx, cz, R, turn, arc = 7) => {
    const out = [], inner = R * 0.7654, bay = R * 0.172, corners = [];
    for (let k = 0; k < 8; k++) {
      const tip = turn + (k * Math.PI) / 4;
      corners.push([Math.cos(tip) * R, Math.sin(tip) * R, Math.cos(tip + Math.PI / 8) * inner, Math.sin(tip + Math.PI / 8) * inner]);
    }
    corners.forEach(([tx, tz, ix, iz], k) => {
      const [nx, nz] = corners[(k + 1) % 8];
      out.push(cx + tx, cz + tz);
      let a0 = Math.atan2(tz - iz, tx - ix);
      let a1 = Math.atan2(nz - iz, nx - ix);
      const mid = Math.atan2(iz, ix);
      const wrap = (a) => { while (a > mid + Math.PI) a -= Math.PI * 2; while (a < mid - Math.PI) a += Math.PI * 2; return a; };
      a0 = wrap(a0); a1 = wrap(a1);
      for (let j = 0; j <= arc; j++) { const a = a0 + ((a1 - a0) * j) / arc; out.push(cx + ix + Math.cos(a) * bay, cz + iz + Math.sin(a) * bay); }
    });
    return oriented(out);
  };
  const centres = [];
  for (const [body, top, annexe] of twins) {
    const [cx, cz] = middle(S[top]);
    centres.push([cx, cz]);
    // its points lie where the mapped outline is furthest out
    let sx = 0, sz = 0;
    const R0 = S[body];
    for (let i = 0; i < R0.length; i += 2) {
      const dx = R0[i] - cx, dz = R0[i + 1] - cz, r = Math.hypot(dx, dz);
      if (r > 28.2) { const a = Math.atan2(dz, dx) * 8; sx += Math.cos(a); sz += Math.sin(a); }
    }
    const turn = Math.atan2(sz, sx) / 8;
    const tiers = [[29, 0, 240, 1], [27.2, 240, 295, 1], [24.6, 295, 325, 0.985], [20.6, 325, 355, 0.94], [14.2, 355, 370, 0.88]];
    let below = null;
    for (const [R, y0, y1, taper] of tiers) {
      const a = star(cx, cz, R, turn), b = star(cx, cz, R * taper, turn);
      loft(steel(), a, y0, b, y1, { smooth: true });
      if (below) lid(metal(), below, y0 - 0.02, 0xb9c2c8);
      // the ledge that crowns each step
      loft(metal(), scaled(b, 1.012, [cx, cz]), y1 - 0.9, scaled(b, 1.012, [cx, cz]), y1 + 0.5, { smooth: true, hex: 0xe3e8ea });
      below = scaled(b, 1.012, [cx, cz]);
      if (y0 < 300) collide(round(cx, cz, R * 0.93, 8, turn), y0, y1);
    }
    lid(metal(), below, 370.4, 0xb9c2c8);
    lathe(steel(), cx, cz, [[9.6, 370], [9.0, 376], [8.2, 379]], 24);
    lathe(metal(), cx, cz, [[8.8, 379], [8.8, 380], [6.6, 380.4], [6.2, 388], [6.7, 388.4], [6.7, 389.2], [4.6, 389.6], [4.1, 397], [4.6, 397.4], [4.6, 398.2], [2.9, 398.6], [2.3, 407], [2.7, 407.4], [2.7, 408.2], [1.25, 408.8], [0.95, 424]], 20, 0xd5dce0);
    // the ring ball of fourteen rings, the mast and its ball
    const ball = [];
    for (let k = 0; k <= 28; k++) { const t = (k / 28) * Math.PI; ball.push([Math.sin(t) * 2.6 * (k % 2 ? 1 : 0.86) + 0.5, 427 - Math.cos(t) * 3.2]); }
    lathe(metal(), cx, cz, ball, 18, 0xe6ebed);
    lathe(metal(), cx, cz, [[0.85, 430], [0.55, 445], [0.9, 446], [1.15, 447.2], [0.9, 448.4], [0.3, 449], [0.05, 451.9]], 12, 0xe6ebed);
    // the round annexe and the neck between them
    const [ax, az] = middle(S[annexe]);
    loft(steel(), round(ax, az, 11.4, 36), 0, round(ax, az, 11.4, 36), 172, { smooth: true });
    lid(metal(), round(ax, az, 11.4, 36), 172, 0xb9c2c8);
    loft(steel(), round(ax, az, 9.4, 36), 172, round(ax, az, 9.4, 36), 181, { smooth: true });
    lid(metal(), round(ax, az, 9.4, 36), 181, 0xb9c2c8);
    collide(round(ax, az, 10.5, 8), 0, 181);
    const dx = cx - ax, dz = cz - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const neck = oriented([ax - uz * 6, az + ux * 6, ax + uz * 6, az - ux * 6, cx + uz * 6, cz - ux * 6, cx - uz * 6, cz + ux * 6]);
    loft(steel(), neck, 0, neck, 168);
    lid(metal(), neck, 168, 0xb9c2c8);
  }
  if (centres.length === 2) {
    // the skybridge at levels 41 & 42, on legs raking down to level 29
    const [[ax, az], [bx, bz]] = centres;
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    const P = (t, off, y) => [ax + ux * t - uz * off, y, az + uz * t + ux * off];
    const at = (t, off) => { const p = P(t, off, 0); return [p[0], p[2]]; };
    const deck = oriented([...at(25, -2.6), ...at(25, 2.6), ...at(L - 25, 2.6), ...at(L - 25, -2.6)]);
    loft(steel(), deck, 170, deck, 178.6);
    lid(metal(), deck, 178.6, 0xd5dce0);
    lid(metal(), deck, 170, 0x9aa4aa);
    for (const y of [169.6, 174.3, 178.8]) for (const off of [-2.8, 2.8]) bar(metal(), P(25, off, y), P(L - 25, off, y), 0.35, 0xdfe5e8);
    for (const off of [-1.7, 1.7]) {
      bar(metal(), P(26.5, off, 121), P(L / 2 - 1, off, 169.4), 0.55, 0xd5dce0);
      bar(metal(), P(L - 26.5, off, 121), P(L / 2 + 1, off, 169.4), 0.55, 0xd5dce0);
    }
    bar(metal(), P(L / 2 - 2, -2, 169), P(L / 2 + 2, 2, 169), 0.8, 0xd5dce0);
    collide(deck, 169, 179, false);
  }

  // --- Menara Kuala Lumpur -----------------------------------------------------------------------------------------------
  if (S[546501416]) {
    const [cx, cz] = middle(S[546501416]);
    const CONCRETE = 0xd9d5cb;
    if (S[589740577]) {
      const base = oriented(S[589740577]);
      loft(paint(), base, 0, base, 9, { hex: 0xcfc6b4 });
      lid(paint(), base, 9, 0xb8a58c);
      collide(base, 0, 9);
    }
    // the shaft, ribbed, a little slimmer as it climbs
    const ribbed = (r) => oriented(Array.from({ length: 96 }, (_, i) => {
      const k = Math.floor(i / 2), a = (k / 48) * Math.PI * 2, rr = r * (k % 4 < 2 ? 1 : 0.94);
      return i % 2 ? cz + Math.sin(a) * rr : cx + Math.cos(a) * rr;
    }));
    let last = [9.2, 9];
    for (const [r, y] of [[8.1, 60], [7.3, 140], [6.9, 246]]) { loft(paint(), ribbed(last[0]), last[1], ribbed(r), y, { hex: CONCRETE }); last = [r, y]; }
    // the head: a bowl of ribs, the decks' two bands of glass, the terraced roof
    lathe(paint(), cx, cz, [[7.1, 246], [7.6, 250], [9.6, 255], [13, 260], [16.8, 265], [19.6, 269.4], [21, 272]], 40, 0xe4e1d8);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      let p = null;
      for (const [r, y] of [[7.8, 250], [9.9, 255], [13.3, 260], [17.1, 265], [19.9, 269.4], [21.3, 272]]) { const q = [cx + c * r, y, cz + s * r]; if (p) bar(paint(), p, q, 0.32, 0xf4f2ec); p = q; }
    }
    const glazed = skin('kl-glass', () => glassMaterial({ glass: 0x24404d, frame: 0xc9c9c4, storey: 4.2, bay: 1.7, lit: 0.8 }));
    lathe(metal(), cx, cz, [[21, 272], [22.4, 272.4], [22.4, 273.4], [21.4, 273.6]], 40, 0xe9e9e4);
    lathe(glazed, cx, cz, [[21.2, 273.6], [22.0, 278]], 40);
    lathe(metal(), cx, cz, [[22.0, 278], [23.1, 278.2], [23.1, 279.4], [21.6, 279.6]], 40, 0xe9e9e4);
    lathe(glazed, cx, cz, [[21.2, 279.6], [20.6, 284]], 40);
    lathe(metal(), cx, cz, [[20.6, 284], [21.6, 284.2], [21.6, 285], [18.6, 286.6], [18.4, 288.4], [15.6, 289.6], [15.4, 291.4], [12.2, 292.8], [12, 295]], 40, 0xdcdcd6);
    lathe(glazed, cx, cz, [[11.6, 295], [11.6, 299]], 32);
    lathe(metal(), cx, cz, [[11.6, 299], [12.6, 299.2], [12.6, 300.2], [5.4, 301.6]], 32, 0xe9e9e4);
    lathe(paint(), cx, cz, [[5.4, 301.6], [5.0, 330], [5.8, 330.4], [5.8, 332], [4.4, 332.4], [4.2, 335], [0.1, 335.2]], 24, CONCRETE);
    // the antenna, stepped, in red and white
    let y = 335;
    for (const [r, h] of [[2.1, 24], [1.5, 24], [0.95, 20], [0.45, 18]]) {
      for (let k = 0; k < h / 6; k++) lathe(paint(), cx, cz, [[r, y + k * 6], [r, Math.min(y + h, y + k * 6 + 6)]], 10, (Math.round((y - 335) / 6) + k) % 2 ? 0xf2f0ea : 0xc23b2c);
      y += h;
    }
    collide(round(cx, cz, 8, 8), 9, 250, false);
    collide(round(cx, cz, 20, 8), 262, 292, false);
  }

  // --- Merdeka 118 -------------------------------------------------------------------------------------------------------
  if (S[471963796]) {
    const [cx, cz] = middle(S[471963796]);
    // the corners at each level: they shift in & out between the storeys OpenStreetMap maps, so that the walls between
    // them fold into tall triangles
    const levels = [
      [0, [[-23.6, 37.6], [-1.6, 29.6], [19.0, 16.2], [22.4, -1], [19.9, -20.0], [9.6, -26.9], [-7.4, -21.6], [-22.1, -11.5], [-25.4, 14]]],
      [125, [[-20.7, 34.4], [0.3, 19.4], [20.4, 18.2], [14.2, -2], [20.2, -20.2], [9.6, -27.2], [-5.6, -11.8], [-24.4, -12.8], [-16.4, 9]]],
      [250, [[-21.6, 32.4], [-1.2, 28.2], [15.8, 13.4], [21.8, -2.6], [18.0, -19.0], [9.2, -26.4], [-6.0, -21.4], [-18.0, -9.0], [-24.2, 9]]],
      [375, [[-17.9, 28.5], [0.2, 17.6], [19.8, 17.0], [13.8, -3.2], [19.9, -20.0], [9.6, -26.9], [-3.8, -11.8], [-21.8, -11.4], [-14.0, 8.4]]],
      [500, [[-13.6, 13.4], [-0.6, 13.6], [13.9, 10.8], [17.2, -3.4], [19.4, -19.8], [9.8, -26.6], [-3.7, -17.5], [-15.4, -8.4], [-14.4, 3]]]
    ].map(([h, pts]) => [h, pts.flatMap(([x, z]) => [cx + x, cz + z])]);
    const blue = skin('merdeka', () => glassMaterial({ glass: 0x5583ab, frame: 0x93aec2, storey: 4.25, bay: 1.5, rough: 0.09, lit: 0.16 }));
    const wide = levels.map(([h, R]) => [h, oriented(R)]);
    for (let k = 1; k < wide.length; k++) {
      loft(blue, wide[k - 1][1], wide[k - 1][0], wide[k][1], wide[k][0], { flip: k % 2 === 0 });
      if (k < 4) { // the dark louvres of the plant floors
        const R = scaled(wide[k][1], 1.004);
        loft(paint(), R, wide[k][0] - 2.4, R, wide[k][0] + 2.4, { hex: 0x4b6175 });
      }
      collide(wide[k - 1][1], wide[k - 1][0], wide[k][0]);
    }
    // its folds, edged in steel
    for (let k = 1; k < wide.length; k++) {
      const [y0, A] = wide[k - 1], [y1, B] = wide[k], n = A.length / 2;
      for (let i = 0; i < n; i++) bar(metal(), [A[i * 2], y0, A[i * 2 + 1]], [B[i * 2], y1, B[i * 2 + 1]], 0.22, 0x9db2c2);
    }
    // the crown, sloping up to the spire's corner
    const [, R] = wide[4], tops = [];
    const sx = cx + 14.8, sz = cz - 23.6;
    for (let i = 0; i < R.length; i += 2) tops.push(518.9 + Math.max(0, 28 - Math.hypot(R[i] - sx, R[i + 1] - sz) * 1.05));
    const crown = scaled(R, 0.97);
    loft(blue, R, 500, crown, tops);
    lid(blue, crown, tops, 0xffffff);
    // the spire: a blade of steel & glass growing out of that corner
    const blade = (r) => oriented([sx - r * 1.3, sz - r * 0.75, sx - r * 0.2, sz + r * 1.15, sx + r * 1.2, sz + r * 0.9, sx + r * 1.05, sz - r * 0.5, sx + r * 0.1, sz - r * 1.2]);
    loft(blue, blade(1.2), 440, blade(5.4), 512);
    loft(blue, blade(5.4), 512, blade(3.7), 560);
    loft(metal(), blade(3.7), 560, blade(2.5), 620, { hex: 0x71879a });
    loft(metal(), blade(2.5), 620, blade(1.5), 672, { hex: 0x71879a });
    loft(metal(), blade(1.5), 672, blade(0.12), 678.9, { hex: 0x9db2c2 });
    collide(oriented(crown), 500, 535, false);
    collide(blade(3), 535, 678, false);
  }

  // --- The Exchange 106 --------------------------------------------------------------------------------------------------
  if (S[503451214]) {
    const base = oriented(S[503451214]);
    const c = middle(base);
    const glass = skin('exchange', () => glassMaterial({ glass: 0x2c5f90, frame: 0x5e86aa, storey: 4.4, bay: 1.5, rough: 0.08, lit: 0.18 }));
    const R = (k) => scaled(base, k, c);
    loft(glass, base, 0, R(0.985), 120);
    loft(glass, R(0.985), 120, R(0.93), 270);
    loft(glass, R(0.93), 270, R(0.86), 392);
    lid(metal(), R(0.86), 392, 0x7f9cb2);
    loft(metal(), R(0.865), 390.6, R(0.865), 393, { hex: 0xdfe6ea });
    const crown = skin('lattice', () => latticeMaterial(13, 13));
    loft(crown, R(0.8), 392, R(0.7), 453.6);
    lid(metal(), R(0.7), 452.4, 0xb8c4cb);
    loft(metal(), R(0.708), 452, R(0.708), 454, { hex: 0xf2f5f6 });
    collide(base, 0, 392);
    collide(R(0.76), 392, 454, false);
  }

  // --- Menara Dayabumi ---------------------------------------------------------------------------------------------------
  if (S[131640851]) {
    const ring = oriented(S[131640851]);
    const screens = skin('dayabumi', () => screenMaterial(158));
    loft(screens, ring, 0, ring, 158, { faceUV: true });
    lid(paint(), ring, 157.4, 0xd9d9d4);
    // the white piers standing out at every corner
    for (let i = 0; i < ring.length; i += 2) bar(paint(), [ring[i], 0, ring[i + 1]], [ring[i], 158, ring[i + 1]], 0.55, 0xc9c9c5);
    collide(ring, 0, 158);
  }

  // --- Menara Maybank ----------------------------------------------------------------------------------------------------
  if (S[585291288]) {
    const [cx, cz] = middle(S[585291288]);
    const piers = skin('maybank', () => pierMaterial(3.1));
    // roofs that slope across a ring along (dx, dz)
    const sloped = (R, dx, dz, lo, hi) => {
      const t = [];
      for (let i = 0; i < R.length; i += 2) t.push(R[i] * dx + R[i + 1] * dz);
      const a = Math.min(...t), b = Math.max(...t);
      return t.map((v) => lo + ((hi - lo) * (v - a)) / (b - a || 1));
    };
    for (const id of [585291290, 625734761]) {
      if (!S[id]) continue;
      const R = oriented(S[id]), [mx, mz] = middle(R), L = Math.hypot(cx - mx, cz - mz) || 1;
      const tops = sloped(R, (cx - mx) / L, (cz - mz) / L, 223, 236);
      loft(piers, R, 0, R, tops);
      lid(paint(), R, tops, 0xe9e6de);
      collide(R, 0, 226);
    }
    const core = oriented(S[585291288]);
    loft(piers, core, 200, core, 243);
    lid(paint(), core, 243, 0xe9e6de);
    loft(paint(), scaled(core, 1.02), 236, scaled(core, 1.02), 243.5, { hex: 0xf2efe6 });
    collide(core, 200, 244, false);
    // the battered feet leaning against it
    for (const id of [625498773, 625498775, 625498776, 625724337]) {
      if (!S[id]) continue;
      const R = oriented(S[id]), [mx, mz] = middle(R), L = Math.hypot(cx - mx, cz - mz) || 1;
      const tops = sloped(R, (cx - mx) / L, (cz - mz) / L, 5, 74);
      loft(paint(), R, 0, R, tops, { hex: 0xe6e2d8 });
      lid(piers, R, tops);
      collide(R, 0, 24);
    }
  }

  const meshes = [];
  let triangles = 0;
  for (const [name, { skin: s, make }] of skins) { meshes.push(s.mesh(make(), `KLTowers_${name}`)); triangles += s.pos.length / 9; }
  return { meshes, colliders, footprints, triangles };
}

export { buildKLTowers };
