// Turn flow, scoring, khop rule, 3-hit rule, wear, respawns, sync snapshots.
import { TAU, clamp, cleanName, esc, range, toBn } from '../core/util.js';
import { $ } from '../ui/dom.js';
import { CFG, GAP, HIT_CAP, MAXP, STYLES, ballStyle, newStreak } from '../core/config.js';
import { RIM_OUT, WORLD, rimR } from '../core/world.js';
import { wearDamage } from '../core/physics.js';
import { flash } from '../render/scene.js';
import { heightAt } from '../render/terrain.js';
import { confetti, dust, dustBurst, shards, sparkBurst } from '../render/particles.js';
import { sfx } from '../audio/sfx.js';
import { G, PH, cam, handSpot, inPlay, phys, setPH, vis } from './state.js';
import { announce, buildHUD, hideHint, hideTossBoard, resetActiveChip, setWear, showHint, showPower, showRhyme, showShatterPopup, showTossBoard, toast, updateHUD } from '../ui/hud.js';
import { aiTurn } from './ai.js';
import { hidePreview } from './preview.js';
import { Net } from '../net/online.js';

/* =====================================================================
   RULES / TURN FLOW
   ===================================================================== */
export function myName() { return cleanName($('nameIn').value); }
export function localRoster() {
  const n = G.n;
  if (G.mode === 'ai') return range(n).map((i) => i === 0
    ? { name: myName() || 'তুমি', en: myName() || 'You', kind: 'human', me: true }
    : { name: n === 2 ? 'বট' : `বট ${toBn(i)}`, en: n === 2 ? 'Bot' : `Bot ${i}`, kind: 'ai', bot: true });
  return range(n).map((i) => ({ name: `খেলোয়াড় ${toBn(i + 1)}`, en: `Player ${i + 1}`, kind: 'human' }));
}
export function newGame(roster) {
  G.token++; G.paused = false; G.shot = null; G.aimVis = null; G.ai = null; G.streak = newStreak();
  G.n = roster.length;
  G.players = roster.map((r) => ({ name: r.name, en: r.en || r.name, kind: r.kind, me: !!r.me, bot: !!r.bot,
    score: 0, needKhop: false, lockAt: 0, shots: 0, hits: 0, hp: 100, breaks: 0, toss: null, left: false }));
  setPH(phys.slice(0, G.n));
  for (let i = 0; i < MAXP; i++) {
    const h = handSpot(i);
    Object.assign(phys[i], { x: h.x, z: h.z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: true });
    Object.assign(vis[i], { x: h.x, z: h.z, y: CFG.R + heightAt(h.x, h.z), anim: null, mode: i < G.n ? 'hand' : 'hidden' });
    setWear(i, 100);
  }
  G.stage = 'toss'; G.tossIdx = 0; G.order = range(G.n); G.turnPos = 0; G.cur = 0;
  resetActiveChip();
  $('menu').classList.add('hidden'); $('win').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('rhymes').innerHTML = ''; hidePreview(); showPower(0); hideTossBoard(); $('shatter').classList.add('hidden');
  cam.overview = false; $('bView').classList.remove('on');
  buildHUD();
  announce('প্রথম দান!', 'Opening toss — throw from the line toward the Khop');
  startTurn(false);
}
// the thrower steps up to the line for the opening toss
function placeForToss(i) {
  const m = phys[i], v = vis[i];
  if (v.mode !== 'hand') return;
  let x = 0;
  for (let k = 0; k < 14; k++) {
    const cx = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.75;
    if (PH.every((o, j) => j === i || o.out || o.cap || Math.hypot(o.x - cx, o.z - CFG.baseZ) > 2 * CFG.R + 0.1)) { x = cx; break; }
  }
  v.anim = { t: 0, dur: 0.4, fx: v.x, fy: v.y, fz: v.z, hop: 0.35 };
  Object.assign(m, { x, z: CFG.baseZ, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: false });
  v.mode = 'field';
}
export function nearestOpponent(me) {
  let best = -1, bd = 1e9;
  for (let i = 0; i < G.n; i++) { if (i === me || !inPlay(i)) continue; const d = Math.hypot(phys[i].x - phys[me].x, phys[i].z - phys[me].z); if (d < bd) { bd = d; best = i; } }
  return best;
}
function aimCameraAtTarget() {
  const me = G.cur, m = phys[me], P = G.players[me];
  let tx = 0, tz = 0;
  if (G.stage === 'main' && !(G.khopRule && P.needKhop)) { const o = nearestOpponent(me); if (o >= 0) { tx = phys[o].x; tz = phys[o].z; } }
  const off = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.17);   // never lines the shot up for you
  cam.yawTarget = Math.atan2(tx - m.x, tz - m.z) + off; cam.auto = true;
}
export function startTurn(newPlayer) {
  const p = G.players[G.cur];
  if (G.stage === 'toss') placeForToss(G.cur);
  aimCameraAtTarget();
  G.phase = p.kind === 'human' ? 'aim' : p.kind === 'remote' ? 'remote' : 'aiThink';
  $('hud').classList.remove('rolling');
  updateHUD();
  if (newPlayer && G.mode === 'pvp') announce(`${p.name}-এর পালা`, `${p.en}'s turn — pass the device`);
  if (newPlayer && G.mode === 'online' && p.kind === 'human') announce('তোমার পালা!', 'Your turn');
  if (p.kind === 'human') { if (p.shots < 2) showHint(); else hideHint(); }
  else hideHint();
  if (p.kind === 'ai') {
    const tok = G.token;
    const go = () => { if (G.token !== tok || G.phase !== 'aiThink') return; if (G.paused) return setTimeout(go, 300); aiTurn(); };
    setTimeout(go, 650 + Math.random() * 450);
  }
}
export function shoot(vx, vz, power, vy = 0) {
  const s = G.cur;
  phys[s].vx = vx; phys[s].vz = vz; phys[s].vy = vy; phys[s].y = 0;
  G.players[s].shots++;
  G.shot = { shooter: s, hit: false, scored: false, unlocked: false, lockedHit: false, cappedHit: false,
    win: false, selfBroken: false, loft: vy > 0, t: 0, settle: 0 };
  G.phase = 'rolling'; G.acc = 0; G.aimVis = null;
  hidePreview(); showPower(0); hideHint();
  $('hud').classList.add('rolling');
  sfx.flick(power);
  dustBurst(phys[s].x, phys[s].z, 6 + power * 10, 0.6 + power);
}
// fire the current player's shot locally and tell the other clients
export function fireShot(vx, vz, p, vy = 0) {
  const seat = G.cur;
  shoot(vx, vz, p, vy);
  if (G.mode === 'online') Net.send({ t: 'shot', seat, vx, vz, vy, p });
}
function scorePoint(s) {
  const p = G.players[s.shooter];
  p.score++; p.hits++; s.scored = true;
  showRhyme(p.score, s.shooter);
  if (G.khopRule && CFG.milestones.includes(p.score) && p.score < G.target) { p.needKhop = true; p.lockAt = p.score; }
  if (p.score >= G.target) s.win = true;
}
function applyImpact(e) {
  const struck = e.si <= e.sj ? e.i : e.j;
  let any = false;
  for (const k of [e.i, e.j]) {
    const p = G.players[k]; if (!p || phys[k].out) continue;
    const dmg = wearDamage(e.s, p.hp, k === struck, G.wear) * (e.air ? CFG.aerialDmg : 1);
    if (dmg <= 0) continue;
    any = true;
    p.hp = Math.max(0, p.hp - dmg);
    setWear(k, p.hp);
    if (p.hp <= 0) shatterMarble(k);
    else if (dmg >= 4) sfx.crack(dmg * 3);
  }
  if (any) updateHUD();
}
function shatterMarble(k) {
  const m = phys[k], v = vis[k], p = G.players[k], st = STYLES[k];
  m.out = true; m.vx = 0; m.vz = 0; m.vy = 0; m.y = 0; v.mode = 'hidden'; v.anim = null;
  shards.burst(v.x, v.y, v.z, 48, [st.tint, st.vanes[0], st.vanes[1], 0xffffff], 1);
  sparkBurst(v.x, v.y, v.z, 40, 1.4, [0.85, 0.95, 1]);
  dustBurst(v.x, v.z, 14, 1.2);
  flash.position.set(v.x, v.y + 0.4, v.z); flash.intensity = 60;
  cam.shake = Math.max(cam.shake, 0.45);
  sfx.shatter(); sfx.sad();
  const before = p.score;
  p.score = Math.max(0, p.score - CFG.breakPenalty); p.breaks++;
  if (p.needKhop && p.score < p.lockAt) p.needKhop = false;
  if (G.shot && k === G.shot.shooter) G.shot.selfBroken = true;
  showShatterPopup(k, before, p.score);
  updateHUD();
}
export function handleEvent(e) {
  const s = G.shot;
  if (e.t === 'hit') {
    const y = CFG.R + Math.max(heightAt(e.x, e.z), e.y || 0);
    sfx.clink(e.s);
    sparkBurst(e.x, y, e.z, clamp(Math.round(e.s * (e.air ? 4 : 3)), 4, 48), clamp(e.s / 5, 0.4, 1.8), STYLES[s ? s.shooter : 0].spark);
    cam.shake = Math.max(cam.shake, Math.min(e.air ? 0.3 : 0.2, e.s * 0.018));
    flash.position.set(e.x, y + 0.3, e.z); flash.intensity = clamp(e.s * 4, 3, 40);
    if (s && G.stage === 'main' && !s.hit && (e.i === s.shooter || e.j === s.shooter)) {
      s.hit = true;
      const p = G.players[s.shooter], tgt = e.i === s.shooter ? e.j : e.i, sk = G.streak;
      const same = sk.shooter === s.shooter && sk.target === tgt;
      if (G.khopRule && p.needKhop) { s.lockedHit = true; toast('🔒 আগে খোপে ফেলো!', "Doesn't count — drop into the Khop first"); }
      else if (G.n > 2 && same && sk.count >= HIT_CAP) {
        // একটানা ৩ বারের বেশি নয় (3–7 players only): a 4th straight hit on the same marble doesn't count
        s.cappedHit = true;
        toast('একই গুটিতে টানা ৩ বার হয়ে গেছে — এই হিট গোনা হবে না!', 'Max 3 hits on this marble — hit another one or drop into the Khop');
      } else {
        // 1v1 has no limit: chain-hit the one opponent for as long as you keep hitting
        if (G.n > 2) { sk.count = same ? sk.count + 1 : 1; sk.shooter = s.shooter; sk.target = tgt; }
        scorePoint(s); updateHUD();
        if (e.air) toast('আকাশ থেকে পড়ে হিট! 💥', 'Aerial drop — counts, and hits harder');
      }
    }
    if (G.wear !== 'off' && G.stage === 'main') applyImpact(e);
  } else if (e.t === 'land') {
    if (e.s > 0.9) {
      sfx.thud(e.s * 0.9); dustBurst(e.x, e.z, Math.min(18, 3 + e.s * 2), 0.4 + e.s * 0.1);
      if (e.s > 4) cam.shake = Math.max(cam.shake, Math.min(0.12, e.s * 0.012));
    }
  } else if (e.t === 'bump') {
    if (e.kind === 'root') sfx.knock(e.s * 0.6); else sfx.thud(e.s * 0.7);
    dustBurst(e.x, e.z, Math.min(e.hop ? 14 : 9, 2 + e.s * 2), e.hop ? 0.9 : 0.6);
  } else if (e.t === 'wall') {
    if (e.s > 0.3) { sfx.thud(e.s); dustBurst(e.x, e.z, Math.min(14, e.s * 3), 0.8); }
  } else if (e.t === 'brick') {
    sfx.knock(e.s);
    const y = heightAt(e.x, e.z) + 0.12;
    for (let k = 0; k < Math.min(12, e.s * 3); k++) {
      const a = Math.random() * TAU, sp = 0.6 + Math.random() * 1.6;
      dust.emit(e.x, y, e.z, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp, 0.6 + Math.random() * 0.4, 0.06 + Math.random() * 0.05, 0.66, 0.3, 0.2, 1, 9, 0, 0.5);
    }
    dustBurst(e.x, e.z, 5, 0.5);
  } else if (e.t === 'hole') {
    sfx.plop(); dustBurst(0, 0, 16, 0.8);
    if (!s) return;
    if (G.stage === 'toss') { if (e.i === s.shooter) toast('খোপে! দারুণ ছোঁড়া 🎯', 'Right in the Khop!'); return; }
    const p = G.players[s.shooter];
    if (e.i === s.shooter) {
      const sk = G.streak, capped = sk.shooter === s.shooter && sk.count >= HIT_CAP;
      if (sk.shooter === s.shooter) { sk.count = 0; sk.target = -1; }   // dropping into the khop resets the hit counter
      if (G.khopRule && p.needKhop) {
        p.needKhop = false; s.unlocked = true; updateHUD();
        toast('খোপে পড়েছে! 🔓', 'Khop done — hits unlocked, shoot again!');
        sfx.chime(7); sparkBurst(0, 0.1, 0, 30, 1, [1, 0.85, 0.4]);
      } else if (capped) {
        s.unlocked = true;
        toast('খোপে পড়েছে — হিট গণনা শূন্য! 🔄', 'Hit counter reset — shoot again!');
        sfx.chime(5);
      } else toast('খোপে পড়ল!', 'Into the Khop');
    } else toast(`${G.players[e.i].name} খোপে!`, 'Knocked into the Khop!');
  }
}
/* ---------- spot finding (respawns, spacing) ----------
   Spacing rule: "দেড় বিঘত" (GAP = 1.5 × CFG.bighot). Respawned marbles land at least 1.5 bighot from
   every other marble and from the khop; at the start of every main-game turn, any marble within
   1.5 bighot of the shooter is moved out to 1.5 bighot. */
