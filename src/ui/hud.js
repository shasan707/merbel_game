// HUD, toasts, popups and the menu-backdrop layout.
import { esc, range, toBn } from '../core/util.js';
import { $ } from './dom.js';
import { CFG, MAXP, RHYMES, STYLES, ballStyle } from '../core/config.js';
import { heightAt } from '../render/terrain.js';
import { CRACK_TEX, marbleMeshes } from '../render/marbles.js';
import { sfx } from '../audio/sfx.js';
import { Voice } from '../audio/voice.js';
import { G, phys, vis } from '../game/state.js';

// decorative layout for the menu backdrop
export function decorate() {
  for (let i = 0; i < MAXP; i++) {
    const a = i * 0.9 + 0.4, r = 3.2 + (i % 3) * 2.2;
    Object.assign(phys[i], { x: Math.cos(a) * r, z: Math.sin(a) * r, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: false });
    Object.assign(vis[i], { x: phys[i].x, z: phys[i].z, y: CFG.R + heightAt(phys[i].x, phys[i].z), mode: 'field', anim: null });
    setWear(i, 100);
  }
}

/* ---------- wear visuals ---------- */
export function setWear(i, hp) {
  const M = marbleMeshes[i];
  const st = hp < 30 ? 2 : hp < 60 ? 1 : 0;
  M.crack.visible = st > 0;
  if (st > 0) M.crack.material.map = CRACK_TEX[st - 1];
  M.glass.roughness = 0.04 + (1 - hp / 100) * 0.14;
}

