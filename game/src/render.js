// Painter's-algorithm 3D on a 2D canvas: sky, projected terrain mesh, runway, cargo target,
// gold rings, landmarks, clouds, crate, and the aircraft (chase view) or lit cockpit dashboard.
import { CARGO_TARGET, PHASE_CARGO, PHASE_RINGS, RING_RADIUS, RUNWAY } from './config.js';
import { cellHash, clamp, deg } from './random.js';
import { RINGS, ROADS, groundHeight, terrainColour, terrainHeight } from './world.js';
import { drawHud, drawOver, drawPaused, drawPoster } from './hud.js';

export const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
const CELL = 150, RANGE = 3800;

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
    g.addColorStop(0, '#1d5aa8'); g.addColorStop(0.34, '#4f97d6');
    g.addColorStop(0.55, '#9fd0ea'); g.addColorStop(0.72, '#f6e3b8'); g.addColorStop(1, '#e6f0ee');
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
    const sea = terrainHeight(s.x, s.z) < 1
      || terrainHeight(s.x + Math.sin(s.heading) * 1100, s.z + Math.cos(s.heading) * 1100) < 1;
    const base = ctx.createLinearGradient(0, horizonY, 0, H);
    if (sea) { base.addColorStop(0, '#8fc3d4'); base.addColorStop(0.25, '#2a86b4'); base.addColorStop(1, '#155e86'); }
    else { base.addColorStop(0, '#b5d2a4'); base.addColorStop(0.25, '#79a84e'); base.addColorStop(1, '#4e7d38'); }
    ctx.fillStyle = base; ctx.fillRect(0, Math.max(0, horizonY), W, H);
    // Foreground texture over the base fill: field bands / wave lines in perspective,
    // so the strip under the aircraft is never a flat blank band.
    ctx.save(); ctx.beginPath(); ctx.rect(0, Math.max(horizonY, H * 0.60), W, H); ctx.clip();
    // Alternating field/wave bands between the perspective lines: the near foreground
    // (terrain cells touching the camera are skipped) must read as patchwork, not flat fill.
    for (let i = 0; i < 6; i++) {
      const y0 = horizonY + (H - horizonY) * (i / 6) ** 1.7;
      const y1 = horizonY + (H - horizonY) * ((i + 1) / 6) ** 1.7;
      ctx.fillStyle = sea ? (i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(10,60,100,0.10)')
        : (i % 2 ? 'rgba(214,196,96,0.20)' : 'rgba(38,92,36,0.20)');
      ctx.fillRect(0, y0, W, y1 - y0);
    }
    for (let i = 1; i <= 6; i++) {
      const yy = horizonY + (H - horizonY) * (i / 6) ** 1.7;
      ctx.strokeStyle = sea ? 'rgba(255,255,255,0.20)' : 'rgba(46,92,36,0.28)';
      ctx.lineWidth = 1 + i * 1.6;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
    }
    ctx.strokeStyle = sea ? 'rgba(255,255,255,0.10)' : 'rgba(46,92,36,0.20)';
    for (let i = -6; i <= 6; i++) {
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(cx + i * W * 0.10, H * 0.60); ctx.lineTo(cx + i * W * 0.24, H); ctx.stroke();
    }
    ctx.restore();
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
      poly(pts, terrainColour(avg, c.ix, c.iz));
      // Slope lighting: faces tilted toward the NE sun brighten, away faces shade —
      // this is what stops the islands reading as flat green cardboard.
      const slope = ((hs[1] + hs[2]) - (hs[0] + hs[3])) / CELL + ((hs[2] + hs[3]) - (hs[0] + hs[1])) / CELL;
      if (avg > 0.5 && Math.abs(slope) > 0.03) {
        poly(pts, slope > 0 ? `rgba(255,246,200,${Math.min(0.30, slope * 0.55)})`
          : `rgba(18,52,34,${Math.min(0.34, -slope * 0.6)})`);
      }
      const v = cellHash(c.ix * 3 + 11, c.iz * 5 + 7);
      const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (c.d < 2100 && avg >= 3.5 && avg < 26) {
        // Patchwork fields: crop rows across low cells, direction flips per cell.
        ctx.strokeStyle = v < 0.5 ? 'rgba(70,110,40,0.35)' : 'rgba(255,250,210,0.30)';
        ctx.lineWidth = Math.max(1, pts[0].scale * 1.6);
        ctx.beginPath();
        for (const t of [0.25, 0.5, 0.75]) {
          const a = v < 0.5 ? lerpPt(pts[0], pts[3], t) : lerpPt(pts[0], pts[1], t);
          const b = v < 0.5 ? lerpPt(pts[1], pts[2], t) : lerpPt(pts[3], pts[2], t);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      } else if (c.d < 2100 && avg >= 26 && avg < 118) {
        // Forest texture: deterministic canopy speckles.
        ctx.fillStyle = 'rgba(20,64,32,0.38)';
        for (let i = 0; i < 4; i++) {
          const fx = cellHash(c.ix * 7 + i, c.iz * 3 + i), fz = cellHash(c.ix * 3 + i * 2, c.iz * 7 + i);
          const q = lerpPt(lerpPt(pts[0], pts[1], fx), lerpPt(pts[3], pts[2], fx), fz);
          ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1.2, pts[0].scale * 4.5), 0, 7); ctx.fill();
        }
      } else if (c.d < 2600 && avg < 0.5) {
        // Sea texture: short wave glints, denser in the turquoise shallows.
        ctx.strokeStyle = avg > -4 ? 'rgba(255,255,255,0.55)' : 'rgba(200,238,255,0.38)';
        ctx.lineWidth = Math.max(1, pts[0].scale * 1.4);
        ctx.beginPath();
        for (let i = 0; i < 2; i++) {
          const fx = cellHash(c.ix * 5 + i * 3, c.iz * 11 + i), fz = cellHash(c.ix * 11 + i, c.iz * 5 + i * 2);
          const q = lerpPt(lerpPt(pts[0], pts[1], fx), lerpPt(pts[3], pts[2], fx), fz);
          const wlen = Math.max(3, pts[0].scale * 16);
          ctx.moveTo(q.x - wlen / 2, q.y); ctx.lineTo(q.x + wlen / 2, q.y - wlen * 0.08);
        }
        ctx.stroke();
      }
      // Slight distance haze sells depth over the archipelago.
      if (c.d > 2400) { ctx.fillStyle = `rgba(190,220,240,${Math.min(0.42, (c.d - 2400) / 3400)})`; poly(pts, ctx.fillStyle); }
    }
  }

  /** Coast roads draped on the terrain (pale ribbon + centre dashes), drawn over the mesh. */
  function drawRoads() {
    for (const road of ROADS) {
      const pts = [];
      for (let i = 0; i < road.length - 1; i++) {
        const [x0, z0] = road[i], [x1, z1] = road[i + 1];
        const steps = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 55));
        for (let k = 0; k < steps; k++) {
          const x = x0 + (x1 - x0) * k / steps, z = z0 + (z1 - z0) * k / steps;
          pts.push(project(x, groundHeight(x, z) + 1.6, z));
        }
      }
      const [lx, lz] = road[road.length - 1];
      pts.push(project(lx, groundHeight(lx, lz) + 1.6, lz));
      const draw = (style, widthFn, dash) => {
        ctx.strokeStyle = style; ctx.setLineDash(dash || []); ctx.lineCap = 'round';
        let prev = null;
        for (const p of pts) {
          if (p && prev) { ctx.lineWidth = widthFn(p); ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
          prev = p;
        }
        ctx.setLineDash([]);
      };
      draw('rgba(96,92,84,0.9)', (p) => clamp(p.scale * 7, 1, 13));
      draw('rgba(245,242,230,0.95)', (p) => clamp(p.scale * 5.4, 0.8, 10));
      draw('rgba(255,210,80,0.9)', (p) => clamp(p.scale * 0.9, 0.6, 2.4), [7, 7]);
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
    const apron = [[-hw - 17, RUNWAY.z0 - 26], [hw + 17, RUNWAY.z0 - 26], [hw + 17, RUNWAY.z1 + 20], [-hw - 17, RUNWAY.z1 + 20]]
      .map(([x, z]) => project(x, y - 0.4, z));
    if (apron.every((p) => p)) poly(apron, '#9aa0a4');
    poly(c, '#33383f');
    // Threshold piano keys + touchdown-zone bars at the 36 end.
    for (let i = 0; i < 6; i++) {
      const x = -hw + 6 + i * ((hw * 2 - 12) / 5);
      const a = project(x, y + 0.4, RUNWAY.z0 + 8), b = project(x, y + 0.4, RUNWAY.z0 + 52);
      if (a && b) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = clamp(a.scale * 3.4, 1.5, 12); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    for (const z of [RUNWAY.z0 + 150, RUNWAY.z0 + 205]) for (const x of [-13, 13]) {
      const a = project(x, y + 0.4, z), b = project(x, y + 0.4, z + 34);
      if (a && b) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = clamp(a.scale * 4.2, 1.5, 14); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    // Approach light row reaching south over the harbour, sequenced flashers.
    for (let i = 1; i <= 7; i++) {
      const p = project(0, y + 1.2, RUNWAY.z0 - i * 62);
      if (!p || p.d < 150) continue;  // lights already under the aircraft are not giant orbs
      const on = Math.floor(t * 3 - i) % 7 === 0;
      ctx.fillStyle = on ? '#ffffff' : '#ffd94d';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * (on ? 3.4 : 2.2), 1.6, 6), 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,180,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 6, 3, 10), 0, 7); ctx.fill();
    }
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
    const num = project(0, y + 0.5, RUNWAY.z0 + 112);
    if (num && num.d < 1600) {
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${clamp(num.scale * 46, 12, 150)}px system-ui,sans-serif`;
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
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * 1.22 * pulse, 'rgba(255,255,255,0.35)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * pulse, 'rgba(230,57,70,0.62)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * 0.66, 'rgba(255,255,255,0.75)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, CARGO_TARGET.radius * 0.36, 'rgba(230,57,70,0.85)');
    groundDisc(CARGO_TARGET.x, CARGO_TARGET.z, 13, '#ffd94d');
    // Corner flags snapping east in the same wind that drifts the crate.
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const fx = CARGO_TARGET.x + Math.sin(a) * CARGO_TARGET.radius * 1.08;
      const fz = CARGO_TARGET.z + Math.cos(a) * CARGO_TARGET.radius * 1.08;
      const base = project(fx, groundHeight(fx, fz), fz), top = project(fx, groundHeight(fx, fz) + 17, fz);
      if (!base || !top) continue;
      ctx.strokeStyle = '#f5f7fa'; ctx.lineWidth = clamp(base.scale * 1.1, 1, 4);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const fl = clamp(base.scale * 11, 4, 34);
      ctx.fillStyle = i % 2 ? '#ffd94d' : '#e63946';
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(top.x + fl, top.y + fl * 0.22 + Math.sin(t * 6 + i) * 2);
      ctx.lineTo(top.x, top.y + fl * 0.48); ctx.closePath(); ctx.fill();
    }
    if (s.phase === PHASE_CARGO) {  // beacon column so the target reads from far away
      const base = project(CARGO_TARGET.x, 16, CARGO_TARGET.z);
      const top = project(CARGO_TARGET.x, 330, CARGO_TARGET.z);
      if (base && top) {
        const g = ctx.createLinearGradient(0, top.y, 0, base.y);
        g.addColorStop(0, 'rgba(255,80,90,0)'); g.addColorStop(0.75, 'rgba(255,80,90,0.16)'); g.addColorStop(1, 'rgba(255,80,90,0.28)');
        ctx.fillStyle = g;
        const w = clamp(base.scale * 8, 3, 26);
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
    const tube = clamp(pts[0].scale * 6.8, 2.5, 34);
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
      const fade = clamp((d - 420) / 900, 0, 1) * 0.26;  // inactive rings: hint only, never ghost ovals
      strokePts(pts, `rgba(255,214,120,${fade})`, tube * 0.8);
      strokePts(inner, `rgba(255,255,255,${fade * 0.7})`, tube * 0.3);
    }
  }

  function drawLandmark(it, t) {
    const p = project(it.x, it.y, it.z);
    if (!p || p.d > 3400) return;
    const u = p.scale; // pixels per metre
    if (u < 0.12) return;
    ctx.save(); ctx.translate(p.x, p.y);
    // Ground shadow first: everything sits in the scene, nothing floats.
    if (it.kind !== 'boat' && it.kind !== 'pier') {
      ctx.fillStyle = 'rgba(20,45,30,0.30)';
      ctx.beginPath(); ctx.ellipse(4 * u, 1 * u, 11 * it.s * u, 3.2 * it.s * u, 0, 0, 7); ctx.fill();
    }
    if (it.kind === 'tree') {
      const hgt = 19 * it.s * u, w = 7.2 * it.s * u;
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-u * 0.7, -hgt * 0.25, u * 1.4, hgt * 0.25);
      ctx.fillStyle = it.hue < 0.5 ? '#2e6b34' : '#357a3a';
      for (let i = 0; i < 3; i++) {
        const yy = -hgt * (0.22 + i * 0.26), ww = w * (1 - i * 0.26);
        ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.lineTo(0, yy - hgt * 0.34); ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'house') {
      // 3/4 house: lit front wall, shaded side wall, roof slab, chimney, door + windows.
      const w = 17 * it.s * u, hgt = 9.5 * it.s * u, dep = 6 * it.s * u;
      const wall = ['#f7efdc', '#eed9b4', '#e3edf2', '#f6ddc8'][Math.floor(it.hue * 4)];
      ctx.fillStyle = '#b9a888';  // side wall in shade
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 + dep, -dep * 0.55);
      ctx.lineTo(w / 2 + dep, -hgt - dep * 0.55); ctx.lineTo(w / 2, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = wall; ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.strokeStyle = 'rgba(90,70,50,0.4)'; ctx.lineWidth = Math.max(1, u * 0.5); ctx.strokeRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = it.hue < 0.5 ? '#c04a36' : '#93553c';  // roof
      ctx.beginPath(); ctx.moveTo(-w * 0.64, -hgt); ctx.lineTo(w * 0.64, -hgt);
      ctx.lineTo(w * 0.64 + dep, -hgt - dep * 0.55); ctx.lineTo(dep * 0.4, -hgt * 1.82);
      ctx.lineTo(-w * 0.2, -hgt * 1.82); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.moveTo(-w * 0.64, -hgt); ctx.lineTo(-w * 0.2, -hgt * 1.82); ctx.lineTo(0, -hgt * 1.82); ctx.lineTo(-w * 0.2, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7a6a58'; ctx.fillRect(w * 0.24, -hgt * 1.95, w * 0.11, hgt * 0.42);  // chimney
      ctx.fillStyle = '#5a4632'; ctx.fillRect(-w * 0.09, -hgt * 0.52, w * 0.18, hgt * 0.52); // door
      ctx.fillStyle = '#ffe9a3';
      ctx.fillRect(-w * 0.38, -hgt * 0.72, w * 0.17, hgt * 0.3);
      ctx.fillRect(w * 0.22, -hgt * 0.72, w * 0.17, hgt * 0.3);
      ctx.fillStyle = '#9fd4ee';
      ctx.fillRect(-w * 0.38, -hgt * 0.72, w * 0.17, hgt * 0.12);
      ctx.fillRect(w * 0.22, -hgt * 0.72, w * 0.17, hgt * 0.12);
    } else if (it.kind === 'pier') {
      // Timber pier deck receding over the water: flat trapezoid, plank lines, lamp.
      const len = 13 * u, wid = 30 * u;
      ctx.fillStyle = 'rgba(20,60,80,0.35)';
      ctx.beginPath(); ctx.moveTo(-wid * 0.62, 2 * u); ctx.lineTo(wid * 0.62, 2 * u);
      ctx.lineTo(wid * 0.3, -len); ctx.lineTo(-wid * 0.3, -len); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#9a7850';
      ctx.beginPath(); ctx.moveTo(-wid / 2, 0); ctx.lineTo(wid / 2, 0);
      ctx.lineTo(wid * 0.22, -len); ctx.lineTo(-wid * 0.22, -len); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(70,50,30,0.65)'; ctx.lineWidth = Math.max(1, u * 0.8);
      for (let i = 1; i < 5; i++) {
        const t = i / 5, yy = -len * t, ww = wid * (0.5 - 0.28 * t);
        ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.stroke();
      }
      ctx.fillStyle = '#b07a3f'; ctx.fillRect(-4.5 * u, -len - 3 * u, 7 * u, 5 * u);
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, u);
      ctx.beginPath(); ctx.moveTo(wid * 0.22, -len); ctx.lineTo(wid * 0.22, -len - 8 * u); ctx.stroke();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(wid * 0.22, -len - 9 * u, 2.4 * u, 0, 7); ctx.fill();
    } else if (it.kind === 'hangar') {
      const w = 42 * it.s * u, hgt = 15 * it.s * u;
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = '#8fb0c4';
      ctx.beginPath(); ctx.arc(0, -hgt, w / 2, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#274b63'; ctx.fillRect(-w * 0.34, -hgt * 0.92, w * 0.68, hgt * 0.92);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, u);
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * w * 0.14, -hgt * 0.92); ctx.lineTo(i * w * 0.14, 0); ctx.stroke(); }
      ctx.fillStyle = '#e63946'; ctx.fillRect(-w / 2, -hgt - 2.5 * u, w, 2.5 * u);
    } else if (it.kind === 'windsock') {
      // Orange sock streaming east: the cargo-drift wind, made visible.
      const hgt = 21 * u;
      ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = Math.max(1.5, 2 * u);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -hgt); ctx.stroke();
      const wave = Math.sin(t * 5 + it.x) * 2.2 * u;
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ff7b2a';
        const x0 = i * 6.5 * u, r0 = (4.6 - i * 0.95) * u;
        ctx.beginPath();
        ctx.moveTo(x0, -hgt - r0 + wave * i * 0.22); ctx.lineTo(x0 + 6.5 * u, -hgt - r0 + 0.95 * u + wave * (i + 1) * 0.22);
        ctx.lineTo(x0 + 6.5 * u, -hgt + r0 - 0.95 * u + wave * (i + 1) * 0.22); ctx.lineTo(x0, -hgt + r0 + wave * i * 0.22);
        ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'lighthouse') {
      const hgt = 58 * it.s * u, w = 10 * it.s * u;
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
      const w = 36 * it.s * u;
      ctx.fillStyle = it.hue < 0.5 ? '#b84a39' : '#2a7f9e';
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.lineTo(w * 0.34, -4.5 * u); ctx.lineTo(-w * 0.34, -4.5 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, 1.2 * u);
      ctx.beginPath(); ctx.moveTo(0, -4 * u); ctx.lineTo(0, -24 * u); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(0, -24 * u); ctx.lineTo(11 * u, -5 * u); ctx.lineTo(0, -5 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8f4fa';
      ctx.beginPath(); ctx.moveTo(0, -20 * u); ctx.lineTo(-10 * u, -5 * u); ctx.lineTo(0, -5 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.moveTo(0, -24 * u); ctx.lineTo(7 * u, -22.2 * u); ctx.lineTo(0, -20.4 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = Math.max(1, 1.6 * u);
      ctx.beginPath(); ctx.moveTo(-w * 0.55, 2 * u); ctx.lineTo(-w * 1.25, 5.5 * u);
      ctx.moveTo(w * 0.55, 2 * u); ctx.lineTo(w * 1.25, 5.5 * u); ctx.stroke();
    }
    ctx.restore();
  }

  function drawClouds(s) {
    const list = s.clouds.map((c) => ({ c, p: project(c.x, c.y, c.z) })).filter((o) => o.p && o.p.d < 7000)
      .sort((a, b) => b.p.d - a.p.d);
    for (const { c, p } of list) {
      const w = c.s * p.scale, h = w * 0.30;
      if (w < 8) continue;
      // Dimensional cloud: shaded belly, mid body, sunlit crowns offset toward the sun.
      ctx.fillStyle = 'rgba(168,198,226,0.85)';
      for (const [ox, oy, r] of [[-0.30, 0.16, 0.34], [0.02, 0.20, 0.44], [0.34, 0.14, 0.34]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.35, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      for (const [ox, oy, r] of [[-0.32, 0.02, 0.34], [0, -0.16, 0.46], [0.34, 0.0, 0.36], [0.1, 0.08, 0.4]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.5, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,246,214,0.75)';
      for (const [ox, oy, r] of [[-0.08, -0.30, 0.26], [0.24, -0.16, 0.2]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.3, 0, 0, 7); ctx.fill();
      }
    }
  }

  function drawCrate(s) {
    const c = s.crate; if (!c) return;
    const p = project(c.x, c.y, c.z); if (!p) return;
    const u = clamp(p.scale * 1.5, 0.3, 20);
    ctx.save(); ctx.translate(p.x, p.y);
    if (!c.landed) { // parachute canopy + lines
      ctx.fillStyle = '#e63946';
      ctx.beginPath(); ctx.arc(0, -9 * u, 8 * u, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, -9 * u, 4.6 * u, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(0, -9 * u, 2.2 * u, Math.PI, 0); ctx.closePath(); ctx.fill();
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
    const ax = cx, ay = cy + H * 0.165 - s.pitch * H * 0.10;
    const u = (H / 720) * 1.10;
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
      // Panel lines, harbour roundel and registration on each wing top.
      ctx.strokeStyle = 'rgba(90,10,20,0.35)'; ctx.lineWidth = 1.6 * u;
      for (const fx of [0.34, 0.55, 0.76]) {
        ctx.beginPath(); ctx.moveTo(side * (30 + fx * 205) * u, (-4 + fx * 22) * u);
        ctx.lineTo(side * (32 + fx * 205) * u, (27 + fx * 8) * u); ctx.stroke();
      }
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(side * 168 * u, 19 * u, 13 * u, 0, 7); ctx.fill();
      ctx.fillStyle = '#1d6fb8'; ctx.beginPath(); ctx.arc(side * 168 * u, 19 * u, 9 * u, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(side * 168 * u, 19 * u, 4.2 * u, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(side * 105 * u, 17 * u);
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = `900 ${13 * u}px system-ui,sans-serif`;
      ctx.textAlign = 'center'; ctx.fillText('HBR-8', 0, 0); ctx.restore();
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
    ctx.strokeStyle = 'rgba(90,10,20,0.4)'; ctx.lineWidth = 1.6 * u;
    ctx.beginPath(); ctx.moveTo(0, 30 * u); ctx.lineTo(0, 92 * u); ctx.stroke();  // spine seam
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(0, (36 + i * 13) * u, 1.7 * u, 0, 7); ctx.fill(); }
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
    // Wingtip vortices when banked hard: the turn made visible.
    if (Math.abs(s.bank) > 0.32) {
      ctx.strokeStyle = `rgba(255,255,255,${0.16 + Math.abs(s.bank) * 0.22})`; ctx.lineWidth = 2.8 * u; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * 238 * u, 25 * u);
        ctx.quadraticCurveTo(side * 248 * u, 62 * u, side * 232 * u, 102 * u); ctx.stroke();
      }
    }
    // Exhaust puffs at high throttle.
    if (s.throttle > 0.55) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(230,238,244,${0.20 - i * 0.04})`;
        ctx.beginPath(); ctx.arc((i % 2 ? 30 : -30) * u + Math.sin(t * 11 + i * 2) * 4 * u, (62 + i * 17) * u, (6 + i * 3.4) * u, 0, 7); ctx.fill();
      }
    }
    // Damage smoke trail
    if (s.damage > 35) {
      for (let i = 0; i < 7; i++) {
        const yy = 98 * u + i * 20 * u, rr = (9 + i * 7) * u * (0.45 + s.damage / 100);
        ctx.fillStyle = `rgba(96,102,110,${0.40 - i * 0.045})`;
        ctx.beginPath(); ctx.arc((30 + i * 7 + Math.sin(t * 7 + i) * 8) * u, yy, rr, 0, 7); ctx.fill();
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
    drawRoads();
    drawRunway(s, t);
    drawCargoTarget(s, t);
    // Landmarks far-to-near so houses/trees occlude correctly.
    const items = s.landmarks
      .map((it) => ({ it, d: Math.hypot(it.x - cam.x, it.z - cam.z) }))
      .filter((o) => o.d < 3400).sort((a, b) => b.d - a.d);
    for (const o of items) drawLandmark(o.it, t);
    if (s.phase === PHASE_RINGS) {
      RINGS.forEach((r, i) => drawRing(r, i === s.ring, i < s.ringsHit, t));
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
