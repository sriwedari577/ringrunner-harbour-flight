// Painter's-algorithm 3D on a 2D canvas: sky, projected terrain mesh, runway, cargo target,
// gold rings, landmarks, clouds, crate, and the aircraft (chase view) or lit cockpit dashboard.
import { CARGO_TARGET, PHASE_CARGO, PHASE_RINGS, RING_RADIUS, RUNWAY } from './config.js';
import { clamp, deg } from './random.js';
import { RINGS, groundHeight, terrainColour, terrainHeight } from './world.js';
import { drawHud, drawOver, drawPaused, drawPoster } from './hud.js';

export const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
const CELL = 200, RANGE = 3800;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280, H = 720;
  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    W = Math.round(window.innerWidth * ratio); H = Math.round(window.innerHeight * ratio);
    canvas.width = W; canvas.height = H;
  }
  resize(); window.addEventListener('resize', resize);

  // Camera + projection closure rebuilt per frame.
  let cam, focal, cx, cy;
  function setupCamera(s) {
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const cockpit = s.camera === 'cockpit';
    cam = cockpit
      ? { x: s.x + fx * 6, y: s.y + 3.2, z: s.z + fz * 6 }
      : { x: s.x - fx * 44, y: s.y + 15 - s.pitch * 18, z: s.z - fz * 44 };
    cam.fx = fx; cam.fz = fz; cam.rx = fz; cam.rz = -fx;      // right vector
    cam.pitch = s.pitch * 0.72 - 0.055;
    focal = H * 0.92; cx = W / 2; cy = H * 0.46;
    if (s.shake > 0) { cx += (Math.random() - 0.5) * 14 * s.shake; cy += (Math.random() - 0.5) * 11 * s.shake; }
  }
  /** Project world point; returns {x,y,d,scale} or null behind camera. */
  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const fwd = dx * cam.fx + dz * cam.fz;
    if (fwd < 6) return null;
    const right = dx * cam.rx + dz * cam.rz;
    const up = dy - fwd * Math.tan(cam.pitch);
    return { x: cx + (right / fwd) * focal, y: cy - (up / fwd) * focal, d: fwd, scale: focal / fwd };
  }
  function poly(points, fill, stroke = null, width = 1) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }

  function drawSky(s) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b6cb8'); g.addColorStop(0.42, '#6fb3e0');
    g.addColorStop(0.62, '#cfe8f2'); g.addColorStop(1, '#e8f0e2');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Sun with halo, fixed in the north-east sky.
    const sun = project(s.x + 2600, 1500, s.z + 4200);
    if (sun) {
      const r = H * 0.055;
      const halo = ctx.createRadialGradient(sun.x, sun.y, r * 0.4, sun.x, sun.y, r * 3.4);
      halo.addColorStop(0, 'rgba(255,244,190,0.95)'); halo.addColorStop(1, 'rgba(255,244,190,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sun.x, sun.y, r * 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(sun.x, sun.y, r, 0, 7); ctx.fill();
    }
  }

  function drawTerrain(s) {
    // Base ground/sea below the horizon first: cells touching the camera are skipped by
    // projection, and without this fill the foreground showed as a blank pale band.
    const horizonY = cy + focal * Math.tan(cam.pitch);
    const sea = terrainHeight(s.x, s.z) < 1;
    const base = ctx.createLinearGradient(0, horizonY, 0, H);
    if (sea) { base.addColorStop(0, '#8fc3d4'); base.addColorStop(0.25, '#2a86b4'); base.addColorStop(1, '#155e86'); }
    else { base.addColorStop(0, '#b5d2a4'); base.addColorStop(0.25, '#79a84e'); base.addColorStop(1, '#4e7d38'); }
    ctx.fillStyle = base; ctx.fillRect(0, Math.max(0, horizonY), W, H);
    const cells = [];
    const gx = Math.round(s.x / CELL), gz = Math.round(s.z / CELL);
    const n = Math.ceil(RANGE / CELL);
    for (let iz = gz - n; iz <= gz + n; iz++) for (let ix = gx - n; ix <= gx + n; ix++) {
      const x0 = ix * CELL, z0 = iz * CELL;
      const mx = x0 + CELL / 2, mz = z0 + CELL / 2;
      const d = Math.hypot(mx - cam.x, mz - cam.z);
      if (d > RANGE) continue;
      cells.push({ ix, iz, x0, z0, d });
    }
    cells.sort((a, b) => b.d - a.d);
    for (const c of cells) {
      const corners = [[c.x0, c.z0], [c.x0 + CELL, c.z0], [c.x0 + CELL, c.z0 + CELL], [c.x0, c.z0 + CELL]];
      const pts = [], hs = [];
      let ok = true;
      for (const [x, z] of corners) {
        const h = terrainHeight(x, z); hs.push(h);
        const p = project(x, Math.max(0, h), z);
        if (!p) { ok = false; break; }
        pts.push(p);
      }
      if (!ok) continue;
      const avg = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
      // Slight distance haze sells depth over the archipelago.
      poly(pts, terrainColour(avg, c.ix, c.iz));
      if (c.d > 2400) { ctx.fillStyle = `rgba(190,220,240,${Math.min(0.42, (c.d - 2400) / 3400)})`; poly(pts, ctx.fillStyle); }
    }
  }

  function groundDisc(x, z, radius, fill, ring = null) {
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const px = x + Math.sin(a) * radius, pz = z + Math.cos(a) * radius;
      const p = project(px, groundHeight(px, pz) + 5, pz);
      if (!p) return;
      pts.push(p);
    }
    poly(pts, fill, ring, Math.max(2, H * 0.004));
  }

  function drawRunway(s, t) {
    const y = 9.6, hw = RUNWAY.halfWidth;
    const c = [[-hw, RUNWAY.z0], [hw, RUNWAY.z0], [hw, RUNWAY.z1], [-hw, RUNWAY.z1]]
      .map(([x, z]) => project(x, y, z));
    if (c.some((p) => !p)) return;
    poly(c, '#3c4148');
    // Edge lights + threshold + centreline dashes + big 36.
    for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 86) {
      for (const x of [-hw - 4, hw + 4]) {
        const p = project(x, y + 1, z); if (!p) continue;
        ctx.fillStyle = Math.floor(t * 2 + z) % 2 ? '#ffd94d' : '#fff6c9';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.6, 1.5, 6), 0, 7); ctx.fill();
      }
      const a = project(0, y + 0.4, z), b = project(0, y + 0.4, z + 42);
      if (a && b) { ctx.strokeStyle = '#f5f7fa'; ctx.lineWidth = clamp(a.scale * 2.4, 1, 9); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    const num = project(0, y + 0.5, RUNWAY.z0 + 95);
    if (num && num.d < 1600) {
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${clamp(num.scale * 34, 10, 120)}px system-ui,sans-serif`;
      ctx.fillText('36', num.x, num.y);
    }
    // PAPI-style approach lights: two red, two white = on glidepath.
    for (let i = 0; i < 4; i++) {
      const p = project(-hw - 16 - i * 7, y + 1.5, RUNWAY.z0 + 40);
      if (p) { ctx.fillStyle = i < 2 ? '#ff4444' : '#ffffff'; ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2, 2, 7), 0, 7); ctx.fill(); }
    }
  }

  function drawCargoTarget(s, t) {
    const pulse = 1 + Math.sin(t * 3) * 0.04;
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * pulse, 'rgba(230,57,70,0.55)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * 0.66, 'rgba(255,255,255,0.75)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * 0.36, 'rgba(230,57,70,0.85)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, 13, '#ffd94d');
    if (s.phase === PHASE_CARGO) {  // beacon column so the target reads from far away
      const base = project(CARGO_TARGET.x, 16, CARGO_TARGET.z);
      const top = project(CARGO_TARGET.x, 330, CARGO_TARGET.z);
      if (base && top) {
        const g = ctx.createLinearGradient(0, top.y, 0, base.y);
        g.addColorStop(0, 'rgba(255,80,90,0)'); g.addColorStop(1, 'rgba(255,80,90,0.4)');
        ctx.fillStyle = g;
        const w = clamp(base.scale * 16, 4, 60);
        ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
      }
    }
  }

  function drawRing(r, active, done, t) {
    const pts = [], inner = [];
    const rx = Math.cos(r.heading), rz = -Math.sin(r.heading); // ring-plane right vector
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const ox = Math.cos(a) * RING_RADIUS, oy = Math.sin(a) * RING_RADIUS;
      const p = project(r.x + rx * ox, r.y + oy, r.z + rz * ox);
      if (!p) return;
      pts.push(p);
      const q = project(r.x + rx * ox * 0.86, r.y + oy * 0.86, r.z + rz * ox * 0.86);
      if (q) inner.push(q);
    }
    const d = pts[0].d;
    if (d > 5200) return;
    const tube = clamp(pts[0].scale * 5.2, 2, 26);
    ctx.lineJoin = 'round';
    const strokePts = (list, style, width) => {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
      list.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    };
    if (done) { strokePts(pts, 'rgba(120,220,150,0.5)', tube * 0.7); return; }
    if (active) {
      const glow = 0.55 + Math.sin(t * 5) * 0.25;
      strokePts(pts, `rgba(255,190,40,${glow})`, tube * 2.1);
      strokePts(pts, '#ffb703', tube);
      strokePts(inner, '#fff3b0', tube * 0.42);
      // Chevron flags on the rim + beacon to the ground.
      for (let i = 0; i < 8; i++) {
        const p = pts[i * 5];
        ctx.fillStyle = i % 2 ? '#e63946' : '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, tube * 0.55, 0, 7); ctx.fill();
      }
      const base = project(r.x, groundHeight(r.x, r.z), r.z), top = project(r.x, r.y - RING_RADIUS, r.z);
      if (base && top) { ctx.strokeStyle = 'rgba(255,183,3,0.35)'; ctx.lineWidth = Math.max(2, tube * 0.5); ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(base.x, base.y); ctx.stroke(); ctx.setLineDash([]); }
    } else {
      strokePts(pts, 'rgba(255,214,120,0.55)', tube * 0.8);
      strokePts(inner, 'rgba(255,255,255,0.4)', tube * 0.3);
    }
  }

  function drawLandmark(it, t) {
    const p = project(it.x, it.y, it.z);
    if (!p || p.d > 3400) return;
    const u = p.scale; // pixels per metre
    if (u < 0.12) return;
    ctx.save(); ctx.translate(p.x, p.y);
    if (it.kind === 'tree') {
      const hgt = 17 * it.s * u, w = 6.5 * it.s * u;
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-u * 0.7, -hgt * 0.25, u * 1.4, hgt * 0.25);
      ctx.fillStyle = it.hue < 0.5 ? '#2e6b34' : '#357a3a';
      for (let i = 0; i < 3; i++) {
        const yy = -hgt * (0.22 + i * 0.26), ww = w * (1 - i * 0.26);
        ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.lineTo(0, yy - hgt * 0.34); ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'house') {
      const w = 15 * it.s * u, hgt = 8 * it.s * u;
      ctx.fillStyle = ['#f4ead8', '#e8d3b0', '#dfe9ee', '#f2d7c4'][Math.floor(it.hue * 4)];
      ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = it.hue < 0.5 ? '#b84a39' : '#8a5a44';
      ctx.beginPath(); ctx.moveTo(-w * 0.62, -hgt); ctx.lineTo(w * 0.62, -hgt); ctx.lineTo(0, -hgt * 1.75); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe9a3'; ctx.fillRect(-w * 0.28, -hgt * 0.68, w * 0.18, hgt * 0.3); ctx.fillRect(w * 0.12, -hgt * 0.68, w * 0.18, hgt * 0.3);
    } else if (it.kind === 'lighthouse') {
      const hgt = 52 * u, w = 9 * u;
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#e63946' : '#ffffff'; ctx.fillRect(-w / 2 + i * u * 0.3, -hgt * (i + 1) / 5, w - i * u * 0.6, hgt / 5); }
      ctx.fillStyle = '#22303c'; ctx.fillRect(-w * 0.42, -hgt - 7 * u, w * 0.84, 7 * u);
      ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(0, -hgt - 3.5 * u, 3.4 * u, 0, 7); ctx.fill();
      const beam = Math.sin(t * 0.9) * 0.9;
      ctx.fillStyle = 'rgba(255,243,176,0.20)';
      ctx.beginPath(); ctx.moveTo(0, -hgt - 3.5 * u);
      ctx.lineTo(Math.sin(beam) * 190 * u + 60 * u, -hgt - 3.5 * u + Math.cos(beam) * 26 * u);
      ctx.lineTo(Math.sin(beam) * 190 * u - 60 * u, -hgt - 3.5 * u + Math.cos(beam) * 26 * u + 30 * u);
      ctx.closePath(); ctx.fill();
    } else if (it.kind === 'windmill') {
      const hgt = 46 * u;
      ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = Math.max(1.5, 2.4 * u);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -hgt); ctx.stroke();
      ctx.save(); ctx.translate(0, -hgt); ctx.rotate(t * 1.7 + it.hue * 6);
      ctx.fillStyle = '#f5f7fa';
      for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(3.2 * u, -24 * u); ctx.lineTo(-1.4 * u, -24 * u); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    } else if (it.kind === 'tower') {
      const hgt = 30 * u, w = 17 * u;
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(-w * 0.22, -hgt, w * 0.44, hgt);
      ctx.fillStyle = '#274b63'; ctx.fillRect(-w / 2, -hgt - 9 * u, w, 9 * u);
      ctx.fillStyle = '#aee3ff'; ctx.fillRect(-w / 2 + 2 * u, -hgt - 7.5 * u, w - 4 * u, 5 * u);
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(0, -hgt - 11 * u, 2.2 * u, 0, 7); ctx.fill();
    } else if (it.kind === 'boat') {
      const w = 22 * it.s * u;
      ctx.fillStyle = it.hue < 0.5 ? '#b84a39' : '#2a7f9e';
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.lineTo(w * 0.34, -4.5 * u); ctx.lineTo(-w * 0.34, -4.5 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, 1.2 * u);
      ctx.beginPath(); ctx.moveTo(0, -4 * u); ctx.lineTo(0, -19 * u); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(0, -19 * u); ctx.lineTo(9 * u, -5 * u); ctx.lineTo(0, -5 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-w * 0.7, 1.5 * u, w * 1.4, Math.max(1, 1.4 * u));
    }
    ctx.restore();
  }

  function drawClouds(s) {
    const list = s.clouds.map((c) => ({ c, p: project(c.x, c.y, c.z) })).filter((o) => o.p && o.p.d < 7000)
      .sort((a, b) => b.p.d - a.p.d);
    for (const { c, p } of list) {
      const w = c.s * p.scale, h = w * 0.30;
      if (w < 8) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (const [ox, oy, r] of [[-0.32, 0.08, 0.34], [0, -0.1, 0.46], [0.34, 0.06, 0.36], [0.1, 0.14, 0.4]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.5, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(190,215,235,0.55)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + h * 0.34, w * 0.44, h * 0.34, 0, 0, 7); ctx.fill();
    }
  }

  function drawCrate(s) {
    const c = s.crate; if (!c) return;
    const p = project(c.x, c.y, c.z); if (!p) return;
    const u = clamp(p.scale, 0.2, 14);
    ctx.save(); ctx.translate(p.x, p.y);
    if (!c.landed) { // parachute canopy + lines
      ctx.fillStyle = '#e63946';
      ctx.beginPath(); ctx.arc(0, -9 * u, 8 * u, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, -9 * u, 4.6 * u, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(30,40,50,0.8)'; ctx.lineWidth = Math.max(1, u * 0.35);
      ctx.beginPath(); ctx.moveTo(-8 * u, -9 * u); ctx.lineTo(-2.4 * u, -2.4 * u);
      ctx.moveTo(8 * u, -9 * u); ctx.lineTo(2.4 * u, -2.4 * u); ctx.stroke();
    }
    ctx.fillStyle = '#b07a3f'; ctx.fillRect(-3.4 * u, -3.4 * u, 6.8 * u, 6.8 * u);
    ctx.strokeStyle = '#7a5327'; ctx.lineWidth = Math.max(1, u * 0.5);
    ctx.strokeRect(-3.4 * u, -3.4 * u, 6.8 * u, 6.8 * u);
    ctx.beginPath(); ctx.moveTo(-3.4 * u, -3.4 * u); ctx.lineTo(3.4 * u, 3.4 * u);
    ctx.moveTo(3.4 * u, -3.4 * u); ctx.lineTo(-3.4 * u, 3.4 * u); ctx.stroke();
    ctx.restore();
    // Ground shadow = the aiming truth while it falls.
    const sh = project(c.x, groundHeight(c.x, c.z) + 1, c.z);
    if (sh && !c.landed) { ctx.fillStyle = 'rgba(20,30,20,0.4)'; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, clamp(sh.scale * 7, 3, 40), clamp(sh.scale * 3, 2, 16), 0, 0, 7); ctx.fill(); }
  }

  /** The player's aircraft from behind: banked wings, prop blur, lit nav lights, cargo pod. */
  function drawAircraft(s, t) {
    const ax = cx, ay = cy + H * 0.155 - s.pitch * H * 0.10;
    const u = H / 720;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(-s.bank * 0.92);
    // Wings with red/white tips and aileron lines
    for (const side of [-1, 1]) {
      const grad = ctx.createLinearGradient(side * 30 * u, 0, side * 235 * u, 0);
      grad.addColorStop(0, '#e63946'); grad.addColorStop(0.78, '#e63946'); grad.addColorStop(0.8, '#ffffff'); grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * 26 * u, -8 * u); ctx.lineTo(side * 238 * u, 16 * u);
      ctx.lineTo(side * 238 * u, 34 * u); ctx.lineTo(side * 30 * u, 26 * u);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,10,20,0.45)'; ctx.lineWidth = 2 * u; ctx.stroke();
      ctx.fillStyle = side < 0 ? '#ff2d2d' : '#2dff6a';   // nav lights: red port, green starboard
      ctx.beginPath(); ctx.arc(side * 238 * u, 25 * u, 6 * u, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(side * 238 * u, 25 * u, 2.4 * u, 0, 7); ctx.fill();
    }
    // Tailplane + fin with harbour stripe
    ctx.fillStyle = '#c92a3a';
    ctx.beginPath(); ctx.moveTo(-88 * u, 66 * u); ctx.lineTo(88 * u, 66 * u); ctx.lineTo(70 * u, 84 * u); ctx.lineTo(-70 * u, 84 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(-7 * u, 78 * u); ctx.lineTo(0, 6 * u); ctx.lineTo(9 * u, 78 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.fillRect(-4 * u, 40 * u, 9 * u, 12 * u);
    // Fuselage (seen from behind-above): spine, canopy glass, exhausts
    const body = ctx.createLinearGradient(-42 * u, 0, 42 * u, 0);
    body.addColorStop(0, '#a51f30'); body.addColorStop(0.5, '#f04b5a'); body.addColorStop(1, '#a51f30');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, 26 * u, 40 * u, 72 * u, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(90,10,20,0.5)'; ctx.lineWidth = 2 * u; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-40 * u, 44 * u, 80 * u, 9 * u);   // cheatline
    const glass = ctx.createLinearGradient(0, -44 * u, 0, 26 * u);
    glass.addColorStop(0, '#bfe9ff'); glass.addColorStop(1, '#2a6b9e');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -8 * u, 25 * u, 40 * u, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-9 * u, -24 * u, 8 * u, 17 * u, -0.3, 0, 7); ctx.fill();
    // Instrument glow through the canopy + pilot helmet
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(0, -30 * u, 4.5 * u, 0, 7); ctx.fill();
    ctx.fillStyle = '#274b63'; ctx.beginPath(); ctx.arc(0, 2 * u, 11 * u, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.fillRect(-11 * u, -3 * u, 22 * u, 4 * u);
    // Prop blur disc ahead of the nose (top of frame) + spinner
    const propR = 74 * u, spin = t * (14 + s.throttle * 46);
    ctx.strokeStyle = `rgba(240,248,255,${0.20 + s.throttle * 0.22})`; ctx.lineWidth = 13 * u;
    ctx.beginPath(); ctx.ellipse(0, -52 * u, propR, propR * 0.30, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,50,60,0.55)'; ctx.lineWidth = 7 * u;
    for (let i = 0; i < 2; i++) {
      const a = spin + i * Math.PI;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * -propR, -52 * u + Math.sin(a) * -propR * 0.30);
      ctx.lineTo(Math.cos(a) * propR, -52 * u + Math.sin(a) * propR * 0.30); ctx.stroke();
    }
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.ellipse(0, -52 * u, 11 * u, 7 * u, 0, 0, 7); ctx.fill();
    // Cargo pod / crate slung underneath until dropped
    if (s.cargoReady) {
      ctx.fillStyle = '#b07a3f'; ctx.fillRect(-21 * u, 74 * u, 42 * u, 26 * u);
      ctx.strokeStyle = '#7a5327'; ctx.lineWidth = 3 * u; ctx.strokeRect(-21 * u, 74 * u, 42 * u, 26 * u);
      ctx.fillStyle = '#fff3b0'; ctx.font = `900 ${15 * u}px system-ui,sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('CARGO', 0, 93 * u);
    }
    // Gear legs + wheels when down
    if (s.gear) {
      ctx.strokeStyle = '#39424c'; ctx.lineWidth = 6 * u;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * 30 * u, 52 * u); ctx.lineTo(side * 52 * u, 96 * u); ctx.stroke();
        ctx.fillStyle = '#14181d'; ctx.beginPath(); ctx.ellipse(side * 54 * u, 104 * u, 11 * u, 15 * u, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#cfd8dc'; ctx.beginPath(); ctx.arc(side * 54 * u, 104 * u, 4.5 * u, 0, 7); ctx.fill();
      }
    }
    // Damage smoke trail
    if (s.damage > 35) {
      for (let i = 0; i < 7; i++) {
        const yy = 96 * u + i * 26 * u, rr = (10 + i * 7) * u * (s.damage / 100);
        ctx.fillStyle = `rgba(60,60,66,${0.34 - i * 0.04})`;
        ctx.beginPath(); ctx.arc(Math.sin(t * 7 + i) * 9 * u, yy, rr, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
    // Ground shadow of the aircraft
    const sh = project(s.x, groundHeight(s.x, s.z) + 1, s.z);
    if (sh) { ctx.fillStyle = 'rgba(15,35,25,0.35)'; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, clamp(sh.scale * 26, 4, 90), clamp(sh.scale * 9, 2, 30), 0, 0, 7); ctx.fill(); }
  }

  /** Cockpit view: nose + prop over a lit instrument panel (gauges drawn in hud.js style here). */
  function drawCockpit(s, t) {
    const u = H / 720;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-s.bank * 0.35);
    ctx.fillStyle = '#c92a3a';
    ctx.beginPath(); ctx.moveTo(-70 * u, 210 * u); ctx.quadraticCurveTo(0, 60 * u, 70 * u, 210 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.ellipse(0, 96 * u, 13 * u, 9 * u, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(240,248,255,${0.16 + s.throttle * 0.18})`; ctx.lineWidth = 10 * u;
    ctx.beginPath(); ctx.ellipse(0, 96 * u, 118 * u, 34 * u, 0, 0, 7); ctx.stroke();
    ctx.restore();
    // Dashboard
    const dashY = H * 0.78;
    ctx.fillStyle = '#1c2733'; ctx.fillRect(0, dashY, W, H - dashY);
    ctx.fillStyle = '#ffd94d'; ctx.fillRect(0, dashY, W, 4 * u);
    const gauge = (gx, label, value, frac, colour, needleAngle = null) => {
      const r = H * 0.056, gy = dashY + H * 0.088;
      ctx.fillStyle = '#0d141c'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#8fb8d8'; ctx.lineWidth = 3 * u; ctx.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
        ctx.strokeStyle = i > 8 ? '#ff5a5a' : '#cfe8f2'; ctx.lineWidth = 2.4 * u;
        ctx.beginPath(); ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
        ctx.lineTo(gx + Math.cos(a) * r * 0.94, gy + Math.sin(a) * r * 0.94); ctx.stroke();
      }
      const a = needleAngle ?? (Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5);
      ctx.strokeStyle = colour; ctx.lineWidth = 4.5 * u;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(a) * r * 0.78, gy + Math.sin(a) * r * 0.78); ctx.stroke();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(gx, gy, 5 * u, 0, 7); ctx.fill();
      ctx.fillStyle = '#cfe8f2'; ctx.textAlign = 'center';
      ctx.font = `700 ${13 * u}px system-ui,sans-serif`; ctx.fillText(label, gx, gy - r - 11 * u);
      ctx.font = `900 ${21 * u}px system-ui,sans-serif`; ctx.fillStyle = '#ffffff';
      ctx.fillText(value, gx, gy + r * 1.42);
    };
    gauge(W * 0.415, 'SPEED', `${Math.round(s.speed * 1.94)}`, s.speed / 115, '#7CFC9A');
    gauge(W * 0.575, 'ALTITUDE', `${Math.round(Math.max(0, s.y - 9) * 3.28)}`, s.y / 700, '#6fd3ff');
    // Heading needle points like a compass card: 000 up, 090 right, 180 down, 270 left.
    gauge(W * 0.735, 'HEADING', `${String(Math.round(deg(s.heading)) % 360).padStart(3, '0')}°`, 0, '#ffd94d', s.heading - Math.PI / 2);
    // Artificial horizon ball, clear of the HUD fuel panel at bottom-left
    const hx = W * 0.255, hy = dashY + H * 0.088, hr = H * 0.056;
    ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-s.bank); ctx.translate(0, s.pitch * hr * 1.6);
    ctx.fillStyle = '#3a8fd0'; ctx.fillRect(-hr * 1.6, -hr * 1.6, hr * 3.2, hr * 1.6);
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(-hr * 1.6, 0, hr * 3.2, hr * 1.6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-hr * 1.6, -1.5 * u, hr * 3.2, 3 * u);
    ctx.restore();
    ctx.strokeStyle = '#8fb8d8'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.moveTo(hx - hr * 0.55, hy); ctx.lineTo(hx - hr * 0.15, hy); ctx.lineTo(hx, hy + hr * 0.16);
    ctx.lineTo(hx + hr * 0.15, hy); ctx.lineTo(hx + hr * 0.55, hy); ctx.stroke();
    // Warning lamps row, lit
    const lamps = [['GEAR', s.gear, '#2dff6a'], ['STALL', s.stalled, '#ff2d2d'],
      ['FUEL', s.fuel < 25, '#ffb703'], ['CARGO', s.cargoReady, '#6fd3ff']];
    lamps.forEach(([label, on, colour], i) => {
      const lx = W * 0.845 + (i % 2) * W * 0.075, ly = dashY + H * 0.045 + Math.floor(i / 2) * H * 0.075;
      ctx.fillStyle = on ? colour : '#2b3947';
      ctx.beginPath(); ctx.roundRect(lx - 34 * u, ly - 15 * u, 68 * u, 30 * u, 7 * u); ctx.fill();
      ctx.fillStyle = on ? '#10202e' : '#7d93a8'; ctx.textAlign = 'center';
      ctx.font = `900 ${14 * u}px system-ui,sans-serif`; ctx.fillText(label, lx, ly + 5 * u);
    });
  }

  function drawScene(s, t) {
    setupCamera(s);
    drawSky(s);
    drawTerrain(s);
    drawRunway(s, t);
    drawCargoTarget(s, t);
    // Landmarks far-to-near so houses/trees occlude correctly.
    const items = s.landmarks
      .map((it) => ({ it, d: Math.hypot(it.x - cam.x, it.z - cam.z) }))
      .filter((o) => o.d < 3400).sort((a, b) => b.d - a.d);
    for (const o of items) drawLandmark(o.it, t);
    if (s.phase === PHASE_RINGS || s.ringsHit > 0) {
      RINGS.forEach((r, i) => drawRing(r, s.phase === PHASE_RINGS && i === s.ring, i < s.ringsHit, t));
    }
    drawCrate(s);
    drawClouds(s);
    if (s.camera === 'cockpit') drawCockpit(s, t); else drawAircraft(s, t);
  }

  return {
    draw(state, screen, best, objective) {
      const t = state.time;
      drawScene(state, t);
      if (screen === SCREEN_TITLE) drawPoster(ctx, W, H, state, best);
      else {
        drawHud(ctx, W, H, state, objective);
        if (screen === SCREEN_PAUSED) drawPaused(ctx, W, H);
        if (screen === SCREEN_OVER) drawOver(ctx, W, H, state, best);
      }
    },
  };
}
