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
    // Golden hour: deep blue zenith melting through peach to a warm horizon band.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#274e8e'); g.addColorStop(0.30, '#5d97c8');
    g.addColorStop(0.52, '#a8c8e0'); g.addColorStop(0.68, '#f7c873'); g.addColorStop(0.80, '#ffe0a6'); g.addColorStop(1, '#f2e2bc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Low sun in the north-east with a wide warm halo: the light every shadow answers to.
    const sun = project(s.x + 2400, 980, s.z + 3900);
    if (sun) {
      const r = H * 0.062;
      const halo = ctx.createRadialGradient(sun.x, sun.y, r * 0.3, sun.x, sun.y, r * 5.2);
      halo.addColorStop(0, 'rgba(255,236,170,0.95)'); halo.addColorStop(0.35, 'rgba(255,196,110,0.45)'); halo.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sun.x, sun.y, r * 5.2, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(sun.x, sun.y, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(sun.x, sun.y, r * 0.62, 0, 7); ctx.fill();
    }
  }

  function drawTerrain(s) {
    // Base ground/sea below the horizon first: cells touching the camera are skipped by
    // projection, and without this fill the foreground showed as a blank pale band.
    const horizonY = cy + focal * Math.tan(cam.pitch);
    const sea = terrainHeight(s.x, s.z) < 1
      || terrainHeight(s.x + Math.sin(s.heading) * 1100, s.z + Math.cos(s.heading) * 1100) < 1;
    const base = ctx.createLinearGradient(0, horizonY, 0, H);
    if (sea) { base.addColorStop(0, '#9fc9c9'); base.addColorStop(0.25, '#1d7d9c'); base.addColorStop(1, '#0e5578'); }
    else { base.addColorStop(0, '#c4cf9a'); base.addColorStop(0.25, '#84a84c'); base.addColorStop(1, '#527a34'); }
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
      const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      poly(pts, terrainColour(avg, c.ix, c.iz));
      // Slope lighting: faces tilted toward the low NE sun catch warm gold, away
      // faces fall into cool blue-green shade — real relief, not flat cardboard.
      const slope = ((hs[1] + hs[2]) - (hs[0] + hs[3])) / CELL + ((hs[2] + hs[3]) - (hs[0] + hs[1])) / CELL;
      if (avg > 0.5 && Math.abs(slope) > 0.02) {
        poly(pts, slope > 0 ? `rgba(255,214,130,${Math.min(0.42, slope * 0.8)})`
          : `rgba(24,54,72,${Math.min(0.44, -slope * 0.85)})`);
      }
      // Coast foam: white surf speckle where land meets the shallows.
      if (c.d < 2400 && avg > -3.5 && avg < 3.5 && Math.max(...hs) > 0.5 && Math.min(...hs) < 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        for (let i = 0; i < 5; i++) {
          const fx = cellHash(c.ix * 13 + i, c.iz * 7 + i), fz = cellHash(c.ix * 7 + i * 2, c.iz * 13 + i);
          const q = lerpPt(lerpPt(pts[0], pts[1], fx), lerpPt(pts[3], pts[2], fx), fz);
          ctx.beginPath(); ctx.ellipse(q.x, q.y, Math.max(2, pts[0].scale * 13), Math.max(1, pts[0].scale * 4), 0, 0, 7); ctx.fill();
        }
      }
      const v = cellHash(c.ix * 3 + 11, c.iz * 5 + 7);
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
        // Sea texture: wave glints, a third of them catching the golden sun.
        for (let i = 0; i < 3; i++) {
          const fx = cellHash(c.ix * 5 + i * 3, c.iz * 11 + i), fz = cellHash(c.ix * 11 + i, c.iz * 5 + i * 2);
          const q = lerpPt(lerpPt(pts[0], pts[1], fx), lerpPt(pts[3], pts[2], fx), fz);
          const wlen = Math.max(3, pts[0].scale * 18);
          ctx.strokeStyle = i === 0 ? 'rgba(255,214,130,0.65)' : (avg > -4 ? 'rgba(255,255,255,0.55)' : 'rgba(200,238,255,0.38)');
          ctx.lineWidth = Math.max(1, pts[0].scale * 1.5);
          ctx.beginPath(); ctx.moveTo(q.x - wlen / 2, q.y); ctx.lineTo(q.x + wlen / 2, q.y - wlen * 0.08); ctx.stroke();
        }
      }
      // Warm distance haze sells depth over the archipelago.
      if (c.d > 2400) { ctx.fillStyle = `rgba(246,214,170,${Math.min(0.40, (c.d - 2400) / 3400)})`; poly(pts, ctx.fillStyle); }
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
    if (apron.every((p) => p)) poly(apron, '#a8a29a');
    poly(c, '#2e333b');
    // Rubber touchdown streaks down the centreline.
    for (const x of [-9, 9]) {
      const a = project(x, y + 0.3, RUNWAY.z0 + 90), b = project(x, y + 0.3, RUNWAY.z0 + 330);
      if (a && b) { ctx.strokeStyle = 'rgba(10,12,16,0.55)'; ctx.lineWidth = clamp(a.scale * 5, 1.5, 16); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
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
      const base = project(fx, groundHeight(fx, fz), fz), top = project(fx, groundHeight(fx, fz) + 27, fz);
      if (!base || !top) continue;
      ctx.strokeStyle = '#f5f7fa'; ctx.lineWidth = clamp(base.scale * 1.4, 1, 5);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const fl = clamp(base.scale * 17, 5, 52);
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

  function drawRing(r, active, done, t, idx, current) {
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
      // Next gates stay readable down the course (the route ahead is the story):
      // dark outline + saturated orange + rim dots + gate number, so a distant
      // ring reads as the next gate, never a pale ghost on the horizon.
      const fade = clamp(1.30 - d / 2600, 0.18, 0.90);
      const tube2 = Math.max(tube, 3.6);
      strokePts(pts, `rgba(70,40,0,${fade * 0.55})`, tube2 * 1.5 + 2);
      strokePts(pts, `rgba(255,145,0,${fade})`, tube2);
      strokePts(inner, `rgba(255,243,176,${fade * 0.85})`, tube2 * 0.36);
      for (let i = 0; i < 4; i++) {
        const p = pts[i * 10];
        ctx.fillStyle = i % 2 ? `rgba(230,57,70,${fade})` : `rgba(255,255,255,${fade})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, tube2 * 0.52, 0, 7); ctx.fill();
      }
      const c = project(r.x, r.y, r.z);
      if (c && idx === current + 1 && d < 3400) { // only the NEXT gate is numbered
        ctx.font = `900 ${clamp(c.scale * 34, 13, 24)}px system-ui,sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(70,40,0,0.8)'; ctx.lineWidth = 4;
        ctx.strokeText(`${idx + 1}`, c.x, c.y);
        ctx.fillStyle = '#fff3b0'; ctx.fillText(`${idx + 1}`, c.x, c.y);
      }
    }
  }

  function drawLandmark(it, t) {
    const p = project(it.x, it.y, it.z);
    if (!p || p.d > 3400) return;
    const u = p.scale; // pixels per metre
    if (u < 0.12) return;
    ctx.save(); ctx.translate(p.x, p.y);
    // Long golden-hour shadow thrown south-west: everything sits in the scene.
    if (it.kind !== 'boat' && it.kind !== 'ship' && it.kind !== 'pier') {
      ctx.fillStyle = 'rgba(26,44,52,0.34)';
      ctx.beginPath(); ctx.ellipse(-9 * it.s * u, 1.5 * u, 15 * it.s * u, 3.4 * it.s * u, -0.12, 0, 7); ctx.fill();
    }
    if (it.kind === 'tree') {
      const hgt = 20 * it.s * u, w = 7.6 * it.s * u;
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-u * 0.7, -hgt * 0.25, u * 1.4, hgt * 0.25);
      if (it.hue > 0.72) {  // round harbour tree, sunlit crown
        ctx.fillStyle = '#2f6b34';
        for (const [ox, oy, r] of [[-0.45, -0.55, 0.55], [0.45, -0.55, 0.55], [0, -0.85, 0.68]]) {
          ctx.beginPath(); ctx.arc(ox * w, oy * hgt, r * w, 0, 7); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,214,130,0.5)';
        ctx.beginPath(); ctx.arc(w * 0.28, -hgt * 0.95, w * 0.34, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = it.hue < 0.4 ? '#2a6331' : '#357a3a';
        for (let i = 0; i < 3; i++) {
          const yy = -hgt * (0.22 + i * 0.26), ww = w * (1 - i * 0.26);
          ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.lineTo(0, yy - hgt * 0.34); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,214,130,0.35)';
        ctx.beginPath(); ctx.moveTo(0, -hgt * 1.06); ctx.lineTo(w * 0.42, -hgt * 0.55); ctx.lineTo(0, -hgt * 0.55); ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'house') {
      // Varied 3/4 harbour house: storeys, wall + roof palettes and lit window
      // grids all vary by hue, so a town never reads as stamped copies.
      const storeys = it.hue < 0.38 ? 1 : it.hue < 0.78 ? 2 : 3;
      const w = 17 * it.s * u, hgt = (7.5 + storeys * 4.6) * it.s * u, dep = 6.5 * it.s * u;
      const wall = ['#f7efdc', '#f2d8ae', '#dfeaf0', '#f6cdb4', '#e9e2c8', '#f4e3d8'][Math.floor(it.hue * 6) % 6];
      const roof = ['#c04a36', '#8a4a34', '#5d6e7a', '#a83e32', '#74553c', '#b85c38'][Math.floor(it.hue * 12) % 6];
      ctx.fillStyle = 'rgba(120,96,74,0.95)';  // side wall in cool shade
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 + dep, -dep * 0.55);
      ctx.lineTo(w / 2 + dep, -hgt - dep * 0.55); ctx.lineTo(w / 2, -hgt); ctx.closePath(); ctx.fill();
      const wg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      wg.addColorStop(0, wall); wg.addColorStop(1, '#e8c9a0');  // sun-warmed front
      ctx.fillStyle = wg; ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.strokeStyle = 'rgba(90,70,50,0.45)'; ctx.lineWidth = Math.max(1, u * 0.5); ctx.strokeRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = roof;
      ctx.beginPath(); ctx.moveTo(-w * 0.66, -hgt); ctx.lineTo(w * 0.66, -hgt);
      ctx.lineTo(w * 0.66 + dep, -hgt - dep * 0.55); ctx.lineTo(dep * 0.4, -hgt - 7.5 * it.s * u);
      ctx.lineTo(-w * 0.22, -hgt - 7.5 * it.s * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.38)';  // sunlit roof slope
      ctx.beginPath(); ctx.moveTo(w * 0.1, -hgt); ctx.lineTo(w * 0.66, -hgt);
      ctx.lineTo(w * 0.66 + dep, -hgt - dep * 0.55); ctx.lineTo(dep * 0.4, -hgt - 7.5 * it.s * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7a6a58'; ctx.fillRect(w * 0.24, -hgt - 9.5 * it.s * u, w * 0.11, 4.5 * it.s * u);  // chimney
      ctx.fillStyle = '#5a4632'; ctx.fillRect(-w * 0.09, -hgt * 0.34, w * 0.18, hgt * 0.34); // door
      if (it.hue > 0.55) { ctx.fillStyle = '#2a7f9e'; ctx.fillRect(-w * 0.3, -hgt * 0.40, w * 0.6, hgt * 0.07); } // shop awning
      for (let f = 0; f < storeys; f++) for (const wx of [-0.36, 0.20]) {
        const wy = -hgt + (f + 0.32) * (hgt / storeys);
        ctx.fillStyle = (f + (wx > 0 ? 1 : 0)) % 2 ? '#ffd98a' : '#a8d8ee';  // lit + sky windows
        ctx.fillRect(wx * w, wy, w * 0.17, hgt / storeys * 0.42);
        ctx.strokeStyle = 'rgba(90,70,50,0.5)'; ctx.lineWidth = Math.max(0.7, u * 0.35);
        ctx.strokeRect(wx * w, wy, w * 0.17, hgt / storeys * 0.42);
      }
    } else if (it.kind === 'warehouse') {
      // Gabled harbour warehouse: big doors, stacked containers beside it.
      const w = 46 * it.s * u, hgt = 17 * it.s * u, dep = 12 * it.s * u;
      ctx.fillStyle = '#8d7a68';
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 + dep, -dep * 0.5);
      ctx.lineTo(w / 2 + dep, -hgt - dep * 0.5); ctx.lineTo(w / 2, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = it.hue < 0.5 ? '#c8b490' : '#b4c2c6'; ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = it.hue < 0.5 ? '#7a4a38' : '#4e6572';
      ctx.beginPath(); ctx.moveTo(-w * 0.56, -hgt); ctx.lineTo(0, -hgt - 10 * it.s * u);
      ctx.lineTo(w * 0.56, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.35)';
      ctx.beginPath(); ctx.moveTo(0, -hgt - 10 * it.s * u); ctx.lineTo(w * 0.56, -hgt); ctx.lineTo(0, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#33424e';
      for (const dx of [-0.34, -0.02, 0.30]) ctx.fillRect(dx * w, -hgt * 0.72, w * 0.24, hgt * 0.72);
      ctx.fillStyle = '#ffd98a';
      for (const dx of [-0.38, -0.06, 0.26]) ctx.fillRect(dx * w, -hgt * 0.94, w * 0.10, hgt * 0.14);
      const cont = ['#c94f38', '#2a7f9e', '#e0a32e', '#3e8f5a'];
      cont.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(w * 0.58, -(i % 2 + 1) * 5.4 * it.s * u, 15 * it.s * u, 5 * it.s * u); });
    } else if (it.kind === 'crane') {
      // Portal harbour crane: legs, boom over the water, hanging container.
      const hgt = 44 * it.s * u, span = 34 * it.s * u;
      ctx.strokeStyle = '#d97b2a'; ctx.lineWidth = Math.max(1.6, 2.6 * it.s * u); ctx.lineCap = 'round';
      for (const lx of [-span * 0.32, span * 0.32]) { ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, -hgt); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-span * 0.32, -hgt * 0.45); ctx.lineTo(span * 0.32, -hgt * 0.45); ctx.stroke();
      ctx.lineWidth = Math.max(1.6, 3 * it.s * u);
      ctx.beginPath(); ctx.moveTo(-span * 0.55, -hgt); ctx.lineTo(span * 0.85, -hgt - 7 * it.s * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -hgt - 12 * it.s * u); ctx.lineTo(span * 0.85, -hgt - 7 * it.s * u);
      ctx.moveTo(0, -hgt - 12 * it.s * u); ctx.lineTo(-span * 0.55, -hgt); ctx.stroke();
      ctx.fillStyle = '#33424e'; ctx.fillRect(-4 * it.s * u, -hgt - 16 * it.s * u, 8 * it.s * u, 6 * it.s * u); // cab
      const sway = Math.sin(t * 0.8 + it.x) * 2 * u, hookX = span * 0.52 + sway, hookY = -hgt * 0.52;
      ctx.strokeStyle = 'rgba(40,50,60,0.8)'; ctx.lineWidth = Math.max(1, 1.1 * u);
      ctx.beginPath(); ctx.moveTo(span * 0.52, -hgt - 5 * it.s * u); ctx.lineTo(hookX, hookY); ctx.stroke();
      ctx.fillStyle = '#2a7f9e'; ctx.fillRect(hookX - 8 * it.s * u, hookY, 16 * it.s * u, 5.5 * it.s * u);
      ctx.strokeStyle = 'rgba(20,40,55,0.6)'; ctx.lineWidth = Math.max(0.8, u * 0.6);
      ctx.strokeRect(hookX - 8 * it.s * u, hookY, 16 * it.s * u, 5.5 * it.s * u);
    } else if (it.kind === 'church') {
      const w = 22 * it.s * u, hgt = 15 * it.s * u;
      ctx.fillStyle = '#f2e8d4'; ctx.fillRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = '#5d6e7a';
      ctx.beginPath(); ctx.moveTo(-w * 0.6, -hgt); ctx.lineTo(0, -hgt - 8 * it.s * u); ctx.lineTo(w * 0.6, -hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e9dcc2'; ctx.fillRect(w * 0.18, -hgt - 17 * it.s * u, w * 0.3, 17 * it.s * u);
      ctx.fillStyle = '#33424e';
      ctx.beginPath(); ctx.moveTo(w * 0.12, -hgt - 17 * it.s * u); ctx.lineTo(w * 0.33, -hgt - 31 * it.s * u);
      ctx.lineTo(w * 0.54, -hgt - 17 * it.s * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(w * 0.26, -hgt - 13 * it.s * u, w * 0.14, 6 * it.s * u);
      ctx.fillRect(-w * 0.16, -hgt * 0.78, w * 0.2, hgt * 0.5);
    } else if (it.kind === 'ship') {
      // Container ship: long hull, stacked boxes, bridge tower, foam wake.
      const w = 105 * it.s * u, hull = 9 * it.s * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(1.2, 2 * u);
      ctx.beginPath(); ctx.moveTo(-w * 0.5, 2.5 * u); ctx.lineTo(-w * 0.95, 7 * u);
      ctx.moveTo(w * 0.5, 2.5 * u); ctx.lineTo(w * 0.8, 6 * u); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 3 * u, w * 0.56, 3.4 * u, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8c3a30';
      ctx.beginPath(); ctx.moveTo(-w / 2, -hull); ctx.lineTo(w * 0.42, -hull); ctx.lineTo(w / 2, -hull * 0.35);
      ctx.lineTo(w * 0.4, 0); ctx.lineTo(-w * 0.44, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d2a24'; ctx.fillRect(-w / 2, -hull, w * 0.92, hull * 0.3);
      const cont = ['#c94f38', '#2a7f9e', '#e0a32e', '#3e8f5a', '#7a5aa0'];
      for (let row = 0; row < 2; row++) for (let i = 0; i < 5; i++) {
        ctx.fillStyle = cont[(i + row * 2) % 5];
        ctx.fillRect(-w * 0.44 + i * w * 0.145, -hull - (row + 1) * 5.6 * it.s * u, w * 0.135, 5.2 * it.s * u);
      }
      ctx.fillStyle = '#eef2f4'; ctx.fillRect(w * 0.30, -hull - 17 * it.s * u, w * 0.13, 17 * it.s * u);
      ctx.fillStyle = '#22303c'; ctx.fillRect(w * 0.30, -hull - 17 * it.s * u, w * 0.13, 4.5 * it.s * u);
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(w * 0.32, -hull - 11 * it.s * u, w * 0.09, 3 * it.s * u);
    } else if (it.kind === 'pier') {
      // Timber pier deck receding over the water: flat trapezoid, plank lines, lamp.
      const len = 16 * it.s * u, wid = 40 * it.s * u;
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
      ctx.fillStyle = '#c94f38'; ctx.fillRect(-9 * u, -len - 4 * u, 11 * u, 6 * u);
      ctx.fillStyle = '#2a7f9e'; ctx.fillRect(3 * u, -len - 3 * u, 10 * u, 5.5 * u);
      ctx.fillStyle = '#e0a32e'; ctx.fillRect(-8 * u, -len - 9 * u, 10 * u, 5 * u);
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, u);
      ctx.beginPath(); ctx.moveTo(wid * 0.22, -len); ctx.lineTo(wid * 0.22, -len - 8 * u); ctx.stroke();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(wid * 0.22, -len - 9 * u, 2.4 * u, 0, 7); ctx.fill();
    } else if (it.kind === 'hangar') {
      // Gabled hangar, not a dome: corrugated walls, pitched roof with ridge cap,
      // big segmented door under the gable, side wall receding to the right.
      const w = 46 * it.s * u, wall = 14 * it.s * u, peak = 24 * it.s * u, dep = 11 * it.s * u;
      ctx.fillStyle = '#9db4c0'; // side wall in shade
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 + dep, -dep * 0.45);
      ctx.lineTo(w / 2 + dep, -wall - dep * 0.45); ctx.lineTo(w / 2, -wall); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d7d90'; // side roof slope
      ctx.beginPath(); ctx.moveTo(w / 2, -wall); ctx.lineTo(0, -peak);
      ctx.lineTo(dep, -peak - dep * 0.45); ctx.lineTo(w / 2 + dep, -wall - dep * 0.45); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d7dee2'; ctx.fillRect(-w / 2, -wall, w, wall); // front wall
      ctx.strokeStyle = 'rgba(90,110,125,0.45)'; ctx.lineWidth = Math.max(0.8, 0.8 * u);
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * w * 0.14, -wall); ctx.lineTo(i * w * 0.14, 0); ctx.stroke(); }
      ctx.fillStyle = '#7fa6bd'; // front gable
      ctx.beginPath(); ctx.moveTo(-w / 2, -wall); ctx.lineTo(0, -peak); ctx.lineTo(w / 2, -wall); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.35)'; // sunlit gable slope
      ctx.beginPath(); ctx.moveTo(0, -peak); ctx.lineTo(w / 2, -wall); ctx.lineTo(0, -wall); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3d5a6e'; ctx.lineWidth = Math.max(1.2, 2 * u); ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-w * 0.56, -wall); ctx.lineTo(0, -peak - 1.5 * u); ctx.lineTo(w * 0.56, -wall); ctx.stroke();
      ctx.fillStyle = '#e63946'; ctx.fillRect(-w / 2, -wall - 1.2 * u, w, 2.4 * u); // eaves stripe
      ctx.fillStyle = '#274b63'; ctx.fillRect(-w * 0.32, -wall * 0.94, w * 0.64, wall * 0.94); // door
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, u);
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * w * 0.128, -wall * 0.94); ctx.lineTo(i * w * 0.128, 0); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-w * 0.32, -wall * 0.47); ctx.lineTo(w * 0.32, -wall * 0.47); ctx.stroke();
      ctx.strokeStyle = 'rgba(39,75,99,0.8)'; ctx.lineWidth = Math.max(1, 1.4 * u);
      ctx.strokeRect(-w * 0.32, -wall * 0.94, w * 0.64, wall * 0.94);
      ctx.fillStyle = '#ffd98a';
      for (const dx of [-0.45, 0.38]) ctx.fillRect(dx * w, -wall * 0.82, w * 0.07, wall * 0.24);
    } else if (it.kind === 'windsock') {
      // Orange sock streaming east: the cargo-drift wind, made visible.
      const hgt = 20 * it.s * u, seg = 6.2 * it.s * u;
      ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = Math.max(1.5, 2.4 * it.s * u);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -hgt); ctx.stroke();
      const wave = Math.sin(t * 5 + it.x) * 2.2 * u;
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ff7b2a';
        const x0 = i * seg, r0 = (4.4 - i * 0.9) * it.s * u;
        ctx.beginPath();
        ctx.moveTo(x0, -hgt - r0 + wave * i * 0.22); ctx.lineTo(x0 + seg, -hgt - r0 + 0.9 * it.s * u + wave * (i + 1) * 0.22);
        ctx.lineTo(x0 + seg, -hgt + r0 - 0.9 * it.s * u + wave * (i + 1) * 0.22); ctx.lineTo(x0, -hgt + r0 + wave * i * 0.22);
        ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'lighthouse') {
      const hgt = 58 * it.s * u, w = 11 * it.s * u;
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#d92b3a' : '#fff8ec'; ctx.fillRect(-w / 2 + i * u * 0.3, -hgt * (i + 1) / 5, w - i * u * 0.6, hgt / 5); }
      ctx.strokeStyle = 'rgba(60,40,40,0.55)'; ctx.lineWidth = Math.max(1, u * 0.7);
      ctx.strokeRect(-w / 2, -hgt, w, hgt);
      ctx.fillStyle = '#22303c'; ctx.fillRect(-w * 0.16, -hgt * 0.30, w * 0.32, hgt * 0.30); // door
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(-w * 0.14, -hgt * 0.72, w * 0.28, hgt * 0.10);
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
      const hgt = 32 * it.s * u, w = 19 * it.s * u;
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(-w * 0.22, -hgt, w * 0.44, hgt);
      ctx.fillStyle = '#274b63'; ctx.fillRect(-w / 2, -hgt - 9 * u, w, 9 * u);
      ctx.fillStyle = '#aee3ff'; ctx.fillRect(-w / 2 + 2 * u, -hgt - 7.5 * u, w - 4 * u, 5 * u);
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(0, -hgt - 11 * u, 2.2 * u, 0, 7); ctx.fill();
    } else if (it.kind === 'boat') {
      const w = 46 * it.s * u, m = 31 * it.s * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(1, 2 * u);
      ctx.beginPath(); ctx.moveTo(-w * 0.5, 2 * u); ctx.lineTo(-w * 1.3, 6.5 * u);
      ctx.moveTo(w * 0.5, 2 * u); ctx.lineTo(w * 1.15, 6 * u); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 2.5 * u, w * 0.58, 3 * u, 0, 0, 7); ctx.fill();
      ctx.fillStyle = it.hue < 0.5 ? '#b84a39' : '#2a7f9e';
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.lineTo(w * 0.36, -5.5 * it.s * u); ctx.lineTo(-w * 0.36, -5.5 * it.s * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f7efdc'; ctx.fillRect(-w * 0.36, -6.5 * it.s * u, w * 0.72, 2 * it.s * u);
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, 1.5 * u);
      ctx.beginPath(); ctx.moveTo(0, -5 * u); ctx.lineTo(0, -m); ctx.stroke();
      const sail = ctx.createLinearGradient(0, -m, 0, 0);
      sail.addColorStop(0, '#fffdf4'); sail.addColorStop(1, '#f2ddba');
      ctx.fillStyle = sail;
      ctx.beginPath(); ctx.moveTo(0, -m); ctx.lineTo(15 * it.s * u, -6 * u); ctx.lineTo(0, -6 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f6e7ce';
      ctx.beginPath(); ctx.moveTo(0, -m * 0.84); ctx.lineTo(-13 * it.s * u, -6 * u); ctx.lineTo(0, -6 * u); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.moveTo(0, -m); ctx.lineTo(9 * it.s * u, -m + 2.4 * u); ctx.lineTo(0, -m + 4.8 * u); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawClouds(s) {
    const list = s.clouds.map((c) => ({ c, p: project(c.x, c.y, c.z) })).filter((o) => o.p && o.p.d < 7000)
      .sort((a, b) => b.p.d - a.p.d);
    for (const { c, p } of list) {
      const w = c.s * p.scale, h = w * 0.30;
      if (w < 8) continue;
      // Golden-hour cloud: peach-pink belly, cream body, gold crowns toward the sun.
      ctx.fillStyle = 'rgba(232,170,150,0.80)';
      for (const [ox, oy, r] of [[-0.30, 0.16, 0.34], [0.02, 0.20, 0.44], [0.34, 0.14, 0.34]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.35, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,248,232,0.95)';
      for (const [ox, oy, r] of [[-0.32, 0.02, 0.34], [0, -0.16, 0.46], [0.34, 0.0, 0.36], [0.1, 0.08, 0.4]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.5, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,214,140,0.80)';
      for (const [ox, oy, r] of [[-0.08, -0.30, 0.26], [0.24, -0.16, 0.2]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.3, 0, 0, 7); ctx.fill();
      }
    }
  }

  function drawCrate(s) {
    const c = s.crate; if (!c) return;
    const p = project(c.x, c.y, c.z); if (!p) return;
    const u = clamp(p.scale * 2.1, 0.3, 26);
    ctx.save(); ctx.translate(p.x, p.y);
    if (!c.landed) { // parachute: red/white gores, scalloped hem, shroud lines
      const R = 8.6 * u, cy2 = -9 * u;
      for (let i = 0; i < 7; i++) {
        const a0 = Math.PI + (i / 7) * Math.PI, a1 = Math.PI + ((i + 1) / 7) * Math.PI;
        ctx.fillStyle = i % 2 ? '#fff8ec' : '#e63946';
        ctx.beginPath(); ctx.moveTo(0, cy2);
        ctx.arc(0, cy2, R, a0, a1); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(90,20,30,0.65)'; ctx.lineWidth = Math.max(1, u * 0.4);
      ctx.beginPath(); ctx.arc(0, cy2, R, Math.PI, 0); ctx.stroke();
      for (let i = 0; i < 7; i++) { // scalloped hem
        const hx = -R + ((i + 0.5) / 7) * 2 * R;
        ctx.fillStyle = i % 2 ? '#e63946' : '#fff8ec';
        ctx.beginPath(); ctx.arc(hx, cy2, R / 7, 0, Math.PI); ctx.fill();
      }
      ctx.fillStyle = '#ffd94d'; // vent cap
      ctx.beginPath(); ctx.arc(0, cy2 - R + 0.6 * u, 1.5 * u, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(30,40,50,0.85)'; ctx.lineWidth = Math.max(1, u * 0.35);
      ctx.beginPath();
      for (const fx of [-1, -0.5, 0, 0.5, 1]) {
        ctx.moveTo(fx * R, cy2 + (fx === 0 ? 0.8 * u : 0));
        ctx.lineTo(Math.sign(fx) * 2.4 * u, -2.4 * u);
      }
      ctx.stroke();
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

  /** The player's aircraft in a rear three-quarter chase view: nose up-right,
   *  tail low-left, near wing large, far wing foreshortened, fin seen from the
   *  side — a perspective aeroplane, not a top-down diagram. */
  function drawAircraft(s, t) {
    // Winged ground shadow thrown south-west by the low sun, fading with height.
    const sh = project(s.x - 42, groundHeight(s.x, s.z) + 1, s.z - 42);
    if (sh) {
      const a = clamp(0.42 - (s.y - groundHeight(s.x, s.z)) / 900, 0.10, 0.42);
      ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(-s.bank * 0.7);
      ctx.fillStyle = `rgba(18,38,34,${a})`;
      const sw = clamp(sh.scale * 34, 6, 120);
      ctx.beginPath(); ctx.ellipse(0, 0, sw, sw * 0.20, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, sw * 0.10, sw * 0.16, sw * 0.42, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
    const ax = cx, ay = cy + H * 0.175 - s.pitch * H * 0.10;
    const u = H / 720;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(-s.bank * 0.88);
    const wing = (rootA, tipA, tipB, rootB, dark) => {
      const grad = ctx.createLinearGradient(rootA[0] * u, rootA[1] * u, tipA[0] * u, tipA[1] * u);
      grad.addColorStop(0, dark ? '#c92a3a' : '#e63946'); grad.addColorStop(0.80, dark ? '#c92a3a' : '#e63946');
      grad.addColorStop(0.82, '#fff8ec'); grad.addColorStop(1, '#fff8ec');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(rootA[0] * u, rootA[1] * u); ctx.lineTo(tipA[0] * u, tipA[1] * u);
      ctx.lineTo(tipB[0] * u, tipB[1] * u); ctx.lineTo(rootB[0] * u, rootB[1] * u);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,10,20,0.5)'; ctx.lineWidth = 2 * u; ctx.stroke();
      // Aileron hinge line along the trailing edge.
      ctx.strokeStyle = 'rgba(90,10,20,0.35)'; ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.moveTo((rootB[0] + (tipB[0] - rootB[0]) * 0.25) * u, (rootB[1] + (tipB[1] - rootB[1]) * 0.25 - 4) * u);
      ctx.lineTo((rootB[0] + (tipB[0] - rootB[0]) * 0.92) * u, (rootB[1] + (tipB[1] - rootB[1]) * 0.92 - 4) * u);
      ctx.stroke();
    };
    const roundel = (x, y, r) => {
      ctx.fillStyle = '#fff8ec'; ctx.beginPath(); ctx.arc(x * u, y * u, r * u, 0, 7); ctx.fill();
      ctx.fillStyle = '#1d6fb8'; ctx.beginPath(); ctx.arc(x * u, y * u, r * 0.68 * u, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(x * u, y * u, r * 0.32 * u, 0, 7); ctx.fill();
    };
    // Damage smoke first, so the trail pours out BEHIND the airframe: dark puffs
    // from the cowl streaming back-left past the fin and beyond the near wingtip.
    if (s.damage > 35) {
      for (let i = 0; i < 10; i++) {
        const f = i / 9;
        const px2 = (24 - f * 220 + Math.sin(t * 7 + i * 1.3) * 5) * u;
        const py2 = (-72 + f * 116 + Math.cos(t * 6 + i) * 4) * u;
        const rr = (7 + i * 3.2) * u * (0.6 + s.damage / 100);
        ctx.fillStyle = `rgba(45,48,55,${0.72 - i * 0.05})`;
        ctx.beginPath(); ctx.arc(px2, py2, rr, 0, 7); ctx.fill();
        ctx.fillStyle = `rgba(120,124,132,${0.35 - i * 0.025})`;
        ctx.beginPath(); ctx.arc(px2 + rr * 0.3, py2 - rr * 0.35, rr * 0.55, 0, 7); ctx.fill();
      }
    }
    // Far wing (right, foreshortened, in shade) then near wing (left, large, sunlit).
    wing([16, -26], [198, -66], [190, -40], [26, 2], true);
    roundel(146, -44, 11);
    ctx.fillStyle = '#2dff6a'; ctx.beginPath(); ctx.arc(194 * u, -53 * u, 5.5 * u, 0, 7); ctx.fill();
    wing([-8, -2], [-214, 52], [-206, 82], [-20, 30], false);
    roundel(-158, 56, 13);
    ctx.save(); ctx.translate(-96 * u, 40 * u); ctx.rotate(0.24);
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.font = `900 ${14 * u}px system-ui,sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText('HBR-8', 0, 0); ctx.restore();
    ctx.fillStyle = '#ff2d2d'; ctx.beginPath(); ctx.arc(-210 * u, 67 * u, 6 * u, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-210 * u, 67 * u, 2.4 * u, 0, 7); ctx.fill();
    // Tailplane at the low-left tail + side-on fin with harbour stripe.
    ctx.fillStyle = '#c92a3a';
    ctx.beginPath(); ctx.moveTo(-34 * u, 78 * u); ctx.lineTo(-108 * u, 56 * u); ctx.lineTo(-100 * u, 74 * u); ctx.lineTo(-28 * u, 92 * u); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-30 * u, 84 * u); ctx.lineTo(34 * u, 102 * u); ctx.lineTo(28 * u, 116 * u); ctx.lineTo(-26 * u, 98 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(-60 * u, 92 * u); ctx.lineTo(-74 * u, 24 * u); ctx.lineTo(-44 * u, 32 * u); ctx.lineTo(-30 * u, 88 * u); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,10,20,0.5)'; ctx.lineWidth = 2 * u; ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.moveTo(-66 * u, 50 * u); ctx.lineTo(-40 * u, 56 * u); ctx.lineTo(-37 * u, 70 * u); ctx.lineTo(-63 * u, 64 * u); ctx.closePath(); ctx.fill();
    roundel(-53, 42, 7);
    // Fuselage: tapered body along the nose-to-tail diagonal, warm sun side right.
    const body = ctx.createLinearGradient(-34 * u, 0, 52 * u, 0);
    body.addColorStop(0, '#9c1e2e'); body.addColorStop(0.55, '#e63946'); body.addColorStop(1, '#f2685c');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(38 * u, -84 * u);
    ctx.quadraticCurveTo(58 * u, -40 * u, 40 * u, 6 * u);
    ctx.quadraticCurveTo(24 * u, 52 * u, -24 * u, 94 * u);
    ctx.quadraticCurveTo(-40 * u, 100 * u, -44 * u, 88 * u);
    ctx.quadraticCurveTo(-34 * u, 40 * u, -22 * u, -6 * u);
    ctx.quadraticCurveTo(-12 * u, -52 * u, 14 * u, -80 * u);
    ctx.quadraticCurveTo(28 * u, -92 * u, 38 * u, -84 * u);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,10,20,0.55)'; ctx.lineWidth = 2.2 * u; ctx.stroke();
    // Gold rim light down the sun side + white cheatline along the flank.
    ctx.strokeStyle = 'rgba(255,214,130,0.85)'; ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(40 * u, -78 * u); ctx.quadraticCurveTo(56 * u, -38 * u, 38 * u, 8 * u); ctx.stroke();
    ctx.strokeStyle = '#fff8ec'; ctx.lineWidth = 7 * u;
    ctx.beginPath(); ctx.moveTo(-26 * u, 30 * u); ctx.quadraticCurveTo(2 * u, 44 * u, 30 * u, 30 * u); ctx.stroke();
    // Canopy glass tilted with the fuselage, sky reflection + pilot helmet.
    const glass = ctx.createLinearGradient(0, -70 * u, 0, 0);
    glass.addColorStop(0, '#cdeffd'); glass.addColorStop(0.55, '#5aa8d4'); glass.addColorStop(1, '#2a6b9e');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(16 * u, -38 * u, 21 * u, 40 * u, 0.41, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,80,0.6)'; ctx.lineWidth = 2 * u; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(6 * u, -56 * u, 6.5 * u, 16 * u, 0.41, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,214,130,0.75)';
    ctx.beginPath(); ctx.ellipse(27 * u, -48 * u, 4.5 * u, 13 * u, 0.41, 0, 7); ctx.fill();
    ctx.fillStyle = '#274b63'; ctx.beginPath(); ctx.arc(10 * u, -18 * u, 10 * u, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.fillRect(0, -23 * u, 20 * u, 4 * u);
    // Prop blur disc tilted across the nose + spinner.
    const propR = 66 * u, spin = t * (14 + s.throttle * 46);
    ctx.save(); ctx.translate(38 * u, -84 * u); ctx.rotate(0.41);
    ctx.strokeStyle = `rgba(255,244,214,${0.22 + s.throttle * 0.24})`; ctx.lineWidth = 12 * u;
    ctx.beginPath(); ctx.ellipse(0, 0, propR, propR * 0.30, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,50,60,0.55)'; ctx.lineWidth = 6.5 * u;
    for (let i = 0; i < 2; i++) {
      const a = spin + i * Math.PI;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * -propR, Math.sin(a) * -propR * 0.30);
      ctx.lineTo(Math.cos(a) * propR, Math.sin(a) * propR * 0.30); ctx.stroke();
    }
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.ellipse(0, 0, 10 * u, 7 * u, 0, 0, 7); ctx.fill();
    ctx.restore();
    // Cargo crate slung under the belly until dropped.
    if (s.cargoReady) {
      ctx.save(); ctx.translate(-4 * u, 58 * u); ctx.rotate(0.41);
      ctx.fillStyle = '#b07a3f'; ctx.fillRect(-22 * u, -13 * u, 44 * u, 27 * u);
      ctx.strokeStyle = '#7a5327'; ctx.lineWidth = 3 * u; ctx.strokeRect(-22 * u, -13 * u, 44 * u, 27 * u);
      ctx.fillStyle = '#fff3b0'; ctx.font = `900 ${15 * u}px system-ui,sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('CARGO', 0, 6 * u); ctx.restore();
    }
    // Gear legs + wheels when down.
    if (s.gear) {
      ctx.strokeStyle = '#39424c'; ctx.lineWidth = 6 * u;
      for (const [lx, ly, wx, wy] of [[-18, 34, -44, 92], [26, 26, 40, 88]]) {
        ctx.beginPath(); ctx.moveTo(lx * u, ly * u); ctx.lineTo(wx * u, wy * u); ctx.stroke();
        ctx.fillStyle = '#14181d'; ctx.beginPath(); ctx.ellipse(wx * u, (wy + 9) * u, 11 * u, 15 * u, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#cfd8dc'; ctx.beginPath(); ctx.arc(wx * u, (wy + 9) * u, 4.5 * u, 0, 7); ctx.fill();
      }
    }
    // Wingtip vortices when banked hard: the turn made visible.
    if (Math.abs(s.bank) > 0.32) {
      ctx.strokeStyle = `rgba(255,248,232,${0.18 + Math.abs(s.bank) * 0.24})`; ctx.lineWidth = 2.8 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-210 * u, 67 * u); ctx.quadraticCurveTo(-222 * u, 104 * u, -204 * u, 142 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(194 * u, -53 * u); ctx.quadraticCurveTo(206 * u, -18 * u, 190 * u, 18 * u); ctx.stroke();
    }
    // Exhaust puffs at high throttle, streaming back past the tail.
    if (s.throttle > 0.55) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(240,238,230,${0.20 - i * 0.04})`;
        ctx.beginPath(); ctx.arc((-30 - i * 16 + Math.sin(t * 11 + i * 2) * 4) * u, (66 + i * 15) * u, (6 + i * 3.4) * u, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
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
      ['FUEL', s.fuel < 25, '#ffb703'],
      ['CARGO', s.cargoReady || !!(s.crate && !s.crate.landed), s.cargoReady ? '#6fd3ff' : '#ffb703']];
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
      RINGS.forEach((r, i) => drawRing(r, i === s.ring, i < s.ringsHit, t, i, s.ring));
    }
    drawCrate(s);
    drawClouds(s);
    if (s.camera === 'cockpit') drawCockpit(s, t); else drawAircraft(s, t);
    // Golden-hour grade: warm wash + gentle vignette over the scene (HUD stays crisp).
    const vg = ctx.createRadialGradient(W / 2, H * 0.44, H * 0.42, W / 2, H * 0.5, H * 0.98);
    vg.addColorStop(0, 'rgba(255,196,110,0.05)'); vg.addColorStop(0.72, 'rgba(120,70,60,0.05)');
    vg.addColorStop(1, 'rgba(46,30,58,0.24)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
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
