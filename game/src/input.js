// Keyboard + mouse flight controls. Held keys/mouse give pitch, bank, throttle; one-shot
// presses (drop, gear, camera, pause, restart, mute, confirm) queue as action flags.
import { clamp } from './random.js';

export const ACT_CONFIRM = 1, ACT_PAUSE = 2, ACT_DROP = 4, ACT_GEAR = 8,
  ACT_CAMERA = 16, ACT_RESTART = 32, ACT_MUTE = 64;

export function createInput(canvas) {
  const held = new Set();
  let actions = 0, mouseX = 0, mouseY = 0, mouseActive = false;
  const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyB', 'KeyG', 'KeyC', 'KeyP', 'KeyR', 'KeyM', 'Enter', 'Escape']);
  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Space') actions |= ACT_DROP | ACT_CONFIRM;
      if (e.code === 'Enter') actions |= ACT_CONFIRM;
      if (e.code === 'KeyP' || e.code === 'Escape') actions |= ACT_PAUSE;
      if (e.code === 'KeyG') actions |= ACT_GEAR;
      if (e.code === 'KeyC') actions |= ACT_CAMERA;
      if (e.code === 'KeyR') actions |= ACT_RESTART;
      if (e.code === 'KeyM') actions |= ACT_MUTE;
    }
    held.add(e.code);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointermove', (e) => {
    mouseX = clamp((e.clientX / window.innerWidth - 0.5) * 2.4, -1, 1);
    mouseY = clamp((0.5 - e.clientY / window.innerHeight) * 2.2, -1, 1);
    mouseActive = true;
  });
  canvas.addEventListener('pointerdown', () => { actions |= ACT_CONFIRM; });
  canvas.addEventListener('wheel', (e) => { wheelSteps = (e.deltaY < 0 ? 1 : -1) * 18; }, { passive: true });
  let wheelSteps = 0;

  return {
    /** Continuous controls for one step: pitch/bank/throttle in -1..1, brake boolean. */
    controls() {
      let pitch = (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0);
      let bank = (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);
      if (mouseActive && pitch === 0 && bank === 0) {
        bank = Math.abs(mouseX) > 0.14 ? mouseX : 0;
        pitch = Math.abs(mouseY) > 0.16 ? mouseY * 0.8 : 0;
      }
      let throttle = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0);
      if (wheelSteps !== 0) { throttle += Math.sign(wheelSteps); wheelSteps -= Math.sign(wheelSteps); }
      return { pitch, bank, throttle: clamp(throttle, -1, 1), brake: held.has('KeyB') };
    },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
