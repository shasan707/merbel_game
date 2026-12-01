// Main menu and options.
import { $ } from './dom.js';
import { STYLES, ballStyle } from '../core/config.js';
import { sfx } from '../audio/sfx.js';
import { G, setMenuN } from '../game/state.js';
import { decorate, hideTossBoard, toast, updateHUD } from './hud.js';
import { localRoster, myName, newGame } from '../game/rules.js';
import { hidePreview } from '../game/preview.js';
import { cancelDrag } from '../input.js';
import { Q, setQuality } from '../render/post.js';
import { Net, hostRematch, setNet } from '../net/online.js';

export function selectSeg(key, val) {
  document.querySelectorAll(`.seg[data-key="${key}"] button`).forEach((x) => x.classList.toggle('on', x.dataset.v === String(val)));
  G[key] = val;
}
export function applyModeUI() {
  const on = G.mode === 'online';
  $('onlineRow').classList.toggle('hidden', !on);
  $('bPlay').classList.toggle('hidden', on);
  $('botFillTg').classList.toggle('hidden', !on);
  $('nameRow').classList.toggle('hidden', G.mode === 'pvp');
  $('nLabel').textContent = on ? 'রুমের আসন · Room size (2–7)' : G.mode === 'ai' ? 'খেলোয়াড় · Players (you + bots)' : 'খেলোয়াড় · Players';
  $('diffRow').style.display = G.mode === 'ai' || (on && G.botFill) ? '' : 'none';
  if (!on && Net.peer) { Net.close(); setNet(''); }
}
export function readOptions() { G.khopRule = $('optKhop').checked; G.voice = $('optVoice').checked; G.botFill = $('optBotFill').checked; }
export function showMenu(resume) {
  cancelDrag();
  const inGame = resume && G.players.length && G.phase !== 'over' && G.phase !== 'menu';
  $('bResume').classList.toggle('hidden', !inGame);
  $('menu').classList.remove('hidden'); $('win').classList.add('hidden');
  if (inGame) { if (G.mode !== 'online') G.paused = true; return; }   // online games keep running
  G.token++; G.phase = 'menu'; $('hud').classList.add('hidden'); hidePreview(); hideTossBoard();
  if (G.mode === 'online' && Net.peer) { Net.close(); setNet('খেলা ছেড়ে দিয়েছ · You left the room'); }
  setMenuN(G.n); decorate();
}

export function initMenu() {
  /* ---------- menu ---------- */
  $('deco').innerHTML = STYLES.map((s, i) => `<i class="ball" style="${ballStyle(i)};animation-delay:${i * 0.25}s"></i>`).join('');
  try { $('nameIn').value = localStorage.getItem('chora-name') || ''; } catch (_) {}
  $('nameIn').addEventListener('change', () => { try { localStorage.setItem('chora-name', myName()); } catch (_) {} });
  document.querySelectorAll('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const key = seg.dataset.key;
    let val = b.dataset.v;
    if (key === 'n' || key === 'target') val = +val;
    if (key === 'n' && Net.role === 'host' && !Net.started && val < Net.lobby.length) { toast('এত জন আগেই যোগ দিয়েছে', `${Net.lobby.length} players already joined`); return; }
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    G[key] = val;
    if (key === 'mode') applyModeUI();
    if (key === 'gfx') setQuality(val);
    if (key === 'n' && G.phase === 'menu') setMenuN(val);
    if (Net.role === 'host' && !Net.started) Net.broadcastLobby();
    sfx.init(); sfx.ui();
  }));
  $('optBotFill').addEventListener('change', () => { G.botFill = $('optBotFill').checked; applyModeUI(); if (Net.role === 'host' && !Net.started) Net.broadcastLobby(); });
  // বিঘত দাগ (span rings): a personal view setting, off by default, remembered on this device, can change mid-game
  try { G.rings = localStorage.getItem('chora-rings') === '1'; } catch (_) {}
  $('optRings').checked = G.rings;
  $('optRings').addEventListener('change', () => { G.rings = $('optRings').checked; try { localStorage.setItem('chora-rings', G.rings ? '1' : '0'); } catch (_) {} });
  selectSeg('gfx', Q.pref);   // graphics quality: a personal setting, remembered on this device
  $('bPlay').onclick = () => { sfx.init(); readOptions(); try { localStorage.setItem('chora-name', myName()); } catch (_) {} G.mode = G.mode === 'online' ? 'ai' : G.mode; newGame(localRoster()); };
  $('bResume').onclick = () => {
    sfx.init(); G.voice = $('optVoice').checked;
    $('menu').classList.add('hidden'); G.paused = false; updateHUD();
  };
  $('bAgain').onclick = () => {
    sfx.init();
    if (G.mode === 'online') {
      if (Net.role === 'host') hostRematch();
      else if (Net.conn) { Net.toHost({ t: 'rematch' }); toast('হোস্টকে জানানো হলো…', 'Asking the host for a rematch'); }
      else showMenu(false);
      return;
    }
    newGame(localRoster());
  };
  $('bToMenu').onclick = () => showMenu(false);
}
