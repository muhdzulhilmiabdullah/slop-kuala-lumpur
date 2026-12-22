// Kuala Lumpur: the city centre — KLCC, Bukit Bintang, Chinatown, Dataran Merdeka, Chow Kit, Kampung Baru, KL Sentral &
// Brickfields, TRX — from OpenStreetMap
export default {
  id: 'kualalumpur',
  name: 'Kuala Lumpur',
  short: 'KL',
  origin: { lat: 3.1579, lon: 101.7117, label: 'KLCC' },
  bearing: 'auto', // no city-wide grid: the frame turns to the streets' dominant direction
  detail: [3.127, 101.683, 3.169, 101.724], // south, west, north, east
  margin: 0.005, // degrees fetched beyond the detail box so its edge blocks are whole
  sidewalk: 4, // property line in from the curb (m)
  strip: 4, // riverbank strip kept clear of blocks (m in from the shore)
  driveSide: 'left',
  // Building styles by neighbourhood (see singapore.mjs)
  districts: [
    { name: 'KLCC', at: [3.1575, 101.7120], r: 650, style: 'glass-towers' },
    { name: 'Tun Razak Exchange', at: [3.1422, 101.7185], r: 400, style: 'glass-towers' },
    { name: 'Golden Triangle', at: [3.1530, 101.7070], r: 450, style: 'offices' },
    { name: 'Bukit Bintang', at: [3.1475, 101.7115], r: 450, style: 'offices' },
    { name: 'Jalan Alor', at: [3.1457, 101.7087], r: 180, style: 'shophouses' },
    { name: 'Petaling Street', at: [3.1440, 101.6975], r: 380, style: 'shophouses' },
    { name: 'Masjid Jamek', at: [3.1490, 101.6965], r: 300, style: 'shophouses' },
    { name: 'Dataran Merdeka', at: [3.1480, 101.6930], r: 260, style: 'midrise' },
    { name: 'Jalan TAR', at: [3.1560, 101.6965], r: 450, style: 'shophouses' },
    { name: 'Chow Kit', at: [3.1650, 101.6980], r: 450, style: 'shophouses' },
    { name: 'Kampung Baru', at: [3.1640, 101.7065], r: 480, style: 'lowrise' },
    { name: 'Pudu', at: [3.1350, 101.7130], r: 550, style: 'shophouses' },
    { name: 'KL Sentral', at: [3.1343, 101.6865], r: 330, style: 'glass-towers' },
    { name: 'Brickfields', at: [3.1295, 101.6870], r: 350, style: 'shophouses' }
  ],
  // Teleport destinations & landmarks (arrivals snap to the nearest street)
  places: [
    { id: 'klcc', name: 'Petronas Twin Towers', sub: 'KLCC', at: [3.1579, 101.7117] },
    { id: 'kltower', name: 'KL Tower', sub: 'Bukit Nanas', at: [3.1528, 101.7038] },
    { id: 'merdeka118', name: 'Merdeka 118', sub: 'Jalan Hang Jebat', at: [3.1414, 101.7005] },
    { id: 'dataran', name: 'Dataran Merdeka', sub: 'Jalan Raja', at: [3.1478, 101.6935] },
    { id: 'masjidjamek', name: 'Masjid Jamek', sub: 'Jalan Tun Perak', at: [3.1489, 101.6958] },
    { id: 'petaling', name: 'Petaling Street', sub: 'Chinatown', at: [3.1440, 101.6975] },
    { id: 'pavilion', name: 'Pavilion KL', sub: 'Bukit Bintang', at: [3.1489, 101.7133] },
    { id: 'jalanalor', name: 'Jalan Alor', sub: 'Bukit Bintang', at: [3.1457, 101.7087] },
    { id: 'trx', name: 'The Exchange TRX', sub: 'Tun Razak Exchange', at: [3.1422, 101.7185] },
    { id: 'kampungbaru', name: 'Kampung Baru', sub: 'Jalan Raja Muda Musa', at: [3.1640, 101.7065] },
    { id: 'chowkit', name: 'Chow Kit', sub: 'Jalan TAR', at: [3.1655, 101.6980] },
    { id: 'klsentral', name: 'KL Sentral', sub: 'Brickfields', at: [3.1343, 101.6861] }
  ],
  // Vehicle liveries: red & white budget taxis and blue executive ones, Malaysian plates (white on black), red city buses
  vehicles: {
    taxis: [0xc8102e, 0xc8102e, 0xc8102e, 0xc8102e, 0xf2f2ee, 0xf2f2ee, 0x1f4fa3],
    taxiBadge: null,
    taxiLettering: 0xffffff,
    taxiMedallion: false,
    plate: { front: 0x111111, bg: '#111111', ink: '#ffffff', labels: ['WXY 4721', 'VAB 318', 'BQK 5062', 'HWD 842'] },
    playerTaxi: {
      door: { bg: '#c8102e', ink: '#ffffff', emblem: '', title: 'TEKSI', lines: ['KUALA LUMPUR', 'HWD 7948'] },
      plate: { bg: '#111111', ink: '#ffffff', top: '', number: 'HWD 7948', bottom: '' }
    },
    bus: { body: 0xc8202f, stripe: 0xf4f4f0, ribbon: 0x1c4fa0, skirt: 0x1c2026, route: '300', routeBadge: '#1c1c1c', destination: 'KL SENTRAL' },
    labels: { car: 'Teksi', cyclist: 'Cyclist' }
  },
  // No public tree inventory: OpenStreetMap's trees, with its parks & woods filled in (tools/city/osm-trees.mjs)
  trees: {
    source: 'osm',
    credit: '© OpenStreetMap contributors; parks & woods filled in',
    shape: 'evergreen',
    shapes: { raintree: 'raintree', palm: 'palm' }
  },
  landmarks: [],
  // The city around the centre, streamed in tiles of buildings & main roads (Bangsar, Mont Kiara, Setapak, Ampang, Cheras)
  island: { box: [3.07, 101.62, 3.225, 101.785], fetchCell: 0.055, tile: 1500 },
  // No sea around it: the ground carries on past the mapped area (js/city-tiles.js)
  inland: true,
  labels: [
    { name: 'KLCC PARK', at: [3.1553, 101.7146], kind: 2 },
    { name: 'BUKIT NANAS', at: [3.1520, 101.7020], kind: 2 },
    { name: 'SUNGAI KLANG', at: [3.1500, 101.6962], kind: 1 }
  ]
};