function spotOK(x, z, ignore, gap = 2 * CFG.R + 0.12) {
  const r = Math.hypot(x, z);
  if (r < CFG.holeR + 0.35 || (r > 1e-6 && r > rimR(x / r, z / r) - 1.3)) return false;
  if (WORLD.bricks.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + CFG.R + 0.12)) return false;
  if (WORLD.rimBricks.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + CFG.R + 0.2)) return false;
  for (let j = 0; j < G.n; j++) { if (j === ignore || !inPlay(j)) continue; if (Math.hypot(phys[j].x - x, phys[j].z - z) < gap) return false; }
  return true;
}
const minDistToOthers = (i, x, z) => { let md = 99; for (let j = 0; j < G.n; j++) if (j !== i && inPlay(j)) md = Math.min(md, Math.hypot(phys[j].x - x, phys[j].z - z)); return md; };
// a marble out of the khop is placed 1.5 bighot from the khop, and (if at all possible) 1.5 bighot from everyone
function freeSpotNearHole(i) {
  const o = nearestOpponent(i);
  const a0 = o >= 0 ? Math.atan2(phys[o].z, phys[o].x) + Math.PI : Math.random() * TAU;   // prefer the side away from rivals
  for (const need of [GAP, CFG.bighot, 0]) for (let ring = 0; ring < 4; ring++) for (let k = 0; k < 36; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.18, rr = GAP + ring * 0.9;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (spotOK(x, z, i) && minDistToOthers(i, x, z) >= need) return { x, z };
  }
  return { x: GAP, z: 0 };
}
// a fresh marble (after a shatter): at least 1.5 bighot from the khop and from every marble
function safeSpot(i) {
  let best = null, bestD = -1;
  for (let k = 0; k < 160; k++) {
    const a = Math.random() * TAU, r = GAP + Math.random() * (RIM_OUT - 2 - GAP), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!spotOK(x, z, i)) continue;
    const md = minDistToOthers(i, x, z);
    if (md >= GAP) return { x, z };
    if (md > bestD) { bestD = md; best = { x, z }; }
  }
  return best || freeSpotNearHole(i);
}
function respawnFromHole(i) {
  const s = freeSpotNearHole(i), v = vis[i];
  v.anim = { t: 0, dur: 0.55, fx: v.x, fy: v.y, fz: v.z, hop: 0.7 };
  Object.assign(phys[i], { x: s.x, z: s.z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: false });
  sfx.pop(); dustBurst(s.x, s.z, 8, 0.6);
}
function respawnFresh(i) {
  const s = safeSpot(i), v = vis[i], p = G.players[i];
  p.hp = 100; setWear(i, 100);
  const y = CFG.R + heightAt(s.x, s.z);
  v.mode = 'field'; v.x = s.x; v.z = s.z; v.y = y + 2.5;
  v.anim = { t: 0, dur: 0.5, fx: s.x, fy: y + 2.5, fz: s.z, hop: 0 };
  Object.assign(phys[i], { x: s.x, z: s.z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: false });
  sfx.pop(); setTimeout(() => dustBurst(s.x, s.z, 10, 0.7), 450);
  toast(`${p.name}: নতুন মার্বেল`, 'Fresh marble · 100%');
}
// "দেড় বিঘত": nobody may start a shot with another marble within 1.5 bighot of theirs.
// Close marbles are moved straight back along the line to exactly 1.5 bighot (or the nearest legal spot).
function enforceGap(shooter) {
  const a = phys[shooter];
  if (a.cap || a.out) return false;
  let moved = false;
  for (let j = 0; j < G.n; j++) {
    if (j === shooter || !inPlay(j)) continue;
    const b = phys[j], d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d >= GAP - 1e-6) continue;
    const base = d > 1e-3 ? Math.atan2(b.z - a.z, b.x - a.x) : Math.random() * TAU;
    let done = false;
    for (const need of [CFG.bighot, 2 * CFG.R + 0.15]) {
      for (const extra of [0, 0.7, 1.6, 2.8]) {
        for (let k = 0; k < 40 && !done; k++) {
          const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.16, rr = GAP + extra;
          const x = a.x + Math.cos(ang) * rr, z = a.z + Math.sin(ang) * rr;
          if (!spotOK(x, z, j, need) || Math.hypot(x, z) < CFG.holeR + 0.8) continue;
          const v = vis[j];
          v.anim = { t: 0, dur: 0.55, fx: v.x, fy: v.y, fz: v.z, hop: 0.5 };
          Object.assign(b, { x, z, vx: 0, vz: 0, vy: 0, y: 0 });
          moved = done = true;
        }
        if (done) break;
      }
      if (done) break;
    }
  }
  if (moved) sfx.pop();
  return moved;
}
/* ---------- sync snapshot (host → guests) ---------- */
function snapState() {
  return {
    stage: G.stage, tossIdx: G.tossIdx, order: G.order, turnPos: G.turnPos, cur: G.cur,
    sk: [G.streak.shooter, G.streak.target, G.streak.count],
    m: PH.map((m, i) => ({ x: m.x, z: m.z, mode: vis[i].mode })),
    pl: G.players.map((p) => ({ score: p.score, needKhop: p.needKhop, lockAt: p.lockAt, shots: p.shots, hits: p.hits, hp: p.hp, breaks: p.breaks, toss: p.toss, left: p.left })),
  };
}
export function applyState(st) {
  if (!st || !Array.isArray(st.m) || !Array.isArray(st.pl)) return;
  st.m.slice(0, G.n).forEach((t, i) => {
    const m = phys[i], v = vis[i], x = +t.x, z = +t.z;
    if (!isFinite(x) || !isFinite(z)) return;
    if (t.mode === 'hidden') { v.mode = 'hidden'; Object.assign(m, { x, z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: true }); return; }
    if (t.mode === 'hand') { v.mode = 'hand'; v.anim = null; Object.assign(m, { x, z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: true }); v.x = x; v.z = z; return; }
    const y = CFG.R + heightAt(x, z);
    if (v.mode === 'hidden') { v.x = x; v.z = z; v.y = y + 2.5; v.anim = { t: 0, dur: 0.5, fx: x, fy: y + 2.5, fz: z, hop: 0 }; }
    else if (v.mode === 'hand' || m.cap || Math.hypot(m.x - x, m.z - z) > 0.01) v.anim = { t: 0, dur: m.cap ? 0.55 : 0.35, fx: v.x, fy: v.y, fz: v.z, hop: m.cap ? 0.7 : 0.25 };
    v.mode = 'field';
    Object.assign(m, { x, z, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: false });
  });
  st.pl.slice(0, G.n).forEach((q, i) => {
    const p = G.players[i];
    Object.assign(p, { score: q.score | 0, needKhop: !!q.needKhop, lockAt: q.lockAt | 0, shots: q.shots | 0, hits: q.hits | 0,
      hp: clamp(+q.hp || 0, 0, 100), breaks: q.breaks | 0, toss: q.toss == null ? null : +q.toss, left: !!q.left });
    setWear(i, p.hp);
  });
  if (st.stage === 'toss' || st.stage === 'main') G.stage = st.stage;
  G.tossIdx = st.tossIdx | 0;
  if (Array.isArray(st.order) && st.order.length === G.n) G.order = st.order.map((x) => x | 0);
  G.turnPos = st.turnPos | 0;
  G.cur = clamp(st.cur | 0, 0, G.n - 1);
  if (Array.isArray(st.sk)) G.streak = { shooter: clamp(st.sk[0] | 0, -1, G.n - 1), target: clamp(st.sk[1] | 0, -1, G.n - 1), count: clamp(st.sk[2] | 0, 0, HIT_CAP) };
  updateHUD();
}
/* ---------- resolving a finished shot ---------- */
export function onSettled() {
  G.phase = 'resolve';
  const s = G.shot, tok = G.token;
  if (G.mode === 'online' && Net.role === 'guest') return;   // guests wait for the host's verdict
  if (G.stage === 'toss') { resolveToss(tok); return; }
  const caps = range(G.n).filter((i) => phys[i].cap);
  const broken = range(G.n).filter((i) => vis[i].mode === 'hidden');
  let k = 0;
  for (const i of caps) { const t = 450 + (k++) * 260; setTimeout(() => { if (G.token === tok) respawnFromHole(i); }, t); }
  for (const i of broken) { const t = 650 + (k++) * 260; setTimeout(() => { if (G.token === tok) respawnFresh(i); }, t); }
  const delay = k ? 1000 + k * 260 : 650;
  if (s.win && G.players[s.shooter].score >= G.target) { setTimeout(() => { if (G.token === tok) endGame(s.shooter); }, Math.max(900, delay)); return; }
  const keep = (s.scored || s.unlocked) && !s.selfBroken;
  const missMsg = !s.scored && !s.unlocked && !s.lockedHit && !s.selfBroken && !s.cappedHit ? ['ফসকে গেল!', 'Missed — next player'] : null;
  const capNote = keep && s.scored && G.streak.shooter === s.shooter && G.streak.count >= HIT_CAP;
  if (missMsg) toast(...missMsg);
  setTimeout(() => {
    if (G.token !== tok || G.phase !== 'resolve') return;
    let msg = missMsg, important = false;
    if (keep) {
      msg = s.unlocked ? null : ['আবার মারো! 🔥', 'Shoot again!'];
      if (capNote) { msg = ['একই গুটিতে টানা ৩ বার হিট! অন্য গুটিতে মারুন বা খোপে ফেলুন', 'Max 3 hits reached on this marble!']; important = true; }
    } else {
      if (s.cappedHit) { msg = ['একই গুটিতে টানা ৩ বার হিট! এই হিট গোনা হয়নি', "Max 3 hits on this marble — that one didn't count · next player"]; important = true; }
      G.turnPos = (G.turnPos + 1) % G.order.length; G.cur = G.order[G.turnPos]; G.streak = newStreak();
    }
    if (enforceGap(G.cur) && !important) msg = ['দেড় বিঘত দূরে! ✋', 'Too close — moved 1.5 bighot apart'];
    startTurn(!keep);
    if (msg && (keep || msg !== missMsg)) toast(...msg);
    if (G.mode === 'online') Net.send({ t: 'turn', state: snapState(), newPlayer: !keep, msg });
  }, delay);
}
function resolveToss(tok) {
  G.tossIdx++;
  if (G.tossIdx < G.n) {
    setTimeout(() => {
      if (G.token !== tok || G.phase !== 'resolve') return;
      G.cur = G.tossIdx; startTurn(true);
      if (G.mode === 'online') Net.send({ t: 'turn', state: snapState(), newPlayer: true });
    }, 700);
    return;
  }
  // everyone has thrown → rank by distance from the khop centre (in the khop = 0)
  const rank = range(G.n).map((i) => ({ i, d: phys[i].cap ? 0 : Math.hypot(phys[i].x, phys[i].z) })).sort((a, b) => a.d - b.d || a.i - b.i);
  rank.forEach((r) => { G.players[r.i].toss = r.d; });
  G.order = rank.map((r) => r.i);
  G.phase = 'tossResult';
  showTossBoard(rank);
  if (G.mode === 'online') Net.send({ t: 'tossResult', ranking: rank });
  setTimeout(() => {
    if (G.token !== tok) return;
    hideTossBoard();
    range(G.n).filter((i) => phys[i].cap).forEach((i) => respawnFromHole(i));
    G.stage = 'main'; G.turnPos = 0; G.cur = G.order[0]; G.streak = newStreak();
    const first = G.players[G.cur];
    announce(`${first.name} প্রথম!`, `${first.en} plays first`);
    setTimeout(() => {
      if (G.token !== tok) return;
      if (enforceGap(G.cur)) toast('দেড় বিঘত দূরে! ✋', 'Marbles moved 1.5 bighot from the first player');
      startTurn(false);
      if (G.mode === 'online') Net.send({ t: 'turn', state: snapState(), newPlayer: false });
    }, 600);
  }, 4200);
}
export function endGame(w) {
  if (G.mode === 'online' && Net.role === 'host') Net.send({ t: 'over', w, state: snapState() });
  G.phase = 'over'; updateHUD();
  sfx.fanfare();
  const tok = G.token;
  for (let k = 0; k < 5; k++) setTimeout(() => { if (G.token === tok) confetti(vis[w].x, vis[w].z); }, k * 320);
  setTimeout(() => {
    if (G.token !== tok) return;
    const p = G.players[w];
    const mine = p.me || (G.mode === 'ai' && p.kind === 'human');
    $('winWho').textContent = mine ? 'তুমি জিতেছো!' : `${p.name} জিতেছে!`;
    $('winEn').textContent = mine ? 'You win!' : `${p.en} wins!`;
    $('winLine').textContent = G.target === 15 ? 'পনেরোয় পনেরো — খেলা ফিনিশ!' : 'বিশে বিশ — খেলা ফিনিশ!';
    const acc = (q) => (q.shots ? Math.round((q.hits / q.shots) * 100) : 0);
    $('winStats').innerHTML = range(G.n).sort((a, b) => G.players[b].score - G.players[a].score).map((i) => {
      const q = G.players[i];
      return `<div class="srow" style="${ballStyle(i)}"><span class="sw ball"></span><span class="n">${esc(q.name)}</span>
        <small>${toBn(q.shots)} শট · ${toBn(acc(q))}%${q.breaks ? ` · 💥${toBn(q.breaks)}` : ''}</small><b>${toBn(q.score)}</b></div>`;
    }).join('');
    $('win').classList.remove('hidden');
  }, 2200);
}
