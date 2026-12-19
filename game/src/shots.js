// Screenshot scenes (?shot=cover|rings|cargo|landing): each poses the real flight state at a
// mission beat — poster cover, banking through the ring course, cockpit cargo run, final approach.
import { PHASE_CARGO, PHASE_LANDING, PHASE_RINGS } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function pose(s, p) { Object.assign(s, p); s.trail = []; s.messageT = 6; }

export function stageShot(name, flight) {
  flight.reset();
  const s = flight.state;
  if (name === 'rings') {
    pose(s, {
      x: 800, y: 302, z: 2080, heading: 0.69, pitch: 0.05, bank: 0.55,
      speed: 71, throttle: 0.74, fuel: 81, damage: 14, phase: PHASE_RINGS, ring: 2, ringsHit: 2,
      score: 1180, time: 96, camera: 'chase', gear: false,
      message: 'Clean! Ring 2/8, +590 — next gate lit gold',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'cargo') {
    pose(s, {
      x: 960, y: 138, z: -345, heading: 1.54, pitch: -0.03, bank: -0.14,
      speed: 56, throttle: 0.5, fuel: 57, damage: 18, phase: PHASE_CARGO, ring: 8, ringsHit: 8,
      score: 4620, time: 284, camera: 'cockpit', gear: false, cargoReady: false,
      crate: { x: 1165, y: 102, z: -348, vx: 30, vy: -9, vz: 1, landed: false },
      message: 'Cargo away! Wind pushes it east — watch it fall',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'landing') {
    pose(s, {
      x: 18, y: 64, z: -880, heading: -0.02, pitch: -0.04, bank: -0.05,
      speed: 42, throttle: 0.34, fuel: 24, damage: 42, phase: PHASE_LANDING, ring: 8, ringsHit: 8,
      score: 5980, time: 402, camera: 'chase', gear: true, cargoReady: false, cargoDist: 38, cargoScore: 1210,
      crate: { x: 1382, y: 16, z: -338, vx: 0, vy: 0, vz: 0, landed: true },
      message: 'Final for runway 36 — gear down, slow and level, flare over the numbers',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // cover: poster title over the approach to ring 1 — north harbour town, piers and
  // boats in the channel below, east bay to the right, snowcapped west peak to the left
  pose(s, {
    x: -190, y: 186, z: 330, heading: 0.38, pitch: 0.02, bank: 0.26,
    speed: 64, throttle: 0.66, fuel: 100, damage: 0, phase: PHASE_RINGS, ring: 0, ringsHit: 0,
    score: 0, time: 1.2, camera: 'chase', gear: false,
  });
  return { screen: SCREEN_TITLE, best: 0 };
}
