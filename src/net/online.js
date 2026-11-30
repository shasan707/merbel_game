// Online rooms: WebRTC star topology over PeerJS; the host is the referee.
import { clamp, cleanName, esc, toBn } from '../core/util.js';
import { $ } from '../ui/dom.js';
import { CFG, MAXP, ballStyle } from '../core/config.js';
import { LOFT } from '../core/physics.js';
import { sfx } from '../audio/sfx.js';
import { G } from '../game/state.js';
import { hideTossBoard, showPower, showTossBoard, toast, updateHUD } from '../ui/hud.js';
import { applyState, endGame, myName, newGame, shoot, startTurn } from '../game/rules.js';
import { DIFF } from '../game/ai.js';
import { GUIDE, hidePreview, updatePreview } from '../game/preview.js';
import { applyModeUI, readOptions, selectSeg, showMenu } from '../ui/menu.js';

/* =====================================================================
   ONLINE — star topology over WebRTC (PeerJS). Host = seat 0 = referee.
   Guests talk only to the host; the host relays shots/aim to everyone,
   runs the bots, resolves every shot and broadcasts the settled state.
   ===================================================================== */
const PEER_PREFIX = 'chora-mrbl-';
let Peer = null;   // the PeerJS class, loaded on demand
export const Net = {
  peer: null, role: null, conns: new Map(), conn: null, seat: -1, code: '', lobby: [], started: false, roster: null,
  async load() {
    if (Peer) return;
    try { ({ Peer } = await import('peerjs')); }
    catch (_) { throw new Error('PeerJS লোড হয়নি · could not load PeerJS'); }
  },
  opts() {
    return { debug: 1, config: { iceServers: [
      { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    ] } };
  },
  genCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += A[(Math.random() * A.length) | 0]; return c; },
  async host() {
    await this.load(); this.close();
    const code = this.genCode(), peer = new Peer(PEER_PREFIX + code, this.opts());
    this.peer = peer; this.role = 'host'; this.seat = 0; this.started = false;
    this.lobby = [{ seat: 0, name: myName() || 'হোস্ট' }];
    peer.on('open', () => { if (this.peer === peer) { this.code = code; renderLobby(); } });
    peer.on('connection', (c) => {
      c.on('open', () => {
        if (this.peer !== peer) { c.close(); return; }
        if (this.started) { c.send({ t: 'started' }); setTimeout(() => c.close(), 400); return; }
        if (this.lobby.length >= G.n) { c.send({ t: 'full' }); setTimeout(() => c.close(), 400); return; }
        let seat = 1; while (this.lobby.some((l) => l.seat === seat)) seat++;
        c.__seat = seat; this.conns.set(seat, c);
        this.lobby.push({ seat, name: `খেলোয়াড় ${toBn(seat + 1)}` }); this.lobby.sort((a, b) => a.seat - b.seat);
        c.send({ t: 'welcome', seat });
        this.broadcastLobby();
      });
      c.on('data', (d) => { if (this.conns.get(c.__seat) === c) onHostMsg(c.__seat, d); });
      const gone = () => { if (this.conns.get(c.__seat) === c) onGuestLeft(c.__seat); };
      c.on('close', gone); c.on('error', gone);
    });
    peer.on('error', (e) => {
      if (this.peer !== peer) return;
      if (e.type === 'unavailable-id') { this.host(); return; }
      if (e.type === 'peer-unavailable') return;
      setNet('❌ সংযোগ সমস্যা · Connection error: ' + esc(e.type));
    });
  },
  async join(code) {
    await this.load(); this.close();
    const peer = new Peer(this.opts());
    this.peer = peer; this.role = 'guest'; this.seat = -1;
    peer.on('open', () => {
      const c = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
      this.conn = c;
      c.on('open', () => { if (this.conn === c) { c.send({ t: 'hello', name: myName() }); setNet('<span class="spin">⏳</span> যুক্ত হয়েছে · Connected — waiting for the host…'); } });
      c.on('data', (d) => { if (this.conn === c) onGuestMsg(d); });
      const lost = () => { if (this.conn === c) onHostLost(); };
      c.on('close', lost); c.on('error', lost);
      setTimeout(() => { if (this.conn === c && !c.open) setNet('❌ যুক্ত হওয়া গেল না · Could not connect (network may block peer-to-peer). Try another network / mobile data.'); }, 15000);
    });
    peer.on('error', (e) => {
      if (this.peer !== peer) return;
      setNet(e.type === 'peer-unavailable' ? '❌ এই কোডে কোনো রুম নেই · No room with that code' : '❌ সংযোগ সমস্যা · Connection error: ' + esc(e.type));
    });
  },
  broadcast(m, except = -1) { for (const [s, c] of this.conns) if (s !== except && c.open) { try { c.send(m); } catch (_) {} } },
  toHost(m) { try { if (this.conn && this.conn.open) this.conn.send(m); } catch (_) {} },
  send(m) { if (this.role === 'host') this.broadcast(m); else if (this.role === 'guest') this.toHost(m); },
  broadcastLobby() { this.broadcast({ t: 'lobby', lobby: this.lobby, size: G.n, botFill: G.botFill }); renderLobby(); },
  close() {
    const cs = [...this.conns.values()], c = this.conn, p = this.peer;
    this.conns = new Map(); this.conn = null; this.peer = null; this.role = null; this.lobby = []; this.started = false; this.roster = null;
    for (const x of cs) { try { x.close(); } catch (_) {} }
    try { if (c) c.close(); } catch (_) {}
    try { if (p) p.destroy(); } catch (_) {}
  },
};
export function setNet(html) { $('netStatus').innerHTML = html; }
function lobbyChips() {
  const size = G.n, chips = [];
  for (let s = 0; s < size; s++) {
    const L = Net.lobby.find((l) => l.seat === s);
    chips.push(L ? `<span><i class="ball" style="${ballStyle(s)}"></i>${esc(L.name)}${s === Net.seat ? ' (তুমি)' : ''}</span>`
      : `<span class="empty"><i class="ball" style="${ballStyle(s)}"></i>${G.botFill ? '🤖 বট' : 'খালি · empty'}</span>`);
  }
  return `<div class="lobby">${chips.join('')}</div>`;
}
function renderLobby() {
  if (Net.role === 'host') {
    if (!Net.code) return;
    const link = `${location.origin}${location.pathname}?room=${Net.code}`;
    const humans = Net.lobby.length, total = G.botFill ? G.n : humans, can = total >= 2 && humans >= 1;
    setNet(`<div>বন্ধুদের কোড বা লিংক পাঠাও · Send this to your friends</div><div class="code">${Net.code}</div>
      <div class="link">${esc(link)}</div><button class="ghost" id="bShare">🔗 লিংক শেয়ার · Share link</button>
      ${lobbyChips()}<div>${toBn(humans)} / ${toBn(G.n)} যোগ দিয়েছে · joined</div>
      <button class="play small" id="bStart" ${can ? '' : 'disabled'}>▶ খেলা শুরু · Start (${toBn(total)} জন)</button>`);
    $('bShare').onclick = async () => {
      try {
        if (navigator.share) await navigator.share({ title: 'ছড়া মার্বেল', text: `চলো মার্বেল খেলি! Room code: ${Net.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('লিংক কপি হয়েছে', 'Link copied'); }
      } catch (_) {}
    };
    $('bStart').onclick = () => { sfx.init(); hostStart(); };
  } else if (Net.role === 'guest') {
    setNet(`<div>✅ রুমে আছো · You're in the room</div>${lobbyChips()}<div><span class="spin">⏳</span> হোস্ট খেলা শুরু করবে… · Waiting for the host to start</div>`);
  }
}
function hostStart() {
  readOptions();
  const humans = [...Net.lobby].sort((a, b) => a.seat - b.seat);
  const n = G.botFill ? Math.max(G.n, humans.length) : humans.length;
  if (n < 2) { toast('অন্তত ২ জন লাগবে', 'Need at least 2 players'); return; }
  const roster = humans.map((L) => ({ name: L.name, type: 'human', from: L.seat }));
  while (roster.length < n) roster.push({ name: `বট ${toBn(roster.length)}`, type: 'bot' });
  // re-number guest seats so the roster is 0..n-1
  const conns = new Map();
  roster.forEach((r, ns) => { if (r.type === 'human' && r.from !== 0) { const c = Net.conns.get(r.from); if (c) { c.__seat = ns; conns.set(ns, c); } } });
  Net.conns = conns; Net.started = true;
  Net.roster = roster.map((r) => ({ name: r.name, type: r.type }));
  launchOnline();
}
export function hostRematch() {
  if (!Net.roster) return;
  // players who left stay as bots
  Net.roster = Net.roster.map((r, i) => ({ name: r.name, type: i === 0 || Net.conns.has(i) ? r.type : 'bot' }));
  launchOnline();
}
function launchOnline() {
  const cfg = { khopRule: G.khopRule, wear: G.wear, guide: G.guide, target: G.target, difficulty: G.difficulty };
  for (const [s, c] of Net.conns) { try { c.send({ t: 'start', cfg, roster: Net.roster, seat: s }); } catch (_) {} }
  startOnlineLocal(cfg, Net.roster, 0);
}
function startOnlineLocal(cfg, roster, mySeat) {
  G.mode = 'online';
  G.khopRule = !!cfg.khopRule; G.wear = ['off', 'real', 'arcade'].includes(cfg.wear) ? cfg.wear : 'real'; G.guide = GUIDE[cfg.guide] ? cfg.guide : 'short';
  G.target = cfg.target === 15 ? 15 : 20; G.difficulty = DIFF[cfg.difficulty] ? cfg.difficulty : 'normal';
  Net.seat = mySeat;
  const rs = roster.slice(0, MAXP).map((r, i) => ({
    name: cleanName(r.name) || `খেলোয়াড় ${toBn(i + 1)}`, en: cleanName(r.name) || `Player ${i + 1}`,
    kind: i === mySeat ? 'human' : (r.type === 'bot' && Net.role === 'host') ? 'ai' : 'remote', me: i === mySeat, bot: r.type === 'bot',
  }));
  newGame(rs);
}
const validShot = (d) => {
  const vx = +d.vx, vz = +d.vz, vy = +d.vy || 0;
  return isFinite(vx) && isFinite(vz) && isFinite(vy) && vy >= 0 && vy <= LOFT.max + 1e-6 && Math.hypot(vx, vz) <= CFG.maxShot + 1e-6
    ? { vx, vz, vy, p: clamp(+d.p || 0.5, 0, 1) } : null;
};
function remoteAim(d) {
  const p = clamp(+d.p || 0, 0, 1), x = +d.x, z = +d.z;
  if (isFinite(x) && isFinite(z)) { updatePreview({ x, z }, p, !!d.l); showPower(p, !!d.l); }
}
function onHostMsg(seat, d) {
  if (!d || typeof d !== 'object') return;
  switch (d.t) {
    case 'hello': {
      const L = Net.lobby.find((l) => l.seat === seat);
      if (L && !Net.started) { L.name = cleanName(d.name) || L.name; Net.broadcastLobby(); }
      break;
    }
    case 'aim': if (G.phase === 'remote' && G.cur === seat) { remoteAim(d); Net.broadcast({ t: 'aim', seat, x: +d.x, z: +d.z, p: +d.p, l: d.l ? 1 : 0 }, seat); } break;
    case 'aimEnd': if (G.phase === 'remote' && G.cur === seat) { hidePreview(); showPower(0); G.aimVis = null; Net.broadcast({ t: 'aimEnd', seat }, seat); } break;
    case 'shot': {
      const v = validShot(d);
      if (!v || G.phase !== 'remote' || G.cur !== seat) return;
      shoot(v.vx, v.vz, v.p, v.vy);
      Net.broadcast({ t: 'shot', seat, vx: v.vx, vz: v.vz, vy: v.vy, p: v.p }, seat);
      break;
    }
    case 'rematch': if (G.phase === 'over') hostRematch(); break;
  }
}
function onGuestLeft(seat) {
  Net.conns.delete(seat);
  if (!Net.started) { Net.lobby = Net.lobby.filter((l) => l.seat !== seat); Net.broadcastLobby(); return; }
  const p = G.players[seat]; if (!p) return;
  p.kind = 'ai'; p.left = true;
  toast(`${p.name} চলে গেছে`, 'left — a bot takes over');
  Net.broadcast({ t: 'left', seat });
  updateHUD();
  if (G.cur === seat && G.phase === 'remote') startTurn(false);   // the bot takes this turn
}
function onGuestMsg(d) {
  if (!d || typeof d !== 'object') return;
  switch (d.t) {
    case 'welcome': Net.seat = d.seat | 0; break;
    case 'lobby':
      if (Array.isArray(d.lobby)) Net.lobby = d.lobby.map((l) => ({ seat: l.seat | 0, name: cleanName(l.name) }));
      G.n = clamp(d.size | 0, 2, MAXP); G.botFill = !!d.botFill; renderLobby();
      break;
    case 'start': if (Array.isArray(d.roster) && d.roster.length >= 2) startOnlineLocal(d.cfg || {}, d.roster, d.seat | 0); break;
    case 'aim': if (G.phase === 'remote' && d.seat === G.cur) remoteAim(d); break;
    case 'aimEnd': if (G.phase === 'remote' && d.seat === G.cur) { hidePreview(); showPower(0); G.aimVis = null; } break;
    case 'shot': { const v = validShot(d); if (v && G.phase === 'remote' && d.seat === G.cur) shoot(v.vx, v.vz, v.p, v.vy); break; }
    case 'turn':
      hideTossBoard(); applyState(d.state); startTurn(!!d.newPlayer);
      if (Array.isArray(d.msg)) toast(String(d.msg[0]), String(d.msg[1] || ''));
      if (d.newPlayer && G.stage === 'main' && G.players[G.cur].kind !== 'human') {} // HUD shows whose turn
      break;
    case 'tossResult':
      if (Array.isArray(d.ranking)) {
        const rank = d.ranking.filter((r) => r && r.i >= 0 && r.i < G.n).map((r) => ({ i: r.i | 0, d: +r.d || 0 }));
        rank.forEach((r) => { G.players[r.i].toss = r.d; });
        G.phase = 'tossResult'; showTossBoard(rank);
      }
      break;
    case 'over': applyState(d.state); endGame(clamp(d.w | 0, 0, G.n - 1)); break;
    case 'left': { const p = G.players[d.seat | 0]; if (p) { p.left = true; toast(`${p.name} চলে গেছে`, 'left — a bot takes over'); updateHUD(); } break; }
    case 'full': setNet('❌ রুম ভর্তি · That room is full'); Net.close(); break;
    case 'started': setNet('❌ খেলা আগেই শুরু হয়ে গেছে · That game already started'); Net.close(); break;
  }
}
function onHostLost() {
  const playing = G.mode === 'online' && G.phase !== 'menu';
  Net.close();
  setNet('সংযোগ বিচ্ছিন্ন · Disconnected from the host');
  if (!playing) return;
  toast('হোস্ট চলে গেছে', 'The host left the game');
  const tok = G.token;
  setTimeout(() => { if (G.token === tok) showMenu(false); }, 1800);
}

export function initOnline() {
  $('bHost').onclick = async () => {
    sfx.init(); readOptions(); try { localStorage.setItem('chora-name', myName()); } catch (_) {}
    setNet('<span class="spin">⏳</span> রুম খোলা হচ্ছে… · Creating room');
    try { await Net.host(); } catch (e) { setNet('❌ ' + esc(e.message)); }
  };
  $('bJoin').onclick = async () => {
    sfx.init(); try { localStorage.setItem('chora-name', myName()); } catch (_) {}
    const code = $('roomIn').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { setNet('রুম কোড লেখো · Enter the room code'); return; }
    setNet('<span class="spin">⏳</span> যুক্ত হচ্ছে… · Connecting');
    try { await Net.join(code); } catch (e) { setNet('❌ ' + esc(e.message)); }
  };
  $('roomIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bJoin').click(); });
  {
    const q = new URLSearchParams(location.search).get('room');
    if (q) {
      selectSeg('mode', 'online'); applyModeUI();
      $('roomIn').value = q.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      setNet('বন্ধুর রুম কোড পাওয়া গেছে — নাম লিখে <b>যোগ দাও</b> চাপো · Enter your name and tap <b>Join</b>');
    }
  }
  applyModeUI();
}
