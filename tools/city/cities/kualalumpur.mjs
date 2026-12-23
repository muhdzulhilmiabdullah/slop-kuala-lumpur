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
    { id: 'samad', name: 'Bangunan Sultan Abdul Samad', sub: 'Jalan Raja', at: [3.1486, 101.6943] },
    { id: 'negara', name: 'Masjid Negara', sub: 'Jalan Perdana', at: [3.1417, 101.6917] },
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
  // Shophouse rows with five-foot ways & shuttered fronts (js/shophouses.js); domes & minarets on the mapped mosques
  // (js/kl-landmarks.js)
  shophouseFronts: true,
  mosques: true,
  // Landmarks modelled on their mapped outlines (js/kl-landmarks.js) instead of standing as plain walls: way ids, and
  // relations as 'r<id>'
  landmarks: [
    { id: 'jamek', name: 'Masjid Jamek', shapes: true, hide: [581467267, 581467268, 581467269, 581467270, 581467271, 581467272, 581467273, 581467274] },
    { id: 'samad', name: 'Bangunan Sultan Abdul Samad', shapes: true, hide: [
      801337963, 23768010, 629004713, 629006669, 629004708, 629006261, 'r8755485', 'r8751727', 628749436, 'r8752587', 628817565,
      628733684, 628733685, 628733686, 628749442, 628749756, 628817557, 628817558, 628817559, 628817560, 628817561, 628817562,
      629004710, 629004711, 629004712, 629007359, 629007360, 629007361, 629185453, 629185454, 629185737, 629185809,
      'r8751728', 'r8751734', 'r8752585', 'r8752586'] },
    { id: 'negara', name: 'Masjid Negara', shapes: true, hide: [585264338, 122007489, 585264342, 585264343, 585264344, 'r16545812'] },
    // (js/kl-towers.js)
    { id: 'petronas', name: 'Petronas Twin Towers', shapes: true, hide: [279944536, 137331256, 137396362, 137396365, 137331255, 137396360, 137331252, 137396348,
      137331265, 137396383, 137331253, 137396351, 137331264, 137396381, 137331258, 137396367, 137331263, 137396374, 137331259, 137396379, 137331260, 137396371,
      137331262, 137396372, 137331261, 137396373] },
    { id: 'kltower', name: 'KL Tower', shapes: true, hide: [589740576, 589740577, 546501416, 622004755, 622004756, 546282149, 546282148, 546282150, 546501415, 623782881, 546501414, 546501418] },
    { id: 'merdeka118', name: 'Merdeka 118', shapes: true, hide: [629116776, 471963796, 629114913, 629114914, 629126589, 630111262, 629126767, 629746150, 629116778, 645604854] },
    { id: 'exchange106', name: 'The Exchange 106', shapes: true, hide: [503451214] },
    { id: 'dayabumi', name: 'Menara Dayabumi', shapes: true, hide: [131640851] },
    { id: 'maybank', name: 'Menara Maybank', shapes: true, hide: [784981167, 625498773, 625498775, 625498776, 625724337, 585291290, 625734761, 585291288] },
    { id: 'station', name: 'Old railway station', shapes: true, hide: [624207709, 624207710, 624207708] },
    { id: 'ktmhq', name: 'KTM headquarters', shapes: true, hide: [899613220, 588258670, 624030132, 624032615, 624032619, 624034535, 244562545, 588258662, 588258665, 588258666,
      588258667, 588258668, 588258669, 588258671, 588258672, 623959699, 623959700, 623959701, 623959702, 624032616, 624032617, 624032618, 624033881] },
    { id: 'tekstil', name: 'Muzium Tekstil Negara', shapes: true, hide: [24577143, 585291300, 628462559, 628470530] },
    { id: 'museum', name: 'Muzium Negara', shapes: true, hide: [323394984, 773020139] },
    { id: 'theanhou', name: 'Thean Hou Temple', shapes: true, hide: [453802547] }
  ],
  // The city around the centre, streamed in tiles of buildings & main roads (Bangsar, Mont Kiara, Setapak, Ampang, Cheras)
  island: { box: [3.07, 101.62, 3.225, 101.785], fetchCell: 0.055, tile: 1500 },
  // The rail lines in service (tools/city/mrt.mjs, js/mrt.js; `ref`: their route relations' ref; `codes`: their stations'
  // prefix). `cars` & `carLength` (m) are the ridden train's, whose cabin needs cars of 18 m or more; top: m/s
  rail: {
    lines: [
      { id: 'KJL', ref: 'KJ', code: 'KJ', name: 'Kelana Jaya Line', colour: '#e0115f', kind: 'lrt', driverless: true, cars: 4, carLength: 18, top: 22.2, headway: 180 },
      { id: 'AGL', ref: 'AG', code: 'AG', name: 'Ampang Line', colour: '#fe8e10', kind: 'lrt', driverless: false, cars: 6, carLength: 18, top: 19.4, headway: 420, shares: 'sentul' },
      { id: 'SPL', ref: 'SP', code: 'SP', name: 'Sri Petaling Line', colour: '#8a1a2b', kind: 'lrt', driverless: false, cars: 6, carLength: 18, top: 19.4, headway: 420, shares: 'sentul' },
      { id: 'KGL', ref: '9', code: 'KG', name: 'Kajang Line', colour: '#008000', kind: 'mrt', driverless: true, cars: 4, carLength: 23, top: 25, headway: 300 },
      { id: 'PYL', ref: '12', code: 'PY', name: 'Putrajaya Line', colour: '#e8b800', kind: 'mrt', driverless: true, cars: 4, carLength: 23, top: 25, headway: 330 },
      { id: 'MRL', ref: 'MR', code: 'MR', name: 'KL Monorail', colour: '#7dba00', kind: 'monorail', driverless: false, cars: 2, carLength: 21, top: 16.7, headway: 300 }
    ],
    // Stations of two names joined by a walkway: a change of line on foot
    links: [['KL Sentral', 'Muzium Negara'], ['Plaza Rakyat', 'Merdeka'], ['Dang Wangi', 'Bukit Nanas']],
    credit: 'LRT, MRT & monorail lines, stations and exits © OpenStreetMap contributors (ODbL)'
  },
  // No sea around it: the ground carries on past the mapped area (js/city-tiles.js)
  inland: true,
  labels: [
    { name: 'KLCC PARK', at: [3.1553, 101.7146], kind: 2 },
    { name: 'BUKIT NANAS', at: [3.1520, 101.7020], kind: 2 },
    { name: 'SUNGAI KLANG', at: [3.1500, 101.6962], kind: 1 }
  ]
};
