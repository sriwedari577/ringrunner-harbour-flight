// The harbour archipelago: analytic terrain height, the ring course, scattered landmarks.
// Coordinates are metres: x east, z north, y up. Heading 0 = north (runway 36), clockwise.
import { CARGO_TARGET, RUNWAY } from './config.js';
import { cellHash, createRandom } from './random.js';

// Gaussian islands: [centreX, centreZ, peakHeight, radius]
const ISLANDS = [
  [0, 0, 58, 1050], [-1050, 750, 190, 720], [850, 1550, 150, 640],
  [-250, 2900, 215, 900], [1500, -500, 95, 620], [-1500, -1050, 130, 700],
  [1900, 900, 80, 520], [-1900, 2100, 110, 650], [600, -1900, 70, 560],
];

/** Terrain height in metres (negative = seabed). Flattened at runway and cargo pad. */
export function terrainHeight(x, z) {
  let h = -9;
  for (const [cx, cz, peak, r] of ISLANDS) {
    const dx = x - cx, dz = z - cz;
    h += peak * Math.exp(-(dx * dx + dz * dz) / (r * r));
  }
  if (h > 4) h += 7 * Math.sin(x * 0.004 + z * 0.0021) * Math.cos(z * 0.0034 - x * 0.0016);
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

/** Deterministic landmarks: pines, harbour houses, lighthouse, windmills, boats. */
export function buildLandmarks(seed) {
  const rand = createRandom(seed ^ 0x5eed);
  const items = [];
  for (let i = 0; i < 1400 && items.length < 560; i++) {
    const x = (rand() - 0.5) * 7600, z = (rand() - 0.5) * 7600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 125) continue;
    if (Math.abs(x) < 170 && Math.abs(z) < 720) continue;
    if (Math.hypot(x - CARGO_TARGET.x, z - CARGO_TARGET.z) < 200) continue;
    const nearTown = Math.hypot(x - 280, z + 640) < 430 || Math.hypot(x + 720, z - 520) < 390;
    items.push({ kind: nearTown && rand() < 0.65 ? 'house' : 'tree', x, z, y: h, s: 0.8 + rand() * 0.9, hue: rand() });
  }
  items.push({ kind: 'lighthouse', x: -620, z: -780, y: terrainHeight(-620, -780), s: 1, hue: 0 });
  items.push({ kind: 'windmill', x: -880, z: 1150, y: terrainHeight(-880, 1150), s: 1, hue: 0.2 });
  items.push({ kind: 'windmill', x: 980, z: 2050, y: terrainHeight(980, 2050), s: 1, hue: 0.6 });
  items.push({ kind: 'tower', x: 165, z: 520, y: terrainHeight(165, 520), s: 1, hue: 0 });
  for (let i = 0; i < 16; i++) {
    const x = (rand() - 0.5) * 5200, z = (rand() - 0.5) * 5200;
    if (terrainHeight(x, z) < -3) items.push({ kind: 'boat', x, z, y: 0, s: 0.8 + rand(), hue: rand() });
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

/** Terrain cell colour by height: sea, sand, fields, forest, rock, snow. */
export function terrainColour(h, ix, iz) {
  const v = cellHash(ix, iz);
  if (h < 0.5) return v < 0.12 ? '#1b7ba6' : (v < 0.5 ? '#17749e' : '#156d94');
  if (h < 3.5) return '#e8d9a0';
  if (h < 26) return ['#7cb350', '#8fbf4d', '#a8c256', '#6aa844'][Math.floor(v * 4)];
  if (h < 62) return v < 0.5 ? '#4e8f3e' : '#578f42';
  if (h < 118) return v < 0.5 ? '#3d7a44' : '#466f4a';
  if (h < 168) return v < 0.5 ? '#7d7a72' : '#8a8578';
  return '#f2f4f6';
}
