// The harbour archipelago: analytic terrain height, the ring course, scattered landmarks.
// Coordinates are metres: x east, z north, y up. Heading 0 = north (runway 36), clockwise.
import { CARGO_TARGET, RUNWAY } from './config.js';
import { cellHash, createRandom } from './random.js';

// Gaussian islands: [centreX, centreZ, peakHeight, radius]. Radii are tight enough that
// real sea channels separate the islands — coast, bay and harbour water read from the air,
// instead of one flat green landmass. Runway/cargo flattening below is unchanged.
const ISLANDS = [
  [0, -100, 55, 780], [-1050, 750, 190, 560], [850, 1550, 150, 520],
  [-250, 2900, 215, 700], [1500, -500, 95, 500], [-1500, -1050, 130, 540],
  [1900, 900, 80, 420], [-1900, 2100, 110, 520], [600, -1900, 70, 460],
];

/** Terrain height in metres (negative = seabed). Flattened at runway and cargo pad. */
export function terrainHeight(x, z) {
  let h = -9;
  for (const [cx, cz, peak, r] of ISLANDS) {
    const dx = x - cx, dz = z - cz;
    h += peak * Math.exp(-(dx * dx + dz * dz) / (r * r));
  }
  if (h > 4) h += 7 * Math.sin(x * 0.004 + z * 0.0021) * Math.cos(z * 0.0034 - x * 0.0016);
  // Carved harbour bays: the north channel under ring 1 and the east bay, so open
  // water, piers and anchored boats are in frame on the cover and ring shots.
  h -= 21 * Math.exp(-((x - 120) ** 2 + (z - 1460) ** 2) / (560 ** 2));
  h -= 24 * Math.exp(-((x - 980) ** 2 + (z - 380) ** 2) / (520 ** 2));
  const rx = Math.max(0, Math.abs(x - RUNWAY.x) - 90) / 260;
  const rz = Math.max(0, Math.abs(z) - 560) / 320;
  const rt = Math.min(1, Math.max(rx, rz));
  h = 9 * (1 - rt) + h * rt;
  const cd = Math.hypot(x - CARGO_TARGET.x, z - CARGO_TARGET.z);
  const ct = Math.min(1, Math.max(0, (cd - 280) / 260));
  h = 14 * (1 - ct) + h * ct;
  return h;
}
export const groundHeight = (x, z) => Math.max(0, terrainHeight(x, z));

/** The eight gold rings: a climbing circuit out over the peaks and back toward home. */
export const RINGS = [
  { x: 0, y: 185, z: 1050 }, { x: 520, y: 250, z: 1850 },
  { x: 1150, y: 315, z: 2500 }, { x: 650, y: 285, z: 3400 },
  { x: -350, y: 350, z: 3750 }, { x: -1150, y: 275, z: 3050 },
  { x: -1050, y: 215, z: 1950 }, { x: -420, y: 175, z: 950 },
];
{
  let px = 0, pz = -200;
  for (const r of RINGS) { r.heading = Math.atan2(r.x - px, r.z - pz); px = r.x; pz = r.z; }
}

/** Coast roads the renderer drapes over the terrain: harbour town → airfield → south town. */
export const ROADS = [
  [[330, 860], [240, 700], [150, 520], [120, 300], [130, 60], [150, -220], [210, -480], [280, -700], [330, -880]],
  [[330, 860], [520, 820], [680, 760]],
  [[150, 300], [380, 420], [600, 520]],
  [[1150, -620], [1250, -500], [1330, -430]],
];

