// tools/city/osm-trees.mjs — trees for a city without a tree inventory (config `trees: { source: 'osm' }`), as the CSV
// tools/city/build.mjs reads (lng, lat, height, family): OpenStreetMap's mapped trees and tree rows where they stand,
// and trees scattered through its parks, gardens and woods, which are filled in rather than surveyed.

// The Overpass query for them, over a "(s,w,n,e)" box
export const treeQuery = (bb) => `[out:json][timeout:180];(node["natural"="tree"]${bb};way["natural"~"^(tree_row|wood|scrub)$"]${bb};relation["natural"="wood"]${bb};way["landuse"="forest"]${bb};relation["landuse"="forest"]${bb};way["leisure"~"^(park|garden)$"]${bb};relation["leisure"~"^(park|garden)$"]${bb};);out geom;`;

const SPACING = { wood: 9, park: 17 }; // m between scattered trees
const ROW_SPACING = 9; // m along a tree row

const hash = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// Closed rings ([lon, lat] points) of an area's outer or inner ways, chained end to end
function rings(e, role) {
  const parts = e.type === 'way'
    ? (role === 'outer' && e.geometry ? [e.geometry] : [])
    : (e.members || []).filter((m) => m.geometry && (m.role || 'outer') === role).map((m) => m.geometry);
  const lines = parts.map((g) => g.map((p) => [p.lon, p.lat]));
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
  const out = [];
  while (lines.length) {
    let ring = lines.shift();
    while (!same(ring[0], ring[ring.length - 1])) {
      const end = ring[ring.length - 1];
      const i = lines.findIndex((l) => same(l[0], end) || same(l[l.length - 1], end));
      if (i < 0) break;
      const next = lines.splice(i, 1)[0];
      ring = ring.concat((same(next[0], end) ? next : next.reverse()).slice(1));
    }
    if (ring.length > 3 && same(ring[0], ring[ring.length - 1])) out.push(ring);
  }
  return out;
}

const inside = (x, y, ring) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

export function osmTreesCSV(elements, [s, w, n, e]) {
  const KY = 110574, KX = 111320 * Math.cos((((s + n) / 2) * Math.PI) / 180);
  const rows = ['lng,lat,height,family'];
  const taken = new Set();
  const count = { mapped: 0, rows: 0, scattered: 0 };
  const add = (lon, lat, height, family, kind) => {
    if (!(lat > s && lat < n && lon > w && lon < e)) return;
    const cell = `${Math.round((lon * KX) / 4)},${Math.round((lat * KY) / 4)}`; // one tree per 4 m
    if (taken.has(cell)) return;
    taken.add(cell);
    count[kind]++;
    rows.push(`${lon.toFixed(7)},${lat.toFixed(7)},${height},"${family}"`);
  };
  // mostly broad evergreens, with spreading rain trees and palms among them
  const family = (a, b) => { const r = hash(a * 3.1, b * 5.7); return r < 0.22 ? 'raintree' : r < 0.4 ? 'palm' : 'evergreen'; };
  const size = (a, b) => Math.round(8 + hash(a * 7.3, b * 2.9) * 9);
  for (const el of elements) {
    const t = el.tags || {};
    if (el.type !== 'node' || t.natural !== 'tree') continue;
    const palm = t.leaf_type === 'palm' || /palm|arec|cocos|roystonea/i.test(`${t.species || ''} ${t.genus || ''} ${t.taxon || ''}`);
    add(el.lon, el.lat, parseFloat(t.height) || size(el.id, 1), palm ? 'palm' : family(el.id, 2), 'mapped');
  }
  for (const el of elements) {
    if ((el.tags || {}).natural !== 'tree_row' || !el.geometry) continue;
    for (let i = 0; i + 1 < el.geometry.length; i++) {
      const a = el.geometry[i], b = el.geometry[i + 1];
      const steps = Math.max(1, Math.round(Math.hypot((b.lon - a.lon) * KX, (b.lat - a.lat) * KY) / ROW_SPACING));
      for (let k = 0; k < steps; k++) add(a.lon + ((b.lon - a.lon) * k) / steps, a.lat + ((b.lat - a.lat) * k) / steps, size(el.id, 3), family(el.id, 4), 'rows');
    }
  }
  for (const el of elements) {
    const t = el.tags || {};
    const wood = t.natural === 'wood' || t.natural === 'scrub' || t.landuse === 'forest';
    if (el.type === 'node' || !(wood || t.leisure)) continue;
    const step = wood ? SPACING.wood : SPACING.park;
    const holes = rings(el, 'inner');
    for (const ring of rings(el, 'outer')) {
      const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
      const x0 = Math.max(w, Math.min(...lons)) * KX, x1 = Math.min(e, Math.max(...lons)) * KX;
      const y0 = Math.max(s, Math.min(...lats)) * KY, y1 = Math.min(n, Math.max(...lats)) * KY;
      for (let i = Math.floor(x0 / step); i * step < x1; i++) {
        for (let j = Math.floor(y0 / step); j * step < y1; j++) {
          const lon = ((i + hash(i, j)) * step) / KX, lat = ((j + hash(j + 0.5, i)) * step) / KY;
          if (inside(lon, lat, ring) && !holes.some((h) => inside(lon, lat, h))) add(lon, lat, size(i, j), family(i, j), 'scattered');
        }
      }
    }
  }
  return { csv: rows.join('\n') + '\n', count };
}