/* ---------- HUD ---------- */
export function buildHUD() {
  const b = $('board'); b.innerHTML = '';
  G.players.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'chip' + (p.me ? ' me' : ''); el.id = 'chip' + i; el.setAttribute('style', ballStyle(i));
    el.innerHTML = `<div class="ord hidden"></div><div class="sw ball"></div><div class="info"><div class="nm"></div>
      <div class="bars"><div class="prog"><i></i></div><div class="hpb"><i></i></div></div></div><div class="sc"></div><div class="lk hidden">🔒 খোপ</div>`;
    b.appendChild(el);
  });
}
let lastActiveChip = -1;
export function resetActiveChip() { lastActiveChip = -1; }
export function updateHUD() {
  const b = $('board');
  const order = G.stage === 'main' ? G.order : range(G.n);
  order.forEach((i, k) => {
    const el = $('chip' + i); if (!el) return;
    b.appendChild(el);
    const p = G.players[i];
    const ord = el.querySelector('.ord');
    ord.classList.toggle('hidden', G.stage !== 'main'); ord.textContent = toBn(k + 1);
    el.querySelector('.nm').textContent = p.name + (p.left ? ' 🤖' : '');
    el.querySelector('.sc').textContent = toBn(p.score);
    el.querySelector('.prog i').style.width = `${Math.min(100, (p.score / G.target) * 100)}%`;
    const hb = el.querySelector('.hpb i'), hp = Math.max(0, p.hp);
    hb.style.width = `${hp}%`; hb.style.background = `hsl(${hp * 1.2},85%,50%)`;
    el.querySelector('.lk').classList.toggle('hidden', !(G.khopRule && p.needKhop));
    el.classList.toggle('active', i === G.cur && G.phase !== 'over');
    el.classList.toggle('broken', vis[i].mode === 'hidden');
    el.classList.toggle('left', !!p.left);
    el.title = `${p.name} — ${Math.round(hp)}%`;
  });
  if (G.cur !== lastActiveChip) { lastActiveChip = G.cur; const el = $('chip' + G.cur); if (el) el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }
  const p = G.players[G.cur]; if (!p) return;
  let main, sub;
  if (G.stage === 'toss') {
    main = p.kind === 'human' ? (G.mode === 'pvp' ? `🎯 ${p.name}: প্রথম দান` : '🎯 তোমার প্রথম দান') : p.kind === 'remote' ? `⏳ ${p.name} ছুঁড়ছে…` : `🤖 ${p.name} ছুঁড়ছে…`;
    sub = 'খোপের যত কাছে, তত আগে খেলা · Closest to the Khop plays first';
  } else {
    main = p.kind === 'remote' ? `⏳ ${p.name}-এর পালা…` : p.kind === 'ai' ? `🤖 ${p.name} ভাবছে…` : G.mode === 'pvp' ? `🎯 ${p.name}-এর পালা` : '🎯 তোমার পালা';
    sub = G.khopRule && p.needKhop ? 'আগে খোপে মার্বেল ফেলো! · Drop it in the Khop first'
      : G.n > 2 ? 'যেকোনো মার্বেলে মারো! · Hit any other marble' : 'প্রতিপক্ষের মার্বেলে মারো! · Hit the other marble';
  }
  $('turn').innerHTML = `${esc(main)}<small>${esc(sub)}</small>`;
}
let toastT = 0;
export function toast(bn, en) {
  const t = $('toast'); t.innerHTML = `<b>${esc(bn)}</b>${en ? `<small>${esc(en)}</small>` : ''}`;
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), String(bn).length > 26 ? 3400 : 1900);
}
export function announce(big, sub) {
  const a = $('announce'); $('annBig').textContent = big; $('annSub').textContent = sub || '';
  a.classList.remove('show'); void a.offsetWidth; a.classList.add('show');
}
export function showRhyme(n, pi) {
  const r = RHYMES[n - 1]; if (!r) return;
  const box = $('rhymes'); box.innerHTML = '';
  const el = document.createElement('div'); el.className = 'rhyme';
  el.style.setProperty('--pc', STYLES[pi].ui);
  const who = G.n > 2 || G.players[pi].kind !== 'human' ? `${esc(G.players[pi].name)} · ` : '';
  el.innerHTML = `<div class="num">${who}+১ · ${toBn(n)}</div><div class="bn">${r.bn}</div><div class="en">${r.en}</div>`;
  box.appendChild(el); setTimeout(() => el.remove(), 3000);
  sfx.dhol(); sfx.chime(n);
  setTimeout(() => Voice.say(r), 250);
}
let shatT = 0;
export function showShatterPopup(i, before, after) {
  const el = $('shatter');
  $('shatWho').textContent = `${G.players[i].name}: ${toBn(before)} → ${toBn(after)}`;
  el.classList.remove('hidden', 'show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(shatT); shatT = setTimeout(() => el.classList.add('hidden'), 3000);
}
export function showTossBoard(ranking) {
  const medals = ['🥇', '🥈', '🥉'];
  $('tossTitle').textContent = `${G.players[ranking[0].i].name} প্রথম দান পেল!`;
  $('tossList').innerHTML = ranking.map((r, k) => {
    const p = G.players[r.i];
    return `<div class="trow" style="${ballStyle(r.i)};animation-delay:${k * 0.12}s"><span class="tk">${medals[k] || toBn(k + 1)}</span>
      <span class="sw ball"></span><span class="tn">${esc(p.name)}</span><span class="td">${r.d <= 0 ? 'খোপে! 🎯' : toBn(r.d.toFixed(2))}</span></div>`;
  }).join('');
  $('tossBoard').classList.remove('hidden');
  sfx.chime(4); sfx.dhol();
}
export const hideTossBoard = () => $('tossBoard').classList.add('hidden');
export function showPower(p, loft) {
  const show = p > 0;
  $('power').classList.toggle('show', show); $('plabel').classList.toggle('show', show);
  $('pfill').style.height = `${(p * 100).toFixed(1)}%`;
  const lab = $('plabel'); lab.textContent = `${loft ? '🌈 ' : ''}${Math.round(p * 100)}%`;
  lab.style.color = loft ? '#8fdcff' : `hsl(${(1 - p) * 120},90%,60%)`;
}
export const hideHint = () => { $('hint').style.opacity = 0; };
export const showHint = () => { $('hint').style.opacity = 1; };