/** Deterministic landmarks: pines, harbour towns, lighthouses, windmills, boats, piers. */
export function buildLandmarks(seed) {
  const rand = createRandom(seed ^ 0x5eed);
  const items = [];
  for (let i = 0; i < 2200 && items.length < 620; i++) {
    const x = (rand() - 0.5) * 7600, z = (rand() - 0.5) * 7600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 125) continue;
    if (Math.abs(x) < 170 && Math.abs(z) < 720) continue;
    if (Math.abs(x) < 270 && z < -380 && z > -1350) continue;  // keep final approach clear
    if (Math.hypot(x - CARGO_TARGET.x, z - CARGO_TARGET.z) < 220) continue;
    const nearTown = Math.hypot(x - 300, z - 760) < 340 || Math.hypot(x - 395, z + 760) < 330
      || Math.hypot(x - 1180, z + 560) < 300;
    items.push({ kind: nearTown && rand() < 0.7 ? 'house' : 'tree', x, z, y: h, s: 0.8 + rand() * 0.9, hue: rand() });
  }
  // Explicit harbour towns so the cover/landing scenes always read as a harbour:
  // rows of houses along the north shore (under ring 1) and the south shore (on final),
  // plus a village on the cargo island. Deterministic jitter from the same seeded RNG.
  const town = (cx, cz, cols, rows, dx, dz) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (rand() < 0.18) continue;
      const x = cx + (c - (cols - 1) / 2) * dx + (rand() - 0.5) * 26;
      const z = cz + (r - (rows - 1) / 2) * dz + (rand() - 0.5) * 26;
      const h = terrainHeight(x, z);
      if (h < 3.5) continue;
      items.push({ kind: 'house', x, z, y: h, s: 1.05 + rand() * 0.55, hue: rand() });
    }
  };
  town(330, 715, 6, 3, 74, 62);      // north harbour town, below ring 1
  town(600, 600, 4, 2, 72, 64);      // east-bay shore houses
  town(395, -760, 6, 3, 76, 68);     // south harbour town, beside final approach
  town(1170, -580, 4, 2, 74, 66);    // cargo-island village
  // Piers reaching into the water + a harbour crane: the "harbour" silhouette.
  for (const [x, z, a] of [[300, 940, 0], [260, 860, 0.3], [700, 560, 1.35], [640, 640, 1.1], [420, -1020, 3.14]]) {
    items.push({ kind: 'pier', x, z, y: 1.5, s: 1, hue: a });
  }
  items.push({ kind: 'lighthouse', x: -620, z: -780, y: terrainHeight(-620, -780), s: 1, hue: 0 });
  items.push({ kind: 'lighthouse', x: 720, z: 980, y: terrainHeight(720, 980), s: 0.92, hue: 0.5 });
  items.push({ kind: 'windmill', x: -880, z: 1150, y: terrainHeight(-880, 1150), s: 1, hue: 0.2 });
  items.push({ kind: 'windmill', x: 980, z: 2050, y: terrainHeight(980, 2050), s: 1, hue: 0.6 });
  items.push({ kind: 'windmill', x: -520, z: -350, y: terrainHeight(-520, -350), s: 0.9, hue: 0.4 });
  items.push({ kind: 'tower', x: 235, z: 345, y: terrainHeight(235, 345), s: 1, hue: 0 });
  items.push({ kind: 'hangar', x: 150, z: -180, y: terrainHeight(150, -180), s: 1, hue: 0.2 });
  items.push({ kind: 'hangar', x: 165, z: -300, y: terrainHeight(165, -300), s: 0.85, hue: 0.7 });
  // Wind socks: the wind that drifts the cargo, visible at runway and target.
  items.push({ kind: 'windsock', x: 62, z: -400, y: terrainHeight(62, -400), s: 1, hue: 0 });
  items.push({ kind: 'windsock', x: CARGO_TARGET.x - 120, z: CARGO_TARGET.z + 70, y: terrainHeight(CARGO_TARGET.x - 120, CARGO_TARGET.z + 70), s: 1, hue: 0 });
  // Boats: anchored fleets in the bays the shots look over, plus scattered sea traffic.
  // Every anchored position verified in open water (terrainHeight < -4): the previous
  // list put 7 of 12 boats on dry land, sailboats standing on hillsides in the shots.
  for (const [x, z] of [[-60, 1020], [140, 1180], [40, 980], [880, 520], [940, 300], [860, 120],
    [780, 540], [1320, 2480], [1400, 2640], [1480, 2720], [1500, 300], [1300, -1500]]) {
    items.push({ kind: 'boat', x, z, y: 0, s: 1.05 + rand() * 0.5, hue: rand() });
  }
  for (let i = 0, placed = 0; i < 260 && placed < 22; i++) {
    const x = (rand() - 0.5) * 7200, z = (rand() - 0.5) * 7200;
    if (terrainHeight(x, z) < -2.5) { items.push({ kind: 'boat', x, z, y: 0, s: 0.85 + rand(), hue: rand() }); placed++; }
  }
  return items;
}

/** Puffy clouds drifting with the wind (billboards in the renderer). */
export function buildClouds(seed) {
  const rand = createRandom(seed ^ 0xc10d);
  const clouds = [];
  for (let i = 0; i < 46; i++) clouds.push({
    x: (rand() - 0.5) * 9000, z: (rand() - 0.5) * 9000,
    y: 440 + rand() * 320, s: 130 + rand() * 240, drift: 2 + rand() * 3,
  });
  return clouds;
}

/** Terrain cell colour by height: deep/shallow sea, sand, patchwork fields, forest, rock, snow. */
export function terrainColour(h, ix, iz) {
  const v = cellHash(ix, iz);
  if (h < -4) return v < 0.14 ? '#18779f' : (v < 0.55 ? '#17749e' : '#16719a');
  if (h < 0.5) return v < 0.5 ? '#2b9db8' : '#35a8c2';           // shallow turquoise fringe
  if (h < 3.5) return v < 0.5 ? '#ecd9a0' : '#e2cd8e';           // sand
  if (h < 26) return ['#7cb350', '#97c24e', '#c9bd5e', '#6aa844', '#a8c256', '#8a9a4a'][Math.floor(v * 6)]; // fields incl. wheat
  if (h < 62) return v < 0.5 ? '#4e8f3e' : '#578f42';
  if (h < 118) return v < 0.5 ? '#356e3e' : '#3f7a44';
  if (h < 168) return v < 0.5 ? '#7d7a72' : '#8a8578';
  return '#f2f4f6';
}
