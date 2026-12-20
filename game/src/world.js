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
      if (rand() < 0.10) continue;
      const x = cx + (c - (cols - 1) / 2) * dx + (rand() - 0.5) * 34;
      const z = cz + (r - (rows - 1) / 2) * dz + (rand() - 0.5) * 30;
      const h = terrainHeight(x, z);
      if (h < 3.0) continue;
      items.push({ kind: 'house', x, z, y: h, s: 1.05 + rand() * 1.0, hue: rand() });
    }
  };
  town(345, 720, 7, 4, 62, 54);      // north harbour town, below ring 1 — dense foreground
  town(575, 585, 5, 3, 62, 56);      // east-bay shore houses
  town(400, -770, 7, 4, 64, 58);     // south harbour town, beside final approach
  town(1170, -585, 5, 3, 64, 58);    // cargo-island village
  town(1505, -545, 4, 2, 64, 58);    // east of the cargo target
  // Harbour foreground that reads at a glance: quay piers with containers, portal
  // cranes, gabled warehouses and a church steeple over the north town.
  for (const [x, z, a] of [[300, 940, 0], [255, 875, 0.3], [700, 560, 1.35], [640, 640, 1.1], [420, -1020, 3.14], [345, 955, 0.12]]) {
    items.push({ kind: 'pier', x, z, y: 1.5, s: 1.35, hue: a });
  }
  for (const [x, z, s] of [[315, 905, 1.25], [445, 885, 1.05], [655, 655, 1.0], [445, -985, 1.1]]) {
    items.push({ kind: 'crane', x, z, y: Math.max(2, terrainHeight(x, z)), s, hue: rand() });
  }
  for (const [x, z, s] of [[365, 805, 1.3], [495, 835, 1.1], [245, 765, 1.0], [430, -880, 1.15], [1205, -500, 1.05]]) {
    items.push({ kind: 'warehouse', x, z, y: Math.max(2, terrainHeight(x, z)), s, hue: rand() });
  }
  items.push({ kind: 'church', x: 390, z: 690, y: terrainHeight(390, 690), s: 1.35, hue: 0.4 });
  items.push({ kind: 'church', x: 430, z: -745, y: terrainHeight(430, -745), s: 1.15, hue: 0.7 });
  items.push({ kind: 'lighthouse', x: -620, z: -780, y: terrainHeight(-620, -780), s: 1.35, hue: 0 });
  items.push({ kind: 'lighthouse', x: 640, z: 1020, y: terrainHeight(640, 1020), s: 1.55, hue: 0.5 }); // NE headland, clear of the cover card
  items.push({ kind: 'lighthouse', x: 288, z: 962, y: 2.5, s: 0.95, hue: 0.2 }); // harbour-mouth light
  items.push({ kind: 'windmill', x: -880, z: 1150, y: terrainHeight(-880, 1150), s: 1, hue: 0.2 });
  items.push({ kind: 'windmill', x: 980, z: 2050, y: terrainHeight(980, 2050), s: 1, hue: 0.6 });
  items.push({ kind: 'windmill', x: -520, z: -350, y: terrainHeight(-520, -350), s: 0.9, hue: 0.4 });
  items.push({ kind: 'tower', x: 300, z: -140, y: terrainHeight(300, -140), s: 1.3, hue: 0 }); // east of the hangars, clear of the HUD on final
  items.push({ kind: 'hangar', x: 165, z: -185, y: terrainHeight(165, -185), s: 1.12, hue: 0.2 });
  items.push({ kind: 'hangar', x: 185, z: -320, y: terrainHeight(185, -320), s: 0.98, hue: 0.7 });
  items.push({ kind: 'hangar', x: 195, z: -445, y: terrainHeight(195, -445), s: 0.88, hue: 0.45 });
  // Wind socks: the wind that drifts the cargo, visible at runway and target.
  items.push({ kind: 'windsock', x: 66, z: -395, y: terrainHeight(66, -395), s: 1.15, hue: 0 });
  items.push({ kind: 'windsock', x: CARGO_TARGET.x - 112, z: CARGO_TARGET.z + 58, y: terrainHeight(CARGO_TARGET.x - 112, CARGO_TARGET.z + 58), s: 1.3, hue: 0 });
  // Boats: anchored fleets in the bays the shots look over, plus scattered sea traffic.
  // Every anchored position verified in open water (terrainHeight < -4): the previous
  // list put 7 of 12 boats on dry land, sailboats standing on hillsides in the shots.
  for (const [x, z] of [[-60, 1020], [140, 1180], [40, 980], [880, 520], [940, 300], [860, 120],
    [780, 540], [1320, 2480], [1400, 2640], [1480, 2720], [1500, 300], [760, 620], [1050, 180], [120, 1350], [1480, 2200], [1520, 2560], [1150, 3450], [1350, 3050]]) {
    items.push({ kind: 'boat', x, z, y: 0, s: 1.35 + rand() * 0.6, hue: rand() });
  }
  // Big container ships with wakes: harbour inlet, east bay fleet, south sea lane.
  // All positions verified in open water (terrainHeight < -4).
  for (const [x, z, s] of [[55, 1130, 1.7], [835, 465, 1.6], [960, 265, 1.35], [720, 690, 1.25], [-40, 1280, 1.3], [1450, 2350, 1.45], [1600, 2400, 1.2], [1550, 3200, 1.35]]) {
    items.push({ kind: 'ship', x, z, y: 0, s, hue: rand() });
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
    y: 470 + rand() * 340, s: 115 + rand() * 215, drift: 2 + rand() * 3,
  });
  return clouds;
}

/** Golden-hour terrain colour by height: teal sea, warm sand, olive/gold fields,
 *  deep forest, warm rock, sunlit snow. */
export function terrainColour(h, ix, iz) {
  const v = cellHash(ix, iz);
  if (h < -4) return v < 0.14 ? '#136a8c' : (v < 0.55 ? '#116484' : '#0f5f80');
  if (h < 0.5) return v < 0.5 ? '#2b8fa3' : '#3599a8';           // shallow turquoise fringe, muted
  if (h < 3.5) return v < 0.5 ? '#f2dd9e' : '#e8cf8a';           // warm sand
  if (h < 26) return ['#7fae4e', '#93b455', '#c9b45e', '#6f9f48', '#a8b45c', '#8ba052'][Math.floor(v * 6)]; // fields incl. wheat, muted
  if (h < 62) return v < 0.5 ? '#558f3c' : '#5f9440';
  if (h < 118) return v < 0.5 ? '#33683c' : '#3c7542';
  if (h < 168) return v < 0.5 ? '#8a7a68' : '#97856e';
  return '#fdf3e2';
}
