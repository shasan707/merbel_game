// Pointer, touch and keyboard input; camera orbit; HUD buttons.
import * as THREE from 'three';
import { clamp } from './core/util.js';
import { $ } from './ui/dom.js';
import { CFG } from './core/config.js';
import { shotVel } from './core/physics.js';
import { IS_TOUCH, camera, canvas } from './render/scene.js';
import { sfx } from './audio/sfx.js';
import { CAM, G, cam, phys, vis } from './game/state.js';
import { hideHint, showPower, toast } from './ui/hud.js';
import { fireShot, nearestOpponent } from './game/rules.js';
import { hidePreview, updatePreview } from './game/preview.js';
import { showMenu } from './ui/menu.js';
import { Net } from './net/online.js';

/* =====================================================================
   INPUT
   ===================================================================== */
export const drag = { active: false, id: null, sx: 0, sy: 0, cx: 0, cy: 0, power: 0, base: null, dir: { x: 0, z: 1 }, two: false, loft: false };
const pointers = new Map();
export let orbit = null;   // { x, y, pinch } while the camera is being dragged
const avgPt = () => { let x = 0, y = 0; pointers.forEach((p) => { x += p.x; y += p.y; }); const n = Math.max(1, pointers.size); return { x: x / n, y: y / n }; };
const pinchDist = () => { const p = [...pointers.values()]; return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0; };
function canAim() { return G.phase === 'aim' && !G.paused && G.players[G.cur] && G.players[G.cur].kind === 'human'; }
export function cancelDrag() { drag.active = false; $('dragsvg').classList.add('hidden'); showPower(0); hidePreview(); G.aimVis = null; }
/* ---- screen ↔ world helpers ---- */
const raycaster = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3(), _sv = new THREE.Vector3(), _right = new THREE.Vector3();
export function toScreen(x, y, z) { _sv.set(x, y, z).project(camera); return { x: (_sv.x + 1) / 2 * innerWidth, y: (1 - _sv.y) / 2 * innerHeight, ok: _sv.z < 1 }; }
function groundPoint(px, py, y0) {
  _ndc.set((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera); _plane.constant = -y0;
  return raycaster.ray.intersectPlane(_plane, _hit);
}
// is the pointer on the active marble (or inside its aiming ring)?
function onActiveMarble(px, py) {
  const v = vis[G.cur]; if (!v || v.mode !== 'field') return false;
  const c = toScreen(v.x, v.y, v.z); if (!c.ok) return false;
  _right.setFromMatrixColumn(camera.matrixWorld, 0);
  const ringR = CFG.R * 2.2, e = toScreen(v.x + _right.x * ringR, v.y + _right.y * ringR, v.z + _right.z * ringR);
  const pr = Math.hypot(e.x - c.x, e.y - c.y);
  return Math.hypot(px - c.x, py - c.y) <= Math.max(IS_TOUCH ? 46 : 32, pr * 1.25);
}
export function updateAim() {
  drag.loft = G.loft || drag.two || !!(keys.ShiftLeft || keys.ShiftRight);
  const dx = drag.cx - drag.sx, dy = drag.cy - drag.sy, len = Math.hypot(dx, dy);
  drag.power = clamp(len / (Math.min(innerWidth, innerHeight) * 0.36), 0, 1);
  if (len > 4) {
    // slingshot: aim from where the finger is on the ground back through the marble (works from any camera angle)
    const m = phys[G.cur], v = vis[G.cur];
    const P = groundPoint(drag.cx, drag.cy, v.y - CFG.R);
    const ax = P ? m.x - P.x : 0, az = P ? m.z - P.z : 0;
    if (P && ax * ax + az * az > 0.0025 && P.distanceTo(camera.position) < 200) drag.base = Math.atan2(ax, az);
    else {   // fallback: screen-space pull relative to the camera heading
      const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -fz, rz = fx;
      drag.base = Math.atan2(-rx * dx + fx * dy, -rz * dx + fz * dy);
    }
  }
  if (drag.base !== null) {
    const t = performance.now() / 1000;
    const a = drag.base + (Math.sin(t * 2.1) * 0.6 + Math.sin(t * 3.4 + 1.3) * 0.4) * (CFG.swayBase + CFG.swayPow * drag.power * drag.power) * (drag.loft ? 1.25 : 1);
    drag.dir = { x: Math.sin(a), z: Math.cos(a) };
  }
  showPower(drag.power, drag.loft);
  const svg = $('dragsvg'); svg.classList.remove('hidden');
  const col = drag.loft ? `hsl(${195 - drag.power * 25},90%,64%)` : `hsl(${(1 - drag.power) * 120},90%,60%)`;
  const L = $('dl'); L.setAttribute('x1', drag.sx); L.setAttribute('y1', drag.sy); L.setAttribute('x2', drag.cx); L.setAttribute('y2', drag.cy); L.style.stroke = col;
  $('dc0').setAttribute('cx', drag.sx); $('dc0').setAttribute('cy', drag.sy);
  $('dc1').setAttribute('cx', drag.cx); $('dc1').setAttribute('cy', drag.cy); $('dc1').style.stroke = col;
  updatePreview(drag.dir, drag.power, drag.loft);
}
/* Touch/mouse: press ON your marble (or its ring) → slingshot aim (ground roll).  Put a second finger
   down while pulling (দুই আঙুলে) → lofted throw; the 🌈 button / L key / Shift do the same on desktop.
   Press anywhere else → orbit the camera 360° and tilt it.  Two fingers elsewhere → orbit + pinch-zoom.
   Right mouse button always orbits; the wheel zooms. */
function startOrbit() { const a = avgPt(); orbit = { x: a.x, y: a.y, pinch: pinchDist() }; }
function pointerEnd(e, cancelled) {
  pointers.delete(e.pointerId);
  if (orbit) { if (pointers.size === 0) orbit = null; else startOrbit(); return; }
  if (drag.active && e.pointerId === drag.id) {
    const p = drag.power, d = drag.dir, L = drag.loft;
    cancelDrag();
    if (!cancelled && p > 0.04 && canAim()) { const v = shotVel(d.x, d.z, p, L); fireShot(v.vx, v.vz, p, v.vy); }
    else if (G.mode === 'online') Net.send({ t: 'aimEnd', seat: G.cur });
  }
}
// "ক্যামেরা ঠিক করুন": snap back behind the active marble, facing the khop
function resetView() {
  cam.overview = false; $('bView').classList.remove('on');
  const m = phys[G.cur];
  if (m && G.phase !== 'menu') {
    let tx = 0, tz = 0;
    if (Math.hypot(m.x, m.z) < 1.2) { const o = nearestOpponent(G.cur); if (o >= 0) { tx = phys[o].x; tz = phys[o].z; } }
    cam.yawTarget = Math.atan2(tx - m.x, tz - m.z);
  }
  cam.auto = true; cam.reset = true;
  sfx.ui();
}
// গড়ানো / তোলা — ground roll or lofted throw (for mouse users and one-finger play)
export function setLoft(on, quiet) {
  G.loft = !!on;
  const b = $('bLoft'); b.classList.toggle('on', G.loft);
  b.innerHTML = G.loft ? '🌈<span>তোলা<br>Loft</span>' : '⚪<span>গড়ানো<br>Ground</span>';
  if (!quiet) { sfx.ui(); toast(G.loft ? 'তুলে মারা 🌈' : 'গড়িয়ে মারা ⚪', G.loft ? 'Lofted throw — sails over clods & marbles' : 'Ground roll'); }
}
const keys = {};

export function initInput() {
  canvas.addEventListener('pointerdown', (e) => {
    sfx.init();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (pointers.size >= 2) {
      if (drag.active) { drag.two = true; return; }   // second finger while pulling → দুই আঙুলে তুলে মারা (lofted throw)
      startOrbit(); return;
    }
    if (e.button !== 2 && canAim() && onActiveMarble(e.clientX, e.clientY)) {
      Object.assign(drag, { active: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, power: 0, base: null, two: false, loft: G.loft });
      hideHint();
      return;
    }
    if (G.phase !== 'menu') startOrbit();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (orbit) {
      const a = avgPt(), dx = a.x - orbit.x, dy = a.y - orbit.y;
      cam.yaw -= dx * 0.0065;
      cam.pitch = clamp(cam.pitch + dy * 0.0045, CAM.pitchMin, CAM.pitchMax);
      if (orbit.pinch > 0 && pointers.size >= 2) { const pd = pinchDist(); if (pd > 0) { cam.dist = clamp(cam.dist * (orbit.pinch / pd), CAM.distMin, CAM.distMax); orbit.pinch = pd; } }
      if (Math.abs(dx) + Math.abs(dy) > 0) { cam.auto = false; cam.reset = false; }
      orbit.x = a.x; orbit.y = a.y;
      return;
    }
    if (drag.active && e.pointerId === drag.id) { drag.cx = e.clientX; drag.cy = e.clientY; }
  });
  canvas.addEventListener('pointerup', (e) => pointerEnd(e, false));
  canvas.addEventListener('pointercancel', (e) => pointerEnd(e, true));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist + e.deltaY * 0.006, CAM.distMin, CAM.distMax); cam.reset = false; e.preventDefault(); }, { passive: false });
  $('bReset').onclick = resetView;
  $('bLoft').onclick = () => setLoft(!G.loft);
  $('bView').onclick = () => { cam.overview = !cam.overview; $('bView').classList.toggle('on', cam.overview); sfx.ui(); };
  $('bMute').onclick = () => { sfx.init(); sfx.setMuted(!sfx.muted); $('bMute').textContent = sfx.muted ? '🔇' : '🔊'; if (sfx.muted && 'speechSynthesis' in window) speechSynthesis.cancel(); };
  $('bMenu').onclick = () => showMenu(true);
  addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (keys[e.code]) return; keys[e.code] = true;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') cam.rot = 1;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') cam.rot = -1;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') cam.tilt = -1;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') cam.tilt = 1;
    if (e.code === 'KeyR') resetView();
    if (e.code === 'KeyL') setLoft(!G.loft);
    if (e.code === 'KeyV') $('bView').click();
    if (e.code === 'KeyM') $('bMute').click();
    if (e.code === 'Escape' && G.phase !== 'menu') { if ($('menu').classList.contains('hidden')) showMenu(true); else if (!$('bResume').classList.contains('hidden')) $('bResume').click(); }
  });
  addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && cam.rot === 1) cam.rot = 0;
    if ((e.code === 'ArrowRight' || e.code === 'KeyD') && cam.rot === -1) cam.rot = 0;
    if ((e.code === 'ArrowUp' || e.code === 'KeyW') && cam.tilt === -1) cam.tilt = 0;
    if ((e.code === 'ArrowDown' || e.code === 'KeyS') && cam.tilt === 1) cam.tilt = 0;
  });
}
