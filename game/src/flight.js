// Flight model + mission rules. Pure state, no drawing: throttle/turn discipline, stall,
// overspeed, fuel burn, ring threading, cargo drop with wind, gear-up/gear-down landing.
import {
  CARGO_TARGET, FUEL_START, MAX_SPEED, OVERSPEED, PHASE_CARGO, PHASE_DONE,
  PHASE_LANDING, PHASE_RINGS, RING_COUNT, RING_RADIUS, RUNWAY, STALL_SPEED, WIND, WORLD_RADIUS,
} from './config.js';
import { angleWrap, clamp } from './random.js';
import { RINGS, buildClouds, buildLandmarks, groundHeight, terrainHeight } from './world.js';

export const EV_RING = 1, EV_CLIP = 2, EV_DROP = 4, EV_CARGO = 8, EV_WARN = 16,
  EV_CRASH = 32, EV_WIN = 64, EV_PHASE = 128, EV_STALL = 256;

export function createFlight(seed) {
  const state = {};
  function reset() {
    Object.assign(state, {
      // Airborne on final for ring 1, runway falling away behind: poster start, no dead takeoff.
      x: 0, y: 172, z: -260, heading: 0, pitch: 0.02, bank: 0,
      speed: 62, throttle: 0.62, fuel: FUEL_START, damage: 0,
      phase: PHASE_RINGS, ring: 0, ringsHit: 0, score: 0, time: 0,
      gear: false, cargoReady: true, crate: null, cargoScore: 0, cargoDist: -1,
      message: 'Thread ring 1 of 8 — centre hits score most', messageT: 5,
      stalled: false, over: false, won: false, landed: false, shake: 0,
      camera: 'chase', trail: [], lastRingQuality: '', verdict: '',
      landmarks: buildLandmarks(seed), clouds: buildClouds(seed),
    });
    return state;
  }
  reset();

  function say(msg, t = 4) { state.message = msg; state.messageT = t; }
  function hurt(amount, why) {
    state.damage = clamp(state.damage + amount, 0, 100);
    state.shake = Math.max(state.shake, 0.7);
    if (why) say(why, 3.5);
    if (state.damage >= 100 && !state.over) finish(false, 'Airframe gave up — too much damage');
  }
  function finish(won, verdict) {
    state.over = true; state.won = won; state.verdict = verdict; state.phase = PHASE_DONE;
    if (won) state.score += Math.round(state.fuel) * 12 + Math.max(0, 100 - state.damage) * 8;
  }

  /** Current objective point for HUD arrow / minimap. */
  function objective() {
    if (state.phase === PHASE_RINGS) { const r = RINGS[state.ring]; return { x: r.x, y: r.y, z: r.z, label: `RING ${state.ring + 1}` }; }
    if (state.phase === PHASE_CARGO) return { x: CARGO_TARGET.x, y: 20, z: CARGO_TARGET.z, label: 'CARGO TARGET' };
    return { x: RUNWAY.x, y: 12, z: -430, label: 'RUNWAY 36' };
  }

  function dropCargo() {
    if (state.phase !== PHASE_CARGO || !state.cargoReady || state.over) return 0;
    state.cargoReady = false;
    const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
    state.crate = {
      x: state.x, y: state.y - 4, z: state.z,
      vx: fx * state.speed * 0.92, vy: Math.sin(state.pitch) * state.speed - 2, vz: fz * state.speed * 0.92,
      landed: false,
    };
    say('Cargo away! Wind pushes it east — watch it fall', 4);
    return EV_DROP;
  }

  function stepCrate(dt) {
    const c = state.crate;
    if (!c || c.landed) return 0;
    c.vy += (-9 - c.vy) * Math.min(1, 1.1 * dt);        // parachute crate: terminal sink ~9 m/s, readable fall
    c.vx += (WIND.x - c.vx) * 0.55 * dt;
    c.vz += (WIND.z - c.vz) * 0.55 * dt;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const g = groundHeight(c.x, c.z) + 2;
    if (c.y > g) return 0;
    c.y = g; c.landed = true;
    const d = Math.hypot(c.x - CARGO_TARGET.x, c.z - CARGO_TARGET.z);
    state.cargoDist = Math.round(d);
    state.cargoScore = d <= CARGO_TARGET.radius ? Math.round(1500 * (1 - d / (CARGO_TARGET.radius * 1.6))) : Math.max(0, Math.round(500 - d));
    state.score += state.cargoScore;
    state.phase = PHASE_LANDING;
    say(d <= CARGO_TARGET.radius
      ? `Bullseye country! Cargo ${state.cargoDist} m out, +${state.cargoScore}. Now land on runway 36 (G = gear)`
      : `Cargo landed ${state.cargoDist} m from the target, +${state.cargoScore}. Bring her home to runway 36 (G = gear)`, 6);
    return EV_CARGO | EV_PHASE;
  }

  function checkRing(prevX, prevY, prevZ) {
    if (state.phase !== PHASE_RINGS) return 0;
    const r = RINGS[state.ring];
    // Signed distance to the ring plane along its facing; a sign change = we crossed it.
    const nx = Math.sin(r.heading), nz = Math.cos(r.heading);
    const before = (prevX - r.x) * nx + (prevZ - r.z) * nz;
    const after = (state.x - r.x) * nx + (state.z - r.z) * nz;
    if (!((before < 0 && after >= 0) || (before > 0 && after <= 0))) return 0; // either direction counts
    const t = before / (before - after);
    const cx = prevX + (state.x - prevX) * t, cy = prevY + (state.y - prevY) * t, cz = prevZ + (state.z - prevZ) * t;
    const off = Math.hypot(cx - r.x, cy - r.y, cz - r.z);
    if (off <= RING_RADIUS) {
      const quality = off < 13 ? 'CENTRE!' : off < 28 ? 'Clean' : 'Threaded';
      const pts = Math.round(500 * (1 - off / (RING_RADIUS * 1.7))) + 150;
      state.score += pts; state.ringsHit += 1; state.lastRingQuality = quality;
      state.ring += 1;
      if (state.ring >= RING_COUNT) {
        state.phase = PHASE_CARGO;
        say(`All 8 rings! +${pts}. Cargo run: line up on the harbour target, SPACE to drop`, 6);
        return EV_RING | EV_PHASE;
      }
      say(`${quality} Ring ${state.ringsHit}/8, +${pts} — next gate lit gold`, 3.5);
      return EV_RING;
    }
    if (off <= RING_RADIUS + 14) { hurt(9, 'Clipped the ring frame! Hull +9% damage'); return EV_CLIP; }
    say('Missed the gate — circle back, it stays lit', 3.5);
    return EV_WARN;
  }

  function checkGround(dt) {
    const g = groundHeight(state.x, state.z);
    if (state.y > g + 3) return 0;
    const sink = -Math.sin(state.pitch) * state.speed;
    const onRunway = Math.abs(state.x - RUNWAY.x) <= RUNWAY.halfWidth && state.z >= RUNWAY.z0 && state.z <= RUNWAY.z1;
    const aligned = Math.abs(angleWrap(state.heading)) < 0.36;
    if (state.phase === PHASE_LANDING && onRunway && aligned && state.gear && state.speed < 58 && sink < 7) {
      state.y = g + 3; state.landed = true;
      const smooth = sink < 3 ? 'Greased it!' : 'Firm but fair.';
      finish(true, `${smooth} Landed on runway 36 with ${Math.round(state.fuel)}% fuel to spare`);
      return EV_WIN;
    }
    if (onRunway && state.gear && state.speed < 62 && sink < 8 && state.phase !== PHASE_LANDING) {
      // Early touchdown: bounce back into the air with a warning, mission not complete yet.
      state.y = g + 26; state.pitch = 0.18; hurt(6, 'Touched down early — finish the mission first!');
      return EV_WARN;
    }
    const why = !state.gear && onRunway ? 'Belly landing! Gear (G) was still up'
      : state.speed >= 58 && onRunway ? 'Too fast at touchdown — throttle back, brake (B)'
      : sink >= 7 && onRunway ? 'Slammed in — flare gently before the wheels touch'
      : terrainHeight(state.x, state.z) < 0.5 ? 'Ditched in the harbour — land on runway 36'
      : 'Flew into the terrain';
    finish(false, why);
    return EV_CRASH;
  }

  /** Advance one fixed step. controls: {pitch,bank,throttle,brake} each -1..1 / boolean. */
  function step(dt, controls, harmless = false) {
    let events = 0;
    state.time += dt;
    if (state.messageT > 0) state.messageT -= dt;
    state.shake = Math.max(0, state.shake - dt * 1.6);
    for (const c of state.clouds) { c.x += c.drift * dt; if (c.x > 4800) c.x = -4800; }
    if (state.over) { state.speed = Math.max(0, state.speed - 14 * dt); return events; }

    // --- controls: bank turns the aircraft, pitch trades speed for height ---
    const targetBank = clamp(controls.bank, -1, 1) * 1.05;
    state.bank += (targetBank - state.bank) * Math.min(1, dt * 3.2);
    state.pitch = clamp(state.pitch + controls.pitch * dt * 0.85, -0.62, 0.55);
    if (controls.pitch === 0) state.pitch += (0.015 - state.pitch) * dt * 0.55; // gentle self-level
    state.heading = angleWrap(state.heading + Math.sin(state.bank) * dt * (46 / Math.max(30, state.speed)) * 1.55);
    if (controls.throttle !== 0) state.throttle = clamp(state.throttle + controls.throttle * dt * 0.55, 0, 1);

    // --- energy: engine vs drag vs gravity along the flight path ---
    const engine = state.fuel > 0 ? state.throttle * 26 : 0;
    const drag = 0.0021 * state.speed * state.speed + (state.gear ? 2.6 : 0) + (controls.brake ? 9 : 0)
      + Math.abs(Math.sin(state.bank)) * 2.2;
    state.speed = clamp(state.speed + (engine - drag - Math.sin(state.pitch) * 21) * dt, 8, MAX_SPEED);
    if (!harmless) state.fuel = Math.max(0, state.fuel - dt * (0.16 + state.throttle * state.throttle * 0.62));

    const wasStalled = state.stalled;
    state.stalled = state.speed < STALL_SPEED;
    if (state.stalled) {
      state.pitch = clamp(state.pitch - dt * 0.9, -0.62, 0.55);   // nose drops: dive to recover
      if (!wasStalled && !harmless) { say('STALL! Nose down, throttle up — regain speed', 3); events |= EV_STALL; }
    }
    if (state.speed > OVERSPEED && !harmless) {
      state.shake = Math.max(state.shake, 0.45);
      hurt(dt * 3.2, null);
      if (Math.floor(state.time * 2) !== Math.floor((state.time - dt) * 2)) say('OVERSPEED — airframe shaking apart, throttle back!', 2);
      events |= EV_WARN;
    }
    if (state.fuel <= 0 && !harmless && Math.floor(state.time) !== Math.floor(state.time - dt))
      say('Fuel empty — glide her home, every metre counts', 2.5);

    const prevX = state.x, prevY = state.y, prevZ = state.z;
    const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
    const horiz = Math.cos(state.pitch) * state.speed;
    state.x += (fx * horiz + WIND.x * 0.25) * dt;
    state.z += (fz * horiz + WIND.z * 0.25) * dt;
    state.y += Math.sin(state.pitch) * state.speed * dt;
    state.y = Math.min(state.y, 950);

    // Soft world edge: warn, then the harbour breeze turns you home.
    const distHome = Math.hypot(state.x, state.z);
    if (distHome > WORLD_RADIUS) {
      const home = Math.atan2(-state.x, -state.z);
      state.heading += angleWrap(home - state.heading) * dt * 0.8;
      if (!harmless) say('Edge of the chart — turning back to the harbour', 2.5);
    }
    state.trail.push({ x: state.x, z: state.z });
    if (state.trail.length > 240) state.trail.shift();

    if (!harmless) {
      events |= checkRing(prevX, prevY, prevZ);
      events |= stepCrate(dt);
      events |= checkGround(dt);
    }
    return events;
  }

  return { state, reset, step, dropCargo, objective, say };
}
