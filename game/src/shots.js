// Screenshot scenes (?shot=cover|rings|cargo|landing): each poses the real flight state at a
// mission beat — low banking chase over the harbour water toward a big foreground ring,
// the burst moment just after threading ring 3 centre, chase view of the falling crate
// over its target, and short final with runway 36 filling the foreground.
import { PHASE_CARGO, PHASE_LANDING, PHASE_RINGS } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function pose(s, p) { Object.assign(s, p); s.trail = []; s.messageT = 6; }

export function stageShot(name, flight) {
  flight.reset();
  const s = flight.state;
  if (name === 'rings') {
    // Just threaded ring 3 CENTRE (+650): the spent ring bursts huge around the
    // frame edges behind the aircraft, ring 4 lit ahead down the coast, sea and
    // fleet to the right, island shore diagonal below-left.
    pose(s, {
      x: 1172, y: 315, z: 2523, heading: 0.02, pitch: 0.05, bank: -0.44,
      speed: 71, throttle: 0.72, fuel: 79, damage: 14, phase: PHASE_RINGS, ring: 3, ringsHit: 3,
      score: 1830, time: 112, camera: 'chase', gear: false,
      message: 'CENTRE! Ring 3/8, +650 — next gate lit gold',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'cargo') {
    // Chase view: aircraft upper-left, parachute crate falling centre-frame onto
    // the flagged target with its ground shadow, village and sea beyond.
    pose(s, {
      x: 1020, y: 150, z: -360, heading: 1.52, pitch: -0.05, bank: -0.12,
      speed: 56, throttle: 0.5, fuel: 57, damage: 18, phase: PHASE_CARGO, ring: 8, ringsHit: 8,
      score: 4620, time: 284, camera: 'chase', gear: false, cargoReady: false,
      crate: { x: 1240, y: 82, z: -352, vx: 30, vy: -9, vz: 1, landed: false },
      message: 'Cargo away! Wind pushes it east — watch it fall',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'landing') {
    // Short final, low: runway perspective fills the foreground, the 36 numerals
    // whole and clear of the (smaller, offset) aircraft, hangars/tower/windsock
    // large on the right, damage smoke trailing, fuel in the red zone.
    pose(s, {
      x: 8, y: 38, z: -545, heading: -0.02, pitch: -0.04, bank: -0.05,
      speed: 42, throttle: 0.34, fuel: 24, damage: 42, phase: PHASE_LANDING, ring: 8, ringsHit: 8,
      score: 5980, time: 402, camera: 'chase', gear: true, cargoReady: false, cargoDist: 38, cargoScore: 1210,
      crate: { x: 1382, y: 16, z: -338, vx: 0, vy: 0, vz: 0, landed: true },
      message: 'Final for runway 36 — gear down, slow and level, flare over the numbers',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // Cover: low chase over the harbour water, banking left toward the big gold
  // ring framing the upper-left foreground; ship and sailboats under it, cranes,
  // pier, warehouses and both lighthouses layered to the right in sunset haze.
  pose(s, {
    x: -135, y: 100, z: 835, heading: 0.72, pitch: 0.16, bank: -0.38,
    speed: 64, throttle: 0.66, fuel: 100, damage: 0, phase: PHASE_RINGS, ring: 0, ringsHit: 0,
    score: 0, time: 1.2, camera: 'chase', gear: false,
  });
  return { screen: SCREEN_TITLE, best: 0 };
}
