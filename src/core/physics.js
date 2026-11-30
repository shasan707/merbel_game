// Deterministic physics, shot helpers and wear model (no DOM, no Three.js).
import { clamp } from './util.js';
import { CFG } from './config.js';
import { RIM_MIN, TREES, WORLD, rimR } from './world.js';

/* =====================================================================
   PHYSICS  (pure & deterministic: + − × ÷ √ only)
   marble = { x, z, vx, vz, cap, out }   cap = in the khop, out = not on the field
   ===================================================================== */
export function bowlY(d) { if (d >= CFG.holeR) return 0; const k = d / CFG.holeR; return -CFG.holeDepth * (1 - k * k); }
// deterministic helpers (polynomials / multiply only — identical results on every JS engine)
const dsin = (x) => { const x2 = x * x; return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72)))); };   // |x| ≤ 0.6
const dcos = (x) => { const x2 = x * x; return 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56))); };
const hash2 = (x, z) => { const v = (x * 12.9898 + z * 78.233) * 437.5853; return v - Math.floor(v); };
const RIM_EPS = 0.02, RIM_CE = dcos(RIM_EPS), RIM_SE = dsin(RIM_EPS);
function frictionAt(x, z, d) {
  if (d < CFG.holeR) return CFG.decelHole;
  let f = CFG.decelMud;
  for (const g of WORLD.grass) {
    const dx = x - g.x, dz = z - g.z, e = dx * dx + dz * dz;
    if (e < g.r * g.r) { const t = 1 - Math.sqrt(e) / g.r; f = Math.max(f, CFG.decelMud + (CFG.decelGrass - CFG.decelMud) * Math.min(1, t * 2.5)); }
  }
  // rough, lumpy strip along the border: marbles can't glide along the wall
  if (d > RIM_MIN - 2.4) {
    const t = clamp((d - (rimR(x / d, z / d) - 2.4)) / 2.4, 0, 1);
    f += CFG.rimRough * t;
  }
  return f;
}
// irregular mud border (+ the half-buried bricks along it); low = the marble is near the ground
function rimCollide(m, i, d, ev, low) {
  const R = CFG.R, nx = m.x / d, nz = m.z / d, lim = rimR(nx, nz) - R;
  if (d > lim) {
    // local wall normal from the border shape (sample the border a little either side)
    const ax = nx * RIM_CE - nz * RIM_SE, az = nx * RIM_SE + nz * RIM_CE;
    const bx = nx * RIM_CE + nz * RIM_SE, bz = -nx * RIM_SE + nz * RIM_CE;
    const ra = rimR(ax, az), rb = rimR(bx, bz);
    let tx = ax * ra - bx * rb, tz = az * ra - bz * rb; const tl = Math.sqrt(tx * tx + tz * tz) || 1; tx /= tl; tz /= tl;
    let Nx = tz, Nz = -tx; if (Nx * nx + Nz * nz < 0) { Nx = -Nx; Nz = -Nz; }   // outward normal
    const vn = m.vx * Nx + m.vz * Nz;
    if (vn > 0) {
      // rough dirt: weak bounce, scrubbed sliding speed, and an irregular kick
      const vtx = m.vx - vn * Nx, vtz = m.vz - vn * Nz;
      let ox = vtx * CFG.wallScrub - CFG.wallRest * vn * Nx, oz = vtz * CFG.wallScrub - CFG.wallRest * vn * Nz;
      const j = (hash2(m.x, m.z) - 0.5) * 2 * CFG.wallJitter, cj = dcos(j), sj = dsin(j);
      const rx = ox * cj - oz * sj, rz = ox * sj + oz * cj;
      if (rx * Nx + rz * Nz < 0) { ox = rx; oz = rz; }   // keep the kick only if it still points back into the field
      m.vx = ox; m.vz = oz;
      if (ev) ev.push({ t: 'wall', i, s: vn, x: m.x, z: m.z });
    }
    m.x = nx * lim; m.z = nz * lim;
  }
  if (!low) return;
  const RB = WORLD.rimBricks;
  for (let k = 0; k < RB.length; k++) {
    const b = RB[k], dx = m.x - b.x, dz = m.z - b.z, rr = R + b.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      const dd = Math.sqrt(d2) || 1e-6, bnx = dx / dd, bnz = dz / dd, vn = m.vx * bnx + m.vz * bnz;
      if (vn < 0) { m.vx -= (1 + CFG.brickRest) * vn * bnx; m.vz -= (1 + CFG.brickRest) * vn * bnz; if (ev) ev.push({ t: 'brick', i, s: -vn, x: b.x + bnx * b.r, z: b.z + bnz * b.r }); }
      m.x = b.x + bnx * rr; m.z = b.z + bnz * rr;
    }
  }
}
function brickCollide(m, i, ev) {
  const B = WORLD.bricks, R = CFG.R;
  for (let k = 0; k < B.length; k++) {
    const b = B[k], dx = m.x - b.x, dz = m.z - b.z, rr = R + b.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      const dd = Math.sqrt(d2) || 1e-6, nx = dx / dd, nz = dz / dd, vn = m.vx * nx + m.vz * nz;
      if (vn < 0) { m.vx -= (1 + CFG.brickRest) * vn * nx; m.vz -= (1 + CFG.brickRest) * vn * nz; if (ev) ev.push({ t: 'brick', i, s: -vn, x: b.x + nx * b.r, z: b.z + nz * b.r }); }
      m.x = b.x + nx * rr; m.z = b.z + nz * rr;
    }
  }
}
/* A soft lump in the way — a মাটির ঢিপলা (dirt clod) or a tree root.
   (cx, cz) = the nearest point of its core, rr = contact distance, h = how tall it is.
   Slow marbles bounce off dully at a lumpy angle; fast ones ride up and hop over, losing momentum.
   A marble that has come down right on top of it just rolls off. */
