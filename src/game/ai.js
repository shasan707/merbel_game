// Bot: searches shots with the real physics engine.
import { clamp, gauss, range } from '../core/util.js';
import { CFG, HIT_CAP } from '../core/config.js';
import { shotVel, simulateShot, wearDamage } from '../core/physics.js';
import { G, PH, cam, inPlay, phys } from './state.js';

/* =====================================================================
   SMART AI — searches shots with the real physics engine (incl. wear)
   ===================================================================== */
export const DIFF = {
  easy: { n: 70, angN: 0.075, powN: 0.12, robust: 0, loft: 0.15 },
  normal: { n: 170, angN: 0.03, powN: 0.06, robust: 2, loft: 0.25 },
  hard: { n: 320, angN: 0.012, powN: 0.025, robust: 4, loft: 0.3 },
};
function scoreOutcome(r, me, needHole, toss, P) {
  const fm = r.ms[me];
  let hit = false, hole = false, selfBreak = false, oppBreak = 0, firstT = -1;
  const hp = G.players.map((p) => p.hp);
  for (const e of r.ev) {
    if (e.t === 'hit') {
      if (e.i === me || e.j === me) { hit = true; if (firstT < 0) firstT = e.i === me ? e.j : e.i; }
      if (G.wear !== 'off' && !toss) {
        const st = e.si <= e.sj ? e.i : e.j;
        for (const k of [e.i, e.j]) {
          const before = hp[k];
          if (before <= 0) continue;
          hp[k] -= wearDamage(e.s, before, k === st, G.wear) * (e.air ? CFG.aerialDmg : 1);
          if (hp[k] <= 0) { if (k === me) selfBreak = true; else oppBreak++; }
        }
      }
    }
    if (e.t === 'hole' && e.i === me) hole = true;
  }
  const dh = fm.cap ? 0 : Math.hypot(fm.x, fm.z);
  if (toss) return hole ? 1000 : -dh * 30;
  const sk = G.streak;
  if (hit && sk.shooter === me && sk.target === firstT && sk.count >= HIT_CAP) hit = false;   // a 4th straight hit wouldn't count
  let dmo = 99;
  for (let i = 0; i < r.ms.length; i++) { const o = r.ms[i]; if (i === me || o.cap || o.out) continue; dmo = Math.min(dmo, Math.hypot(fm.x - o.x, fm.z - o.z)); }
  if (fm.cap) dmo = 6;
  let s;
  if (needHole) s = hole ? 1000 : -dh * 25;
  else if (hit) { s = 1000; s -= G.khopRule && CFG.milestones.includes(P.score + 1) ? dh * 6 : Math.min(dmo, 10) * 3; }
  else s = -200 + Math.min(dmo, 14) * 6;
  if (selfBreak) s -= 900;                          // −2 points and the turn
  s += oppBreak * 60;                               // breaking a rival costs them 2
  s -= (P.hp - Math.max(0, hp[me])) * 1.5;          // spare our own marble where possible
  return s;
}
export function aiPlan() {
  const me = G.cur, P = G.players[me], D = DIFF[G.difficulty] || DIFF.normal;
  const toss = G.stage === 'toss', needHole = toss || (G.khopRule && P.needKhop), m = phys[me];
  let targets = [{ x: 0, z: 0 }];
  if (!needHole) {
    const opps = range(G.n).filter((i) => i !== me && inPlay(i)).map((i) => ({ x: phys[i].x, z: phys[i].z, d: Math.hypot(phys[i].x - m.x, phys[i].z - m.z) }));
    if (opps.length) targets = opps.sort((a, b) => a.d - b.d).slice(0, 4);
  }
  const evalShot = (ang, pow, loft) => {
    const v = shotVel(Math.sin(ang), Math.cos(ang), clamp(pow, 0.02, 1), loft);
    return scoreOutcome(simulateShot(PH, me, v.vx, v.vz, v.vy), me, needHole, toss, P);
  };
  const cands = [];
  for (let k = 0; k < D.n; k++) {
    const T = targets[Math.floor(Math.pow(Math.random(), 1.6) * targets.length)];
    const base = Math.atan2(T.x - m.x, T.z - m.z), dist = Math.hypot(T.x - m.x, T.z - m.z);
    let ang, pow;
    const loft = Math.random() < D.loft;   // sometimes try throwing it over the clods / roots / marbles
    if (k < D.n * 0.6) { ang = base + (Math.random() - 0.5) * Math.min(0.5, 1.2 / Math.max(dist, 1)); pow = Math.random(); }
    else { ang = base + (Math.random() - 0.5) * 2.2; pow = 0.3 + Math.random() * 0.7; }
    cands.push({ ang, pow, loft, s: evalShot(ang, pow, loft) });
  }
  cands.sort((a, b) => b.s - a.s);
  for (const c of cands.slice(0, 6)) for (let j = 0; j < 6; j++) {
    const a = c.ang + gauss() * 0.015, p = clamp(c.pow + gauss() * 0.03, 0.02, 1);
    cands.push({ ang: a, pow: p, loft: c.loft, s: evalShot(a, p, c.loft) });
  }
  cands.sort((a, b) => b.s - a.s);
  let best = cands[0];
  if (D.robust) {
    const top = cands.slice(0, 8);
    for (const c of top) {
      let sum = c.s;
      for (let r = 0; r < D.robust; r++) sum += evalShot(c.ang + gauss() * D.angN, clamp(c.pow + gauss() * D.powN, 0.02, 1), c.loft);
      c.rs = sum / (D.robust + 1);
    }
    top.sort((a, b) => b.rs - a.rs); best = top[0];
  }
  const pow = clamp(best.pow + gauss() * D.powN, 0.03, 1);
  return { ang: best.ang + gauss() * D.angN * (0.5 + pow), pow, loft: !!best.loft };
}
export function aiTurn() {
  const plan = aiPlan();
  G.ai = { ...plan, t: 0 };
  cam.yawTarget = plan.ang; cam.auto = true;
  G.phase = 'aiAim';
}
