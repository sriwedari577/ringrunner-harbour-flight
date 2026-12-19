// All sound is synthesised with WebAudio — no files, no network. Engine hum tracks throttle,
// wind tracks speed; chimes/thuds mark rings, cargo, warnings and touchdown.
export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900;
      windGain = ctx.createGain(); windGain.gain.value = 0;
      noise.connect(nf).connect(windGain).connect(ctx.destination);
      noise.start();
      return true;
    } catch { return false; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  return {
    unlock() { ensure(); },
    setMuted(m) { muted = m; if (engineGain) engineGain.gain.value = 0; if (windGain) windGain.gain.value = 0; },
    get muted() { return muted; },
    /** Continuous engine/wind bed; call once per frame while playing. */
    update(throttle, speed, playing) {
      if (!ctx) return;
      const on = playing && !muted;
      engineOsc.frequency.value = 55 + throttle * 95 + speed * 0.35;
      engineGain.gain.value = on ? 0.028 + throttle * 0.05 : 0;
      windGain.gain.value = on ? Math.min(0.09, speed / 1400) : 0;
    },
    ring(centre) { tone(centre ? 1046 : 784, 0.28, 'sine', 0.18); tone(centre ? 1568 : 1175, 0.4, 'sine', 0.14, null, 0.09); },
    clip() { tone(140, 0.3, 'square', 0.16, 70); },
    drop() { tone(520, 0.7, 'sine', 0.12, 180); },
    cargo() { tone(659, 0.25, 'triangle', 0.18); tone(880, 0.35, 'triangle', 0.18, null, 0.12); tone(1318, 0.5, 'triangle', 0.16, null, 0.24); },
    warn() { tone(440, 0.16, 'square', 0.08); tone(440, 0.16, 'square', 0.08, null, 0.2); },
    gear() { tone(220, 0.18, 'triangle', 0.14, 160); tone(330, 0.22, 'triangle', 0.12, null, 0.16); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.45, 'triangle', 0.17, null, i * 0.14)); },
    crash() { tone(110, 0.9, 'sawtooth', 0.22, 38); tone(65, 1.1, 'square', 0.16, 30, 0.05); },
  };
}