function bumpOff(m, i, cx, cz, rr, h, rest, ev, kind) {
  let dx = m.x - cx, dz = m.z - cz; const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return;
  let dd = Math.sqrt(d2); if (dd < 1e-6) { dx = 1; dz = 0; dd = 1; }
  const nx = dx / dd, nz = dz / dd, vn = m.vx * nx + m.vz * nz;
  if (vn < 0) {
    const vin = -vn, tx = m.vx - vn * nx, tz = m.vz - vn * nz;
    if (d2 < rr * rr * 0.3) { m.vx = tx; m.vz = tz; }                      // on top: just roll off
    else {
      const j = (hash2(m.x, m.z) - 0.5) * 2 * CFG.bumpJitter, cj = dcos(j), sj = dsin(j);
      const hop = vin > CFG.hopV * Math.sqrt(h / 0.3);
      let ox, oz;
      if (hop) { ox = tx * CFG.hopKeepT + vn * nx * CFG.hopKeepN; oz = tz * CFG.hopKeepT + vn * nz * CFG.hopKeepN; }
      else { ox = tx * CFG.clodScrub - rest * vn * nx; oz = tz * CFG.clodScrub - rest * vn * nz; }
      const rx = ox * cj - oz * sj, rz = ox * sj + oz * cj;
      if (hop || rx * nx + rz * nz > 0) { ox = rx; oz = rz; }
      m.vx = ox; m.vz = oz;
      if (ev) ev.push({ t: 'bump', i, s: vin, x: cx + nx * (rr - CFG.R), z: cz + nz * (rr - CFG.R), kind, hop });
      if (hop) { const vy = vin * CFG.hopK; m.vy = vy < CFG.hopMax ? vy : CFG.hopMax; m.y = h * 0.5; return; }
    }
  }
  m.x = cx + nx * rr; m.z = cz + nz * rr;
}
function obstacleCollide(m, i, ev) {
  const C = WORLD.clods, R = CFG.R;
  for (let k = 0; k < C.length && m.vy === 0; k++) { const c = C[k]; bumpOff(m, i, c.x, c.z, R + c.r, c.h, CFG.clodRest, ev, 'clod'); }
  for (let k = 0; k < TREES.length && m.vy === 0; k++) {
    const t = TREES[k], ex = m.x - t.x, ez = m.z - t.z;
    if (ex * ex + ez * ez > t.b2) continue;
    for (let q = 0; q < t.segs.length && m.vy === 0; q++) {
      const s = t.segs[q];
      let u = ((m.x - s.ax) * s.ex + (m.z - s.az) * s.ez) / s.l2; u = u < 0 ? 0 : u > 1 ? 1 : u;
      bumpOff(m, i, s.ax + s.ex * u, s.az + s.ez * u, R + s.r, s.h, CFG.rootRest, ev, 'root');
    }
  }
}
export function physStep(ms, dt, ev) {
  const R = CFG.R, HR = CFG.holeR, HR2 = HR * HR, n = ms.length;
  for (let i = 0; i < n; i++) {
    const m = ms[i];
    if (m.cap || m.out) continue;
    if (m.vy !== 0 || m.y > 0) {
      // in the air: a lofted throw or a hop off a clod / root
      m.vy -= CFG.g * dt;
      const k = 1 - CFG.airDrag * dt; m.vx *= k; m.vz *= k;
      m.x += m.vx * dt; m.z += m.vz * dt; m.y += m.vy * dt;
      const d = Math.sqrt(m.x * m.x + m.z * m.z), gl = d < HR ? bowlY(d) : 0;
      if (m.y <= gl) {
        // touch-down on soft dirt: a dull thud, a small bounce, most of the speed soaked up
        const imp = -m.vy;
        if (imp > CFG.landMin) { m.vy = imp * CFG.landBounce; m.y = gl; m.vx *= CFG.landKeep; m.vz *= CFG.landKeep; }
        else { m.vy = 0; m.y = 0; m.vx *= CFG.landRoll; m.vz *= CFG.landRoll; }
        if (ev) ev.push({ t: 'land', i, s: imp, x: m.x, z: m.z });
      }
      if (d > RIM_MIN - R) rimCollide(m, i, d, ev, m.y < 0.25);
      if (m.y < 0.2) brickCollide(m, i, ev);
      continue;
    }
    let d = Math.sqrt(m.x * m.x + m.z * m.z);
    if (d < HR && d > 1e-5) {
      const slope = 2 * CFG.holeDepth * d / HR2;
      const a = (5 / 7) * CFG.g * slope / Math.sqrt(1 + slope * slope);
      m.vx -= a * (m.x / d) * dt; m.vz -= a * (m.z / d) * dt;
    }
    let sp = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
    if (sp > 0) {
      const dec = (frictionAt(m.x, m.z, d) + CFG.drag * sp) * dt;
      if (sp <= dec) { m.vx = 0; m.vz = 0; sp = 0; } else { const k = (sp - dec) / sp; m.vx *= k; m.vz *= k; sp -= dec; }
    }
    m.x += m.vx * dt; m.z += m.vz * dt;
    d = Math.sqrt(m.x * m.x + m.z * m.z);
    if (d < HR * 0.75) {
      const h = -bowlY(d);
      if (sp * sp < (10 / 7) * CFG.g * h * 0.8) { m.cap = true; m.vx = 0; m.vz = 0; if (ev) ev.push({ t: 'hole', i }); continue; }
    }
    brickCollide(m, i, ev);
    obstacleCollide(m, i, ev);   // clods & roots first — the boundary always has the last word
    if (d > RIM_MIN - R - 0.6) { const dn = Math.sqrt(m.x * m.x + m.z * m.z); rimCollide(m, i, dn, ev, true); }
    if (sp < CFG.stopSpeed && d >= HR && m.vy === 0) { m.vx = 0; m.vz = 0; }
  }
  // marble ↔ marble (3D: a lofted marble can come down right on top of another one)
  for (let i = 0; i < n; i++) {
    const a = ms[i]; if (a.cap || a.out) continue;
    const aAir = a.vy !== 0 || a.y > 0;
    for (let j = i + 1; j < n; j++) {
      const b = ms[j]; if (b.cap || b.out) continue;
      const bAir = b.vy !== 0 || b.y > 0;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz, md = 2 * R;
      if (d2 < md * md && d2 > 1e-12) {
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (vn < 0) {
          const si = Math.sqrt(a.vx * a.vx + a.vz * a.vz + a.vy * a.vy), sj = Math.sqrt(b.vx * b.vx + b.vz * b.vz + b.vy * b.vy);
          const jimp = -(1 + CFG.rest) * vn / 2;
          a.vx -= jimp * nx; a.vz -= jimp * nz; b.vx += jimp * nx; b.vz += jimp * nz;
          if (aAir) a.vy -= jimp * ny;   // a marble on the ground can't be pushed into it — the dirt takes that part
          if (bAir) b.vy += jimp * ny;
          if (ev) ev.push({ t: 'hit', i, j, s: -vn, si, sj, x: a.x + nx * R, y: a.y + ny * R, z: a.z + nz * R, air: aAir || bAir });
        }
        const pen = (md - d) / 2;
        a.x -= nx * pen; a.z -= nz * pen; b.x += nx * pen; b.z += nz * pen;
        if (aAir) a.y -= ny * pen;
        if (bAir) b.y += ny * pen;
      }
    }
  }
}
const cloneMs = (ms) => ms.map((m) => ({ x: m.x, z: m.z, y: m.y, vx: m.vx, vz: m.vz, vy: m.vy, cap: m.cap, out: m.out }));
export function isRest(ms) {
  const HR2 = CFG.holeR * CFG.holeR;
  for (const m of ms) {
    if (m.cap || m.out) continue;
    if (m.vx !== 0 || m.vz !== 0 || m.vy !== 0 || m.y !== 0) return false;
    if (m.x * m.x + m.z * m.z < HR2) return false;
  }
  return true;
}
export function simulateShot(ms0, shooter, vx, vz, vy = 0, maxSteps = 1100) {
  const ms = cloneMs(ms0); ms[shooter].vx = vx; ms[shooter].vz = vz; ms[shooter].vy = vy;
  const ev = [];
  for (let s = 0; s < maxSteps; s++) { physStep(ms, CFG.dt, ev); if (isRest(ms)) break; }
  return { ms, ev };
}
export const shotSpeed = (p) => CFG.minShot + (CFG.maxShot - CFG.minShot) * Math.pow(clamp(p, 0, 1), 1.25);
/* দুই আঙুলে তুলে মারা — the lofted throw: launched at ~47°, sails over clods, roots and marbles,
   lands with a soft thud and rolls on a little. */
