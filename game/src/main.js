// Boot + main loop: fixed-step flight simulation, screens (title/play/paused/over),
// action handling (drop/gear/camera/restart/mute), audio bed, ?shot= screenshot scenes.
import { BEST_KEY, STEP } from './config.js';
import { createAudio } from './audio.js';
import {
  EV_CARGO, EV_CLIP, EV_CRASH, EV_DROP, EV_RING, EV_STALL, EV_WARN, EV_WIN, createFlight,
} from './flight.js';
import {
  ACT_CAMERA, ACT_CONFIRM, ACT_DROP, ACT_GEAR, ACT_MUTE, ACT_PAUSE, ACT_RESTART, createInput,
} from './input.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261219;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const flight = createFlight(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();
window.__flight = flight; // headless playtest hook (state inspection only)

function readBest() { try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { return 0; } }
function saveBest(v) { try { window.localStorage.setItem(BEST_KEY, String(v)); } catch { /* storage off */ } }

if (shot) {
  const scene = stageShot(shot, flight);
  let painted = 0;
  const paint = () => {
    renderer.draw(flight.state, scene.screen, scene.best, flight.objective());
    if (++painted < 3) requestAnimationFrame(paint); else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), accumulator = 0, last = performance.now();
  const announce = (m) => { status.textContent = m; };
  function startGame() {
    flight.reset(); accumulator = 0; screen = SCREEN_PLAY; audio.unlock();
    announce('Flying. Thread ring 1 of 8.');
  }
  function endGame() {
    screen = SCREEN_OVER;
    if (flight.state.score > best) { best = flight.state.score; saveBest(best); }
    announce(flight.state.verdict);
  }
  function react(events) {
    const s = flight.state;
    if (events & EV_RING) { audio.ring(s.lastRingQuality === 'CENTRE!'); announce(s.message); }
    if (events & EV_CLIP) audio.clip();
    if (events & EV_DROP) audio.drop();
    if (events & EV_CARGO) { audio.cargo(); announce(s.message); }
    if (events & (EV_WARN | EV_STALL)) audio.warn();
    if (events & EV_WIN) audio.win();
    if (events & EV_CRASH) audio.crash();
    if ((events & (EV_WIN | EV_CRASH)) && screen === SCREEN_PLAY) endGame();
  }
  function handleActions() {
    const a = input.takeActions(), s = flight.state;
    if (!a) return;
    audio.unlock();
    if (a & ACT_MUTE) { audio.setMuted(!audio.muted); flight.say(audio.muted ? 'Sound off (M)' : 'Sound on (M)', 2); }
    if (screen === SCREEN_TITLE && (a & ACT_CONFIRM)) return startGame();
    if (screen === SCREEN_OVER && (a & (ACT_CONFIRM | ACT_RESTART))) return startGame();
    if (a & ACT_PAUSE && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; return; }
    if ((a & (ACT_PAUSE | ACT_CONFIRM)) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; return; }
    if (screen !== SCREEN_PLAY) return;
    if (a & ACT_RESTART) return startGame();
    if (a & ACT_CAMERA) { s.camera = s.camera === 'chase' ? 'cockpit' : 'chase'; flight.say(s.camera === 'cockpit' ? 'Cockpit view — fly the gauges' : 'Chase view', 2); }
    if (a & ACT_GEAR) { s.gear = !s.gear; audio.gear(); flight.say(s.gear ? 'Gear DOWN — drag up, ready to land' : 'Gear UP — cleaner, faster', 2.5); }
    if (a & ACT_DROP) react(flight.dropCargo());
  }
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, 0.25); last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // Attract mode: gentle autopilot toward ring 1 behind the poster.
      const s = flight.state;
      const bearing = Math.atan2(0 - s.x, 1050 - s.z);
      let rel = bearing - s.heading;
      while (rel > Math.PI) rel -= Math.PI * 2; while (rel < -Math.PI) rel += Math.PI * 2;
      while (accumulator >= STEP) {
        flight.step(STEP, { pitch: s.y < 185 ? 0.25 : -0.1, bank: Math.max(-0.6, Math.min(0.6, rel * 1.4)), throttle: 0, brake: false }, true);
        if (s.z > 700) flight.reset();
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        react(flight.step(STEP, input.controls()));
        accumulator -= STEP;
      }
    } else accumulator = 0;
    audio.update(flight.state.throttle, flight.state.speed, screen === SCREEN_PLAY);
    renderer.draw(flight.state, screen, best, flight.objective());
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
  });
  announce('Ringrunner Harbour. Press Enter or click to fly.');
  requestAnimationFrame(frame);
}
