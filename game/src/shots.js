// Screenshot scenes (?shot=cover|rings|cargo|landing): each poses the real flight state at a
// mission beat — poster cover over the harbour, banking down the ring course with the coast
// and fleet below, cockpit cargo run close over the target, final approach to runway 36.
import { PHASE_CARGO, PHASE_LANDING, PHASE_RINGS } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function pose(s, p) { Object.assign(s, p); s.trail = []; s.messageT = 6; }

export function stageShot(name, flight) {
  flight.reset();
  const s = flight.state;
  if (name === 'rings') {
    // Down the coast toward ring 3: island shore diagonal below-left, open sea
    // and the NE fleet right (clear of the minimap), ring 4 visible down-course.
    pose(s, {
      x: 760, y: 290, z: 1980, heading: 0.55, pitch: 0.05, bank: 0.34,
      speed: 71, throttle: 0.72, fuel: 81, damage: 14, phase: PHASE_RINGS, ring: 2, ringsHit: 2,
      score: 1180, time: 96, camera: 'chase', gear: false,
      message: 'Clean! Ring 2/8, +590 — next gate lit gold',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'cargo') {
    // Close over the target: crate and parachute large centre-frame, flagged
    // bullseye filling the foreground, windsock streaming east beside it.
    pose(s, {
      x: 1060, y: 98, z: -345, heading: 1.54, pitch: -0.05, bank: -0.12,
      speed: 56, throttle: 0.5, fuel: 57, damage: 18, phase: PHASE_CARGO, ring: 8, ringsHit: 8,
      score: 4620, time: 284, camera: 'cockpit', gear: false, cargoReady: false,
      crate: { x: 1215, y: 72, z: -348, vx: 30, vy: -9, vz: 1, landed: false },
      message: 'Cargo away! Wind pushes it east — watch it fall',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'landing') {
    // Short final: runway perspective long in frame, hangars/tower right,
    // damage smoke trailing, fuel in the red zone.
    pose(s, {
      x: 14, y: 54, z: -735, heading: -0.02, pitch: -0.04, bank: -0.05,
      speed: 42, throttle: 0.34, fuel: 24, damage: 42, phase: PHASE_LANDING, ring: 8, ringsHit: 8,
      score: 5980, time: 402, camera: 'chase', gear: true, cargoReady: false, cargoDist: 38, cargoScore: 1210,
      crate: { x: 1382, y: 16, z: -338, vx: 0, vy: 0, vz: 0, landed: true },
      message: 'Final for runway 36 — gear down, slow and level, flare over the numbers',
    });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // Cover: poster title over the harbour approach to ring 1 — dense town, cranes,
  // warehouses, container ship and harbour light in the foreground, ring ahead.
  pose(s, {
    x: -140, y: 168, z: 470, heading: 0.48, pitch: 0.02, bank: 0.14,
    speed: 64, throttle: 0.66, fuel: 100, damage: 0, phase: PHASE_RINGS, ring: 0, ringsHit: 0,
    score: 0, time: 1.2, camera: 'chase', gear: false,
  });
  return { screen: SCREEN_TITLE, best: 0 };
}
