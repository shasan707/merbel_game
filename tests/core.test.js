// Tests for the pure game core (no browser needed): world layout, physics, shots, wear.
// Run with: npm test
import { describe, it, expect } from 'vitest';
import { TAU, mulberry32 } from '../src/core/util.js';
import { CFG, GAP, HIT_CAP, RHYMES, STYLES, MAXP } from '../src/core/config.js';
import { WORLD, TREES, rimR, rimAt, rimBase, treeIndent } from '../src/core/world.js';
import { simulateShot, shotVel, shotSpeed, isRest, wearDamage, physStep } from '../src/core/physics.js';

const mk = (x, z) => ({ x, z, y: 0, vx: 0, vz: 0, vy: 0, cap: false, out: false });
// FNV-1a over a JSON string: a compact fingerprint of exact numeric results
const fingerprint = (v) => { let h = 2166136261; for (const c of JSON.stringify(v)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
// run fn with some obstacle lists temporarily emptied
function without(lists, fn) {
  const saved = lists.map((l) => l.splice(0));
  try { return fn(); } finally { lists.forEach((l, i) => l.push(...saved[i])); }
}

describe('config', () => {
  it('has 20 rhymes, 7 marble styles and the agreed rule constants', () => {
    expect(RHYMES).toHaveLength(20);
    expect(STYLES).toHaveLength(MAXP);
    expect(GAP).toBeCloseTo(CFG.bighot * 1.5);
    expect(HIT_CAP).toBe(3);
  });
});

describe('world layout (seeded, identical on every client)', () => {
  it('has the expected obstacles', () => {
    expect(WORLD.bricks).toHaveLength(18);
    expect(WORLD.grass).toHaveLength(16);
    expect(WORLD.rimBricks).toHaveLength(40);
    expect(WORLD.clods.length).toBeGreaterThanOrEqual(8);
    expect(WORLD.clods.length).toBeLessThanOrEqual(12);
    const near = WORLD.clods.filter((c) => c.near).length;
    expect(near).toBeGreaterThanOrEqual(3);
    expect(near).toBeLessThanOrEqual(4);
  });
  it('keeps the toss lane clear of clods and bricks', () => {
    for (const o of [...WORLD.clods, ...WORLD.bricks]) {
      const inLane = o.z > 0 && o.z < CFG.baseZ && Math.abs(o.x) < o.r + 0.85;
      expect(inLane).toBe(false);
    }
  });
  it('dents the boundary around both trees, with roots reaching into the field', () => {
    expect(TREES.map((t) => t.kind)).toEqual(['banyan', 'mango']);
    for (const t of TREES) {
      expect(treeIndent(t.ux, t.uz)).toBeCloseTo(t.depth, 5);
      expect(rimR(t.ux, t.uz)).toBeCloseTo(rimBase(t.ux, t.uz) - t.depth, 5);
      expect(Math.hypot(t.x, t.z)).toBeGreaterThan(rimR(t.ux, t.uz) + t.trunkR);   // the trunk stands outside the line
      expect(t.segs.length).toBeGreaterThan(0);
      expect(t.segs.some((s) => Math.hypot(s.bx, s.bz) < rimAt(s.bx, s.bz))).toBe(true);
    }
  });
  it('does not change by accident', () => {
    expect(fingerprint({ WORLD, trees: TREES.map((t) => [t.x, t.z, t.segs]) })).toMatchSnapshot();
  });
});

describe('physics', () => {
  it('is deterministic: the same shot gives bit-identical results', () => {
    const run = () => { const v = shotVel(0.6, 0.8, 0.83, true); return JSON.stringify(simulateShot([mk(-3, -9), mk(1, -2), mk(4, 3)], 0, v.vx, v.vz, v.vy, 3000).ms); };
    expect(run()).toBe(run());
  });
  it('never lets a marble leave the field, and always settles (ground and lofted shots)', () => {
    const rnd = mulberry32(9);
    for (let n = 0; n < 600; n++) {
      const a = rnd() * TAU, d = 2 + rnd() * 19, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const ang = rnd() * TAU, p = rnd(), loft = rnd() < 0.4;
      if (d > rimAt(x, z) - 0.6) continue;
      const v = shotVel(Math.sin(ang), Math.cos(ang), p, loft);
      const r = simulateShot([mk(x, z), mk(x * 0.5 + 3, z * 0.5)], 0, v.vx, v.vz, v.vy, 3000);
      for (const m of r.ms) {
        expect(Number.isFinite(m.x) && Number.isFinite(m.z)).toBe(true);
        if (!m.cap) expect(Math.hypot(m.x, m.z)).toBeLessThanOrEqual(rimAt(m.x, m.z) - CFG.R + 0.02);
        expect(m.y).toBe(0); expect(m.vy).toBe(0);
      }
      expect(isRest(r.ms)).toBe(true);
    }
  });
  it('rolls further with more power, about 28 units at full power on open ground', () => {
    without([WORLD.clods, WORLD.bricks, WORLD.grass], () => {
      const dist = (p) => simulateShot([mk(-12, -3)], 0, shotSpeed(p), 0, 0, 3000).ms[0].x + 12;
      expect(dist(0.4)).toBeLessThan(dist(0.7));
      expect(dist(1)).toBeGreaterThan(26); expect(dist(1)).toBeLessThan(31);
    });
  });
  it('lofted throws fly, land and stop much shorter than a ground roll', () => {
    without([WORLD.clods, WORLD.bricks, WORLD.grass], () => {
      const v = shotVel(1, 0, 1, true), ms = [mk(-12, -3)], ev = [];
      Object.assign(ms[0], { vx: v.vx, vz: v.vz, vy: v.vy });
      let apex = 0;
      for (let s = 0; s < 3000 && !isRest(ms); s++) { physStep(ms, CFG.dt, ev); apex = Math.max(apex, ms[0].y); }
      const land = ev.find((e) => e.t === 'land');
      expect(apex).toBeGreaterThan(2.5);
      expect(land.x + 12).toBeGreaterThan(9); expect(land.x + 12).toBeLessThan(12.5);
      expect(ms[0].x + 12).toBeLessThan(15);
    });
  });
  it('a lofted marble can come down on another one: an aerial hit', () => {
    without([WORLD.clods, WORLD.bricks, WORLD.grass], () => {
      let found = false;
      for (let p = 0.4; p <= 0.9 && !found; p += 0.002) {
        const v = shotVel(1, 0, p, true), r = simulateShot([mk(-12, -3), mk(-6, -3)], 0, v.vx, v.vz, v.vy);
        found = r.ev.some((e) => e.t === 'hit' && e.air);
      }
      expect(found).toBe(true);
    });
  });
  it('dirt clods deflect slow marbles and make fast ones hop over', () => {
    const c = WORLD.clods.find((q) => !q.near);
    const roll = (speed) => without([WORLD.bricks, WORLD.grass], () => {
      const others = WORLD.clods.splice(0); WORLD.clods.push(c);
      try {
        const ms = [mk(c.x - 2.2, c.z + 0.05)], ev = []; ms[0].vx = speed;
        for (let s = 0; s < 2000 && !isRest(ms); s++) physStep(ms, CFG.dt, ev);
        return { bump: ev.find((e) => e.t === 'bump'), dx: ms[0].x - c.x };
      } finally { WORLD.clods.length = 0; WORLD.clods.push(...others); }
    });
    const slow = roll(3.5), fast = roll(8);
    expect(slow.bump.hop).toBe(false); expect(slow.dx).toBeLessThan(0);    // bounced back
    expect(fast.bump.hop).toBe(true); expect(fast.dx).toBeGreaterThan(0);  // went over
  });
  it('does not change by accident (fingerprint of 300 seeded shots)', () => {
    const rnd = mulberry32(77), out = [];
    for (let k = 0; k < 300; k++) {
      const a = rnd() * TAU, d = 1.5 + rnd() * 19, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const ms = [mk(x, z), mk(x * 0.4 + 2, z * 0.4 - 1), mk(-x * 0.6, -z * 0.5 + 1.5)];
      const ang = rnd() * TAU, v = shotVel(Math.sin(ang), Math.cos(ang), rnd(), rnd() < 0.4);
      const r = simulateShot(ms, 0, v.vx, v.vz, v.vy, 3000);
      out.push(r.ms.map((m) => [m.x, m.z, m.cap]), r.ev.length);
    }
    expect(fingerprint(out)).toMatchSnapshot();
  });
});

describe('marble wear', () => {
  it('realistic: gentle taps do nothing, hard hits are capped, cracks make it worse', () => {
    expect(wearDamage(2.5, 100, false, 'real')).toBe(0);
    expect(wearDamage(10, 100, false, 'real')).toBeCloseTo(0.05 * (100 - 9), 5);
    expect(wearDamage(40, 100, false, 'real')).toBe(12);
    expect(wearDamage(10, 30, false, 'real')).toBeGreaterThan(wearDamage(10, 100, false, 'real'));
    expect(wearDamage(10, 100, true, 'real')).toBeCloseTo(wearDamage(10, 100, false, 'real') * 1.15, 5);
  });
  it('arcade never exceeds 50%, and off does nothing', () => {
    for (let s = 0; s < 30; s += 0.5) { expect(wearDamage(s, 100, true, 'arcade')).toBeLessThanOrEqual(50); expect(wearDamage(s, 100, true, 'off')).toBe(0); }
  });
});