export const LOFT = { ang: 0.82, min: 1.6, max: 10.5 };
const LOFT_C = Math.cos(LOFT.ang), LOFT_S = Math.sin(LOFT.ang);
const loftSpeed = (p) => LOFT.min + (LOFT.max - LOFT.min) * Math.pow(clamp(p, 0, 1), 1.1);
export function shotVel(dx, dz, p, loft) {
  if (!loft) { const v = shotSpeed(p); return { vx: dx * v, vz: dz * v, vy: 0 }; }
  const s = loftSpeed(p);
  return { vx: dx * s * LOFT_C, vz: dz * s * LOFT_C, vy: s * LOFT_S };
}
// the path the shooter will take; pts = [x, y|null, z, …] (y = height while in the air)
export function computePreview(ms0, shooter, vx, vz, vy, maxLen, stopAtLanding) {
  const ms = cloneMs(ms0); ms[shooter].vx = vx; ms[shooter].vz = vz; ms[shooter].vy = vy;
  const ev = [], pts = [], step = vy > 0 ? 0.16 : 0.3;
  let len = 0, acc = 0, px = ms[shooter].x, py = 0, pz = ms[shooter].z, contact = null, land = null;
  for (let s = 0; s < 1500; s++) {
    ev.length = 0; physStep(ms, CFG.dt, ev);
    const m = ms[shooter], air = m.vy !== 0 || m.y > 0;
    const dl = Math.hypot(m.x - px, m.y - py, m.z - pz);
    if (!(vy > 0 && !land)) len += dl;   // a lofted throw always shows its whole flight
    acc += dl; px = m.x; py = m.y; pz = m.z;
    if (acc >= step) { acc = 0; pts.push(m.x, air ? m.y : null, m.z); }
    const h = ev.find((e) => e.t === 'hit' && (e.i === shooter || e.j === shooter));
    if (h) { const o = h.i === shooter ? h.j : h.i; contact = { x: m.x, z: m.z, o, ox: ms[o].x, oz: ms[o].z, ovx: ms[o].vx, ovz: ms[o].vz }; break; }
    if (!land && ev.some((e) => e.t === 'land' && e.i === shooter)) { land = { x: m.x, z: m.z }; if (stopAtLanding) break; }
    if (m.cap) break;
    if (len > maxLen || isRest(ms)) break;
  }
  return { pts, contact, land };
}
/* durability loss from a marble–marble impact (relative normal speed) */
/* Durability loss for one marble in a marble–marble impact.
   s = relative normal speed, hp = that marble's current durability, struck = it was the slower one.
   'real'  : glass is tough — impacts below S0 do nothing; above it, damage grows with impact
             energy (s² − S0²); existing cracks make further damage worse (crack growth).
             ≈ 8 point-blank full-power smashes, ≈ 14 ordinary full-power hits to break a marble.
   'arcade': the original fast-breaking table (5–15 % light, 30–50 % full power). */
const WEAR = { S0: 3, K: 0.05, CAP: 12, CRACK_GROWTH: 0.6 };
const STRUCK_FACTOR = 1.15;   // the slower (struck) marble takes a bit more
export function wearDamage(s, hp, struck, mode) {
  let d;
  if (mode === 'off') return 0;
  if (mode === 'arcade') {
    if (s < 0.8) return 0;
    d = s < 6 ? 5 + (s - 0.8) / 5.2 * 10 : s < 10 ? 15 + (s - 6) / 4 * 15 : 30 + (s - 10) / 4 * 20;
    return Math.min(50, d * (struck ? STRUCK_FACTOR : 1));
  }
  if (s <= WEAR.S0) return 0;
  d = Math.min(WEAR.CAP, WEAR.K * (s * s - WEAR.S0 * WEAR.S0)) * (1 + WEAR.CRACK_GROWTH * (1 - hp / 100));
  return d * (struck ? STRUCK_FACTOR : 1);
}
