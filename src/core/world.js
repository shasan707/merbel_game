// Seeded world layout: border shape, trees and roots, bricks, grass, clods (no DOM, no Three.js).
import { TAU, clamp, mulberry32 } from './util.js';
import { CFG } from './config.js';

/* ---------- irregular mud border ----------
   The border radius depends on direction (nx, nz) through a sum of smooth "bumps" placed at seeded
   directions. Only dot products / sqrt are used, so it is deterministic on every engine. */
const RIM = (() => {
  const rng = mulberry32(4242), bumps = [];
  while (bumps.length < 78) {
    let ux = rng() * 2 - 1, uz = rng() * 2 - 1; const l = Math.sqrt(ux * ux + uz * uz);
    if (l < 0.15 || l > 1) continue;
    ux /= l; uz /= l;
    const wide = bumps.length < 12;                                     // a few broad lumps, many small ones
    const w = wide ? 0.25 + rng() * 0.35 : 0.06 + rng() * 0.12;         // angular half-width (rad)
    const amp = (rng() < 0.62 ? -1 : 1) * (wide ? 0.4 + rng() * 0.6 : 0.2 + rng() * 0.75);   // − = mud lump pushing in
    bumps.push({ ux, uz, c: 1 - (w * w) / 2, amp });
  }
  return bumps;
})();
export const RIM_OUT = CFG.arenaR - 1.9;   // the lumpy mud border alone is never closer than this
export function rimBase(nx, nz) {
  let r = CFG.arenaR;
  for (let k = 0; k < RIM.length; k++) {
    const b = RIM[k], dt = nx * b.ux + nz * b.uz;
    if (dt > b.c) { const w = (dt - b.c) / (1 - b.c); r += b.amp * w * w * (3 - 2 * w); }
  }
  return r < RIM_OUT ? RIM_OUT : r > CFG.arenaR + 1.3 ? CFG.arenaR + 1.3 : r;
}
/* ---------- অসমান গ্রামীণ মাঠ: village trees the boundary was scratched around ----------
   A big বটগাছ (banyan) and an আমগাছ (mango) stand at the edge of the ground. The boundary line bends
   inward around each trunk (a deep, smooth dent), and their surface roots reach into the field. */
export const TREES = [
  { kind: 'banyan', a: 0.35, depth: 4.4, half: 0.3, trunkR: 1.45, roots: 7, rootR: 0.3, lens: [1.9, 1.6, 1.3], seed: 11 },
  { kind: 'mango', a: -1.95, depth: 2.7, half: 0.19, trunkR: 0.62, roots: 5, rootR: 0.2, lens: [1.3, 1.05, 0.8], seed: 23 },
].map((t) => ({ ...t, ux: Math.cos(t.a), uz: Math.sin(t.a), c: 1 - (t.half * t.half) / 2, x: 0, z: 0, segs: [], rootVis: [], b2: 0 }));
export function treeIndent(nx, nz) {
  let s = 0;
  for (let k = 0; k < TREES.length; k++) {
    const t = TREES[k], dt = nx * t.ux + nz * t.uz;
    if (dt > t.c) { const w = (dt - t.c) / (1 - t.c); s += t.depth * w * w * (3 - 2 * w); }
  }
  return s;
}
export const rimR = (nx, nz) => rimBase(nx, nz) - treeIndent(nx, nz);
export const RIM_MIN = RIM_OUT - Math.max(...TREES.map((t) => t.depth));   // the border is never closer than this
export const rimAt = (x, z) => { const d = Math.hypot(x, z) || 1; return rimR(x / d, z / d); };
// distance from (x, z) to the nearest tree-root segment surface (visual roots when all = true)
function rootDist(x, z, all) {
  let best = 99;
  for (const t of TREES) for (const s of all ? t.rootVis : t.segs) {
    const ex = s.bx - s.ax, ez = s.bz - s.az, l2 = ex * ex + ez * ez || 1;
    const u = clamp(((x - s.ax) * ex + (z - s.az) * ez) / l2, 0, 1);
    best = Math.min(best, Math.hypot(x - s.ax - ex * u, z - s.az - ez * u) - (s.r0 + s.r1) / 2);
  }
  return best;
}

