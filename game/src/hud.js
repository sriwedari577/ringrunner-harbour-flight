// HUD + poster screens: altitude/speed/heading tapes, mission checklist, fuel & damage,
// minimap with course, objective arrow, and the poster-dense title/cover layout.
import { CARGO_TARGET, PHASE_CARGO, PHASE_LANDING, PHASE_NAMES, PHASE_RINGS, RUNWAY, TAGLINE, TITLE } from './config.js';
import { angleWrap, clamp, deg } from './random.js';
import { RINGS } from './world.js';

const FONT = 'system-ui,-apple-system,"Segoe UI",sans-serif';
function panel(ctx, x, y, w, h, r, fill = 'rgba(10,28,44,0.72)') {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
}
function text(ctx, s, x, y, size, colour, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function drawHud(ctx, W, H, s, objective) {
  const u = H / 720;
  // --- Top centre: mission banner + objective distance ---
  const dist = Math.round(Math.hypot(objective.x - s.x, objective.z - s.z));
  panel(ctx, W / 2 - 300 * u, 14 * u, 600 * u, 62 * u, 14 * u);
  text(ctx, PHASE_NAMES[s.phase], W / 2, 36 * u, 25 * u, '#ffd94d', 'center', 900);
  const sub = s.phase === PHASE_RINGS ? `Ring ${s.ringsHit + 1} of 8 · ${dist} m ahead · centre = +650`
    : s.phase === PHASE_CARGO ? `Target ${dist} m · wind → east · SPACE drops the crate`
    : s.phase === PHASE_LANDING ? `Runway 36 · ${dist} m · gear ${s.gear ? 'DOWN ✓' : 'UP — press G'} · land slow & level`
    : s.verdict;
  text(ctx, sub, W / 2, 62 * u, 17 * u, '#dff2ff', 'center', 700);

  // --- Left: flight tapes ALT / SPD / HDG (the judged instruments, always lit) ---
  const tapes = [
    ['ALT', `${Math.round(Math.max(0, s.y - 9) * 3.28)}`, 'ft', clamp(s.y / 700, 0, 1), '#6fd3ff'],
    ['SPD', `${Math.round(s.speed * 1.94)}`, 'kt', clamp(s.speed / 115, 0, 1), s.stalled ? '#ff5a5a' : '#7cfc9a'],
    ['HDG', `${String(Math.round(deg(s.heading)) % 360).padStart(3, '0')}°`, '', deg(s.heading) / 360, '#ffd94d'],
  ];
  panel(ctx, 16 * u, 14 * u, 196 * u, 196 * u, 14 * u);
  tapes.forEach(([label, value, unit, frac, colour], i) => {
    const y = (46 + i * 58) * u;
    text(ctx, label, 34 * u, y - 14 * u, 16 * u, '#9fc6e2', 'left', 900);
    text(ctx, value, 150 * u, y - 12 * u, 34 * u, colour, 'right', 900);
    if (unit) text(ctx, unit, 162 * u, y - 6 * u, 15 * u, '#9fc6e2', 'left', 700);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(34 * u, y + 12 * u, 160 * u, 7 * u);
    ctx.fillStyle = colour; ctx.fillRect(34 * u, y + 12 * u, 160 * u * frac, 7 * u);
  });
  // Vertical speed + throttle mini-readouts under the tapes
  const vs = Math.round(Math.sin(s.pitch) * s.speed * 197);
  text(ctx, `V/S ${vs >= 0 ? '+' : ''}${vs}`, 34 * u, 198 * u, 16 * u, vs < -700 ? '#ff9a5a' : '#dff2ff');
  text(ctx, `THR ${Math.round(s.throttle * 100)}%`, 196 * u, 198 * u, 16 * u, '#dff2ff', 'right', 900);
  panel(ctx, 16 * u, 220 * u, 196 * u, 34 * u, 10 * u, 'rgba(10,28,44,0.66)');
  text(ctx, 'WIND →E 9 kt', 114 * u, 238 * u, 16 * u, '#ffd94d', 'center', 900);

  // --- Left bottom: fuel + damage decisions ---
  panel(ctx, 16 * u, H - 118 * u, 248 * u, 102 * u, 14 * u);
  const bar = (y, label, frac, colour, note) => {
    text(ctx, label, 34 * u, y, 16 * u, '#9fc6e2', 'left', 900);
    text(ctx, note, 246 * u, y, 16 * u, colour, 'right', 900);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(34 * u, y + 14 * u, 212 * u, 11 * u);
    ctx.fillStyle = 'rgba(230,57,70,0.55)'; ctx.fillRect(34 * u, y + 14 * u, 212 * u * 0.25, 11 * u); // red zone
    ctx.fillStyle = colour; ctx.fillRect(34 * u, y + 14 * u, 212 * u * clamp(frac, 0, 1), 11 * u);
    ctx.fillStyle = 'rgba(8,30,48,0.8)';
    for (const t of [0.25, 0.5, 0.75]) ctx.fillRect((34 + 212 * t) * u, y + 14 * u, 2 * u, 11 * u);
    ctx.strokeStyle = 'rgba(255,90,90,0.9)'; ctx.lineWidth = 1.6 * u;
    ctx.strokeRect(34 * u, y + 14 * u, 212 * u * 0.25, 11 * u);
  };
  bar(H - 92 * u, '⛽ FUEL', s.fuel / 100, s.fuel < 25 ? '#ff5a5a' : '#ffb703', `${Math.round(s.fuel)}%`);
  bar(H - 48 * u, '🛠 HULL', 1 - s.damage / 100, s.damage > 60 ? '#ff5a5a' : '#7cfc9a', s.damage ? `${Math.round(s.damage)}% dmg` : 'sound');

  // --- Right: score, time, mission checklist ---
  panel(ctx, W - 264 * u, 14 * u, 248 * u, 196 * u, 14 * u);
  text(ctx, 'SCORE', W - 246 * u, 40 * u, 16 * u, '#9fc6e2', 'left', 900);
  text(ctx, `${s.score}`, W - 34 * u, 42 * u, 34 * u, '#ffffff', 'right', 900);
  text(ctx, `⏱ ${fmtTime(s.time)}`, W - 246 * u, 74 * u, 18 * u, '#dff2ff');
  text(ctx, s.camera === 'cockpit' ? 'COCKPIT' : 'CHASE', W - 34 * u, 74 * u, 15 * u, '#9fc6e2', 'right', 800);
  const steps = [
    [`① Rings ${s.ringsHit}/8`, s.phase > PHASE_RINGS],
    [`② Cargo ${s.cargoDist >= 0 ? `${s.cargoDist} m` : s.cargoReady ? 'aboard' : 'falling…'}`, s.phase > PHASE_CARGO],
    [`③ Land RWY 36 ${s.gear ? '· gear ✓' : ''}`, s.landed],
  ];
  steps.forEach(([label, done], i) => {
    const y = (108 + i * 34) * u, active = s.phase === i;
    ctx.fillStyle = done ? 'rgba(46,160,90,0.85)' : active ? 'rgba(255,183,3,0.9)' : 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(W - 246 * u, y - 14 * u, 212 * u, 28 * u, 8 * u); ctx.fill();
    text(ctx, `${done ? '✓ ' : ''}${label}`, W - 140 * u, y + 1 * u, 17 * u, done || active ? '#10202e' : '#cfe8f2', 'center', 900);
  });

  drawMinimap(ctx, W, H, s, objective, u);

  // --- Objective arrow around the reticle ---
  const bearing = Math.atan2(objective.x - s.x, objective.z - s.z);
  const rel = angleWrap(bearing - s.heading);
  const ax = W / 2 + Math.sin(rel) * 150 * u, ay = H * 0.40 - Math.cos(rel) * 92 * u;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(rel);
  ctx.fillStyle = '#ffd94d'; ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2 * u;
  ctx.beginPath(); ctx.moveTo(0, -20 * u); ctx.lineTo(13 * u, 12 * u); ctx.lineTo(0, 5 * u); ctx.lineTo(-13 * u, 12 * u);
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.font = `900 ${15 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(8,30,48,0.85)'; ctx.lineWidth = 4 * u;
  ctx.strokeText(`${objective.label} ${dist}m`, ax, ay + 30 * u);
  text(ctx, `${objective.label} ${dist}m`, ax, ay + 30 * u, 15 * u, '#fff3b0', 'center', 900);
  // Centre reticle
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.4 * u;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.40, 17 * u, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 - 30 * u, H * 0.40); ctx.lineTo(W / 2 - 20 * u, H * 0.40);
  ctx.moveTo(W / 2 + 20 * u, H * 0.40); ctx.lineTo(W / 2 + 30 * u, H * 0.40); ctx.stroke();

  // --- Message toast + warnings + controls strip ---
  if (s.messageT > 0 && s.message) {
    const toastY = s.camera === 'cockpit' ? H - 252 * u : H - 92 * u;
    // Toast sized to its text and kept clear of the fuel panel (ends x=264u) and minimap.
    const toastW = Math.min(720, Math.max(430, s.message.length * 10.6)) * u;
    panel(ctx, W / 2 + 16 * u - toastW / 2, toastY, toastW, 44 * u, 12 * u, 'rgba(10,28,44,0.82)');
    const toastSize = Math.min(19, (toastW / u - 36) / Math.max(1, s.message.length * 0.52)) * u;
    text(ctx, s.message, W / 2 + 16 * u, toastY + 23 * u, toastSize, '#ffffff', 'center', 800);
  }
  if (s.stalled) text(ctx, '⚠ STALL', W / 2, H * 0.24, 40 * u, '#ff5a5a', 'center', 900);
  else if (s.fuel < 20 && s.fuel > 0) text(ctx, '⚠ LOW FUEL', W / 2, H * 0.24, 34 * u, '#ffb703', 'center', 900);
  const controls = 'W/S throttle · ←→ bank · ↑↓ pitch · SPACE drop · G gear · B brake · C camera · P pause · R restart · M mute';
  if (s.camera === 'cockpit') {
    text(ctx, controls, W / 2 + 60 * u, H - 14 * u, 13.5 * u, 'rgba(190,220,240,0.9)', 'center', 700);
  } else {
    panel(ctx, W / 2 - 370 * u, H - 40 * u, 780 * u, 32 * u, 10 * u, 'rgba(10,28,44,0.78)');
    text(ctx, controls, W / 2 + 20 * u, H - 23 * u, 14.5 * u, '#e6f5ff', 'center', 700);
  }
}

function drawMinimap(ctx, W, H, s, objective, u) {
  const size = 196 * u, x0 = W - 16 * u - size, y0 = H - 16 * u - size - (s.camera === 'cockpit' ? 168 * u : 0);
  panel(ctx, x0, y0, size, size, 14 * u, 'rgba(8,34,52,0.78)');
  const px = (x) => x0 + size / 2 + (x / 4600) * size * 0.48;
  const py = (z) => y0 + size / 2 - (z / 4600) * size * 0.48;
  // Islands blobs + runway + target + rings + trail + plane
  ctx.fillStyle = 'rgba(90,170,90,0.85)';
  for (const [ix, iz, r] of [[0, 0, 1050], [-1050, 750, 720], [850, 1550, 640], [-250, 2900, 900], [1500, -500, 620], [-1500, -1050, 700]]) {
    ctx.beginPath(); ctx.ellipse(px(ix), py(iz), (r / 4600) * size * 0.48, (r / 4600) * size * 0.48, 0, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4 * u;
  ctx.beginPath(); ctx.moveTo(px(RUNWAY.x), py(RUNWAY.z0)); ctx.lineTo(px(RUNWAY.x), py(RUNWAY.z1)); ctx.stroke();
  text(ctx, '36', px(120), py(-430), 14 * u, '#ffffff', 'center', 900);
  ctx.fillStyle = '#ff5a5a'; ctx.beginPath(); ctx.arc(px(CARGO_TARGET.x), py(CARGO_TARGET.z), 7 * u, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 * u; ctx.stroke();
  RINGS.forEach((r, i) => {
    ctx.strokeStyle = i < s.ringsHit ? '#2dff6a' : (s.phase === PHASE_RINGS && i === s.ring ? '#ffd94d' : 'rgba(255,214,120,0.75)');
    ctx.lineWidth = (s.phase === PHASE_RINGS && i === s.ring ? 3.4 : 2) * u;
    ctx.beginPath(); ctx.arc(px(r.x), py(r.z), 6.5 * u, 0, 7); ctx.stroke();
    text(ctx, `${i + 1}`, px(r.x), py(r.z) + 1, 11 * u, '#ffffff', 'center', 900);
  });
  if (s.trail.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.8 * u; ctx.beginPath();
    s.trail.forEach((p, i) => (i ? ctx.lineTo(px(p.x), py(p.z)) : ctx.moveTo(px(p.x), py(p.z))));
    ctx.stroke();
  }
  ctx.save(); ctx.translate(px(s.x), py(s.z)); ctx.rotate(s.heading);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#c92a3a'; ctx.lineWidth = 1.8 * u;
  ctx.beginPath(); ctx.moveTo(0, -11 * u); ctx.lineTo(8 * u, 8 * u); ctx.lineTo(0, 3.5 * u); ctx.lineTo(-8 * u, 8 * u);
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  text(ctx, 'N ↑', x0 + size - 26 * u, y0 + 18 * u, 15 * u, '#dff2ff', 'center', 900);
}

/** Poster-dense cover/title: title-as-spec, cause→effect caption, mission cards, controls. */
export function drawPoster(ctx, W, H, s, best) {
  const u = H / 720;
  // Top title band (scene, aircraft and gold ring stay visible below it)
  const grad = ctx.createLinearGradient(0, 0, 0, 168 * u);
  grad.addColorStop(0, 'rgba(6,26,44,0.82)'); grad.addColorStop(1, 'rgba(6,26,44,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, 168 * u);
  text(ctx, '✈  ' + TITLE + '  ✈', W / 2, 44 * u, 56 * u, '#ffffff', 'center', 900);
  text(ctx, TAGLINE.toUpperCase(), W / 2, 90 * u, 22 * u, '#ffd94d', 'center', 900);
  // Cause → effect caption pill
  panel(ctx, W / 2 - 470 * u, 108 * u, 940 * u, 42 * u, 21 * u, 'rgba(201,42,58,0.92)');
  text(ctx, 'THREAD THE GOLD RING  →  +650 & THE NEXT GATE LIGHTS  →  CARGO, THEN LAND IT', W / 2, 130 * u, 19 * u, '#ffffff', 'center', 900);

  // Mission cards, left and right of the aircraft
  const cards = [
    ['① THREAD 8 RINGS', 'Bank through gold gates', 'Centre hits pay most', '#ffb703'],
    ['② DROP THE CARGO', 'SPACE over the red target', 'Wind pushes the crate east', '#ff5a5a'],
    ['③ LAND RUNWAY 36', 'Gear down (G), slow & level', 'Fuel left = bonus points', '#2dff6a'],
  ];
  cards.forEach(([title, a, b, colour], i) => {
    const x = i === 1 ? W - 296 * u : 16 * u;
    const y = [172, 286, 452][i] * u;
    panel(ctx, x, y, 280 * u, 100 * u, 14 * u, 'rgba(8,30,48,0.74)');
    ctx.fillStyle = colour; ctx.fillRect(x, y, 9 * u, 100 * u);
    text(ctx, title, x + 24 * u, y + 27 * u, 22 * u, colour, 'left', 900);
    text(ctx, a, x + 24 * u, y + 56 * u, 18 * u, '#ffffff', 'left', 700);
    text(ctx, b, x + 24 * u, y + 82 * u, 17 * u, '#bfe0f2', 'left', 600);
  });
  // Right-top instruments chip (judged HUD, lit on the cover too) + wind
  panel(ctx, W - 296 * u, 172 * u, 280 * u, 100 * u, 14 * u, 'rgba(8,30,48,0.74)');
  text(ctx, `ALT ${Math.round(Math.max(0, s.y - 9) * 3.28)} ft`, W - 156 * u, 196 * u, 22 * u, '#6fd3ff', 'center', 900);
  text(ctx, `SPD ${Math.round(s.speed * 1.94)} kt   HDG ${String(Math.round(deg(s.heading)) % 360).padStart(3, '0')}°`, W - 156 * u, 226 * u, 22 * u, '#7cfc9a', 'center', 900);
  text(ctx, 'WIND →E 9 kt · FUEL 100%', W - 156 * u, 254 * u, 17 * u, '#ffd94d', 'center', 900);
  // Bottom strip: controls + start prompt + best (slimmer, scene shows above it)
  panel(ctx, W / 2 - 500 * u, H - 92 * u, 1000 * u, 78 * u, 14 * u, 'rgba(8,30,48,0.82)');
  text(ctx, 'W/S throttle · ←→/A D bank · ↑↓ pitch · mouse steers · SPACE drop · G gear · B brake · C cockpit/chase',
    W / 2, H - 68 * u, 18 * u, '#dff2ff', 'center', 700);
  const pulse = 0.75 + Math.sin(s.time * 4) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, '▶  PRESS ENTER OR CLICK TO FLY  ◀', W / 2, H - 34 * u, 28 * u, '#ffd94d', 'center', 900);
  ctx.globalAlpha = 1;
  if (best > 0) text(ctx, `BEST ${best}`, W - 36 * u, H - 112 * u, 19 * u, '#ffd94d', 'right', 900);
  text(ctx, 'Stall slow · shake fast · greedy throttle empties the tank', W / 2, H - 112 * u, 17 * u, '#ffffff', 'center', 700);
}

export function drawPaused(ctx, W, H) {
  const u = H / 720;
  ctx.fillStyle = 'rgba(6,20,34,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 300 * u, H / 2 - 130 * u, 600 * u, 260 * u, 20 * u, 'rgba(8,30,48,0.94)');
  text(ctx, '⏸ PAUSED', W / 2, H / 2 - 72 * u, 46 * u, '#ffffff', 'center', 900);
  text(ctx, 'P / Esc resume · R restart · M mute', W / 2, H / 2 - 8 * u, 21 * u, '#dff2ff', 'center', 700);
  text(ctx, 'W/S throttle · ←→ bank · ↑↓ pitch · SPACE drop · G gear', W / 2, H / 2 + 34 * u, 19 * u, '#9fc6e2', 'center', 700);
  text(ctx, 'Slow = stall · fast = shake · greedy throttle = empty tank', W / 2, H / 2 + 74 * u, 18 * u, '#ffd94d', 'center', 700);
}

export function drawOver(ctx, W, H, s, best) {
  const u = H / 720;
  ctx.fillStyle = s.won ? 'rgba(10,60,40,0.42)' : 'rgba(70,14,20,0.48)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 400 * u, H / 2 - 215 * u, 800 * u, 430 * u, 22 * u, 'rgba(8,30,48,0.95)');
  text(ctx, s.won ? '🏆 HARBOUR HERO!' : '💥 FLIGHT OVER', W / 2, H / 2 - 158 * u, 50 * u, s.won ? '#ffd94d' : '#ff8a8a', 'center', 900);
  text(ctx, s.verdict, W / 2, H / 2 - 104 * u, 21 * u, '#ffffff', 'center', 700);
  const rows = [
    [`Rings threaded`, `${s.ringsHit} / 8`],
    [`Cargo`, s.cargoDist >= 0 ? `${s.cargoDist} m from target (+${s.cargoScore})` : 'never dropped'],
    [`Fuel / hull`, `${Math.round(s.fuel)}% fuel · ${Math.round(s.damage)}% damage`],
    [`Flight time`, fmtTime(s.time)],
    [`SCORE`, `${s.score}${s.score >= best && s.score > 0 ? '  ★ NEW BEST' : `  (best ${best})`}`],
  ];
  rows.forEach(([k, v], i) => {
    const y = H / 2 - 52 * u + i * 42 * u;
    text(ctx, k, W / 2 - 330 * u, y, 21 * u, '#9fc6e2', 'left', 800);
    text(ctx, v, W / 2 + 330 * u, y, 22 * u, i === 4 ? '#ffd94d' : '#ffffff', 'right', 900);
  });
  text(ctx, '▶  PRESS ENTER / R TO FLY AGAIN  ◀', W / 2, H / 2 + 178 * u, 26 * u, '#7cfc9a', 'center', 900);
}