/* Seeded world layout — identical on every client */
export const WORLD = (() => {
  const rng = mulberry32(20241);
  const bricks = [], grass = [], rimBricks = [], clods = [];
  // keep the toss lane (দাগ → খোপ) and the throw line clear
  const inLane = (x, z, pad) => Math.hypot(x, z - clamp(z, 0, CFG.baseZ)) < pad || (z > CFG.baseZ - 2.2 && Math.abs(x) < 11);
  // trees first: the trunk stands just outside the dented border; roots fan out into the field
  for (const t of TREES) {
    const td = rimBase(t.ux, t.uz) - t.depth + t.trunkR + 1.0;
    t.x = t.ux * td; t.z = t.uz * td;
    const r = mulberry32(t.seed * 977), inA = Math.atan2(-t.uz, -t.ux);
    const nOut = t.kind === 'banyan' ? 2 : 1, nIn = t.roots - nOut;
    for (let k = 0; k < t.roots; k++) {
      const out = k >= nIn;
      let ang = out ? inA + Math.PI + (r() - 0.5) * 1.6 : inA + ((k + 0.5) / nIn - 0.5) * 2.3 + (r() - 0.5) * 0.25;
      let x = t.x + Math.cos(ang) * t.trunkR * 0.8, z = t.z + Math.sin(ang) * t.trunkR * 0.8, rad = t.rootR * (0.8 + r() * 0.4);
      for (let s = 0; s < t.lens.length; s++) {
        ang += (r() - 0.5) * 0.55;
        const L = t.lens[s] * (0.8 + r() * 0.45), bx = x + Math.cos(ang) * L, bz = z + Math.sin(ang) * L, r1 = rad * 0.66;
        const seg = { ax: x, az: z, bx, bz, r0: rad, r1 };
        t.rootVis.push(seg);
        // only the parts that reach inside the boundary matter for play
        if (Math.hypot(bx, bz) < rimAt(bx, bz) + 0.4 || Math.hypot(x, z) < rimAt(x, z) + 0.4) {
          const ex = bx - x, ez = bz - z;
          t.segs.push({ ...seg, ex, ez, l2: ex * ex + ez * ez, r: (rad + r1) * 0.42, h: (rad + r1) * 0.6 });
        }
        x = bx; z = bz; rad = r1;
      }
    }
    let b = 0; for (const s of t.segs) b = Math.max(b, Math.hypot(s.ax - t.x, s.az - t.z), Math.hypot(s.bx - t.x, s.bz - t.z));
    t.b2 = (b + 0.8) * (b + 0.8);
  }
  let tries = 0;
  while (bricks.length < 18 && tries++ < 4000) {
    const a = rng() * TAU, d = 2.6 + rng() * (CFG.arenaR - 5);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.2 + rng() * 0.17;
    if (inLane(x, z, 1.6)) continue;
    if (d > rimAt(x, z) - 2.5 || rootDist(x, z, true) < 1) continue;
    if (bricks.some((b) => Math.hypot(b.x - x, b.z - z) < 2.6)) continue;
    bricks.push({ x, z, r, rot: rng() * Math.PI, h: 0.1 + rng() * 0.1 });
  }
  tries = 0;
  while (grass.length < 16 && tries++ < 4000) {
    const a = rng() * TAU, d = 3 + rng() * (CFG.arenaR - 5.5);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.9 + rng() * 1.7;
    if (inLane(x, z, r + 0.5)) continue;
    if (d + r > rimAt(x, z) - 0.6) continue;
    if (grass.some((g) => Math.hypot(g.x - x, g.z - z) < g.r + r + 0.5)) continue;
    grass.push({ x, z, r });
  }
  // half-buried brick chunks scattered along the border (not where the trees and roots are)
  tries = 0;
  while (rimBricks.length < 40 && tries++ < 4000) {
    let nx = rng() * 2 - 1, nz = rng() * 2 - 1; const l = Math.sqrt(nx * nx + nz * nz);
    if (l < 0.15 || l > 1) continue;
    nx /= l; nz /= l;
    const r = 0.22 + rng() * 0.26, d = rimR(nx, nz) - 0.15 + rng() * 0.3;
    const x = nx * d, z = nz * d;
    if (z > CFG.baseZ - 1.5 && Math.abs(x) < 11) continue;
    if (treeIndent(nx, nz) > 0.25) continue;
    if (rimBricks.some((b) => Math.hypot(b.x - x, b.z - z) < 1.1)) continue;
    rimBricks.push({ x, z, r, rot: rng() * Math.PI, h: 0.14 + rng() * 0.14 });
  }
  // মাটির ঢিপলা: dirt clods — 3–4 small ones guarding the khop, the rest out in the open
  const qr = mulberry32(5150);
  const nNear = 3 + (qr() < 0.6 ? 1 : 0), nAll = 9 + Math.floor(qr() * 4);
  tries = 0;
  while (clods.length < nAll && tries++ < 6000) {
    const near = clods.length < nNear;
    const a = qr() * TAU, d = near ? 1.95 + qr() * 1.5 : 5 + qr() * (RIM_OUT - 9);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const r = near ? 0.3 + qr() * 0.14 : 0.34 + qr() * 0.3, h = near ? 0.2 + qr() * 0.08 : 0.22 + qr() * 0.16;
    if (inLane(x, z, r + (near ? 0.9 : 1.6))) continue;
    if (d + r > rimAt(x, z) - 2.4 || rootDist(x, z, true) < r + 1.2) continue;
    if (bricks.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + r + 1.4)) continue;
    if (clods.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + (near ? 1.1 : 3))) continue;
    clods.push({ x, z, r, h, rot: qr() * TAU, near });
  }
  return { bricks, grass, rimBricks, clods };
})();
