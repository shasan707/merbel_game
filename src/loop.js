// Per-frame update: marbles, camera, decals and the fixed-step physics loop.
import * as THREE from 'three';
import { TAU, clamp, lerp, lerpAngle } from './core/util.js';
import { CFG, GAP, HIT_CAP, MAXP, STYLES } from './core/config.js';
import { isRest, physStep, shotVel } from './core/physics.js';
import { SUN_DIR, TIME, camera, flash, renderer, setShadowSize, sky, sun } from './render/scene.js';
import { heightAt, updateAmbience } from './render/terrain.js';
import { renderFrame, resizePost } from './render/post.js';
import { marbleMeshes } from './render/marbles.js';
import { activeRing, bighotGroup, bighotMesh, capSprite, capTex, holeRing, hpArc, hpBack, rangeMarks } from './render/decals.js';
import { MUD, dust, shards, sparks } from './render/particles.js';
import { sfx } from './audio/sfx.js';
import { CAM, G, PH, cam, capOffset, menuN, phys, vis } from './game/state.js';
import { decorate, showPower } from './ui/hud.js';
import { fireShot, handleEvent, nearestOpponent, onSettled } from './game/rules.js';
import { updatePreview } from './game/preview.js';
import { drag, orbit, updateAim } from './input.js';
import { Net } from './net/online.js';

/* =====================================================================
   PER-FRAME UPDATE
   ===================================================================== */
const evBuf = [];
const _axis = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _f = new THREE.Vector3();
const LIGHT_XZ = new THREE.Vector2(-SUN_DIR.x, -SUN_DIR.z).normalize();
function updateMarbles(dt) {
  let rollLevel = 0, inBowl = false;
  const shown = G.phase === 'menu' ? menuN : G.n;
  for (let i = 0; i < MAXP; i++) {
    const m = phys[i], v = vis[i], M = marbleMeshes[i];
    if (i >= shown || v.mode === 'hidden') { M.outer.visible = false; M.caustic.visible = false; continue; }
    M.outer.visible = true; M.caustic.visible = true;
    let tx, ty, tz;
    if (v.mode === 'hand') { tx = m.x; tz = m.z; ty = CFG.R + heightAt(tx, tz); }
    else if (v.anim) {
      v.anim.t += dt; const k = Math.min(1, v.anim.t / v.anim.dur);
      tx = lerp(v.anim.fx, m.x, k); tz = lerp(v.anim.fz, m.z, k);
      ty = lerp(v.anim.fy, CFG.R + heightAt(m.x, m.z), k) + Math.sin(k * Math.PI) * (v.anim.hop ?? 0.7);
      if (k >= 1) v.anim = null;
    } else if (m.cap) {
      const k = 1 - Math.exp(-dt * 8), o = capOffset(i);
      tx = lerp(v.x, o.x, k); tz = lerp(v.z, o.z, k); ty = lerp(v.y, -CFG.holeDepth + CFG.R * 0.95, k);
    } else { tx = m.x; tz = m.z; const gh = heightAt(m.x, m.z); ty = CFG.R + (m.vy !== 0 || m.y > 0 ? Math.max(gh, m.y) : gh); }
    const flying = v.mode === 'field' && !v.anim && (m.vy !== 0 || m.y > 0);
    const dx = tx - v.x, dz = tz - v.z, dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 1e-5 && dist < 2 && v.mode === 'field') { _axis.set(dz, 0, -dx).normalize(); _q.setFromAxisAngle(_axis, dist / CFG.R); M.spin.quaternion.premultiply(_q); }
    v.x = tx; v.y = ty; v.z = tz;
    let ox = 0, oz = 0;
    if (G.aimVis && i === G.cur && (G.phase === 'aim' || G.phase === 'aiAim' || G.phase === 'remote')) { ox = -G.aimVis.dir.x * G.aimVis.power * 0.12; oz = -G.aimVis.dir.z * G.aimVis.power * 0.12; }
    M.outer.position.set(tx + ox, ty, tz + oz);
    M.caustic.position.set(tx + ox + LIGHT_XZ.x * CFG.R * 0.85, (flying ? heightAt(tx, tz) : Math.max(heightAt(tx, tz), ty - CFG.R)) + 0.012, tz + oz + LIGHT_XZ.y * CFG.R * 0.85);
    const sp = Math.hypot(m.vx, m.vz);
    if (v.mode === 'field' && !m.cap && !m.out && !v.anim && !flying && sp > 0.5) {
      rollLevel += sp / 9;
      if (Math.hypot(m.x, m.z) < CFG.holeR) inBowl = true;
      v.dust += sp * dt * 7;
      while (v.dust >= 1) {
        v.dust -= 1;
        const c = 0.85 + Math.random() * 0.3;
        dust.emit(tx - (m.vx / sp) * CFG.R * 0.6 + (Math.random() - 0.5) * 0.12, ty - CFG.R + 0.04, tz - (m.vz / sp) * CFG.R * 0.6 + (Math.random() - 0.5) * 0.12,
          -m.vx * 0.05 + (Math.random() - 0.5) * 0.2, 0.15 + Math.random() * 0.25, -m.vz * 0.05 + (Math.random() - 0.5) * 0.2,
          0.7 + Math.random() * 0.6, 0.16 + Math.random() * 0.14, MUD[0] * c, MUD[1] * c, MUD[2] * c, 0.32, -0.05, 2.2, 1.5);
      }
    }
  }
  sfx.setRoll(G.phase === 'rolling' && !G.paused ? rollLevel : 0, inBowl);
}
function updateCamera(dt) {
  if (cam.rot) { cam.yaw += cam.rot * 1.7 * dt; cam.auto = false; cam.reset = false; }
  else if (cam.auto) cam.yaw = lerpAngle(cam.yaw, cam.yawTarget, 1 - Math.exp(-dt * (cam.reset ? 6 : 3.5)));
  if (cam.tilt) { cam.pitch = clamp(cam.pitch + cam.tilt * 0.9 * dt, CAM.pitchMin, CAM.pitchMax); cam.reset = false; }
  if (cam.reset) {   // "Reset view": ease pitch & zoom back to the defaults
    const k = 1 - Math.exp(-dt * 6);
    cam.pitch = lerp(cam.pitch, CAM.pitch, k); cam.dist = lerp(cam.dist, CAM.dist, k);
    if (Math.abs(cam.pitch - CAM.pitch) < 0.005 && Math.abs(cam.dist - CAM.dist) < 0.02) cam.reset = false;
  }
  const portrait = innerHeight > innerWidth;
  const wide = G.phase === 'menu' || G.phase === 'over' || G.phase === 'tossResult';
  const moving = G.phase === 'rolling' || G.phase === 'resolve';
  let spread = 0;   // how far apart the interesting marbles are → gentle zoom-out
  if (wide) _v.set(0, 0, 0);
  else if (moving) {
    let wx = 0, wz = 0, ws = 0;
    for (let i = 0; i < G.n; i++) { if (vis[i].mode !== 'field') continue; const w = 0.05 + Math.hypot(phys[i].vx, phys[i].vz) + (i === G.cur ? 0.3 : 0); wx += vis[i].x * w; wz += vis[i].z * w; ws += w; }
    if (ws > 0) _v.set(wx / ws, 0, wz / ws); else _v.set(vis[G.cur].x, 0, vis[G.cur].z);
    for (let i = 0; i < G.n; i++) {
      if (vis[i].mode !== 'field' || (i !== G.cur && Math.hypot(phys[i].vx, phys[i].vz) < 0.05)) continue;
      spread = Math.max(spread, Math.hypot(vis[i].x - _v.x, vis[i].z - _v.z));
    }
  } else {
    _v.set(vis[G.cur].x, 0, vis[G.cur].z);
    if (G.stage === 'main') { const o = nearestOpponent(G.cur); if (o >= 0) spread = Math.hypot(phys[o].x - phys[G.cur].x, phys[o].z - phys[G.cur].z) * 0.35; }
  }
  // follow the action with damping (softer while a fast marble is rolling)
  cam.focus.lerp(_v, 1 - Math.exp(-dt * (G.phase === 'rolling' ? 2.6 : 4.5)));
  cam.extra = lerp(cam.extra, clamp((spread - 3) * 0.55, 0, 14), 1 - Math.exp(-dt * 1.4));
  _f.set(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
  let desired, look;
  if (G.phase === 'menu' || G.phase === 'over') {
    cam.yaw += dt * 0.07; cam.auto = false;
    desired = _v.clone().addScaledVector(_f, -(portrait ? 34 : 27)).add(new THREE.Vector3(0, portrait ? 16 : 11, 0));
    look = new THREE.Vector3(0, 0, 0); setShadowSize(26);
  } else if (cam.overview || G.phase === 'tossResult') {
    const s = portrait ? 1.4 : 1;
    desired = new THREE.Vector3().addScaledVector(_f, -14 * s).add(new THREE.Vector3(0, 34 * s, 0));
    look = _f.clone().multiplyScalar(2.5); setShadowSize(26);
  } else {
    const dist = (cam.dist + cam.extra) * (portrait ? 1.3 : 1);
    const horiz = dist * Math.cos(cam.pitch), vert = dist * Math.sin(cam.pitch);
    desired = cam.focus.clone().addScaledVector(_f, -horiz); desired.y = vert;
    look = cam.focus.clone().addScaledVector(_f, 2.4 * Math.cos(cam.pitch));
    setShadowSize(clamp(10 + cam.extra, 10, 26));
  }
  const userDriving = !!orbit || cam.rot || cam.tilt;
  cam.pos.lerp(desired, 1 - Math.exp(-dt * (userDriving ? 14 : 4)));
  cam.look.lerp(look, 1 - Math.exp(-dt * (userDriving ? 14 : 5)));
  camera.position.copy(cam.pos);
  camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.6);
  if (cam.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * cam.shake; camera.position.y += (Math.random() - 0.5) * cam.shake;
    camera.position.z += (Math.random() - 0.5) * cam.shake; cam.shake *= Math.exp(-dt * 10);
  }
  camera.lookAt(cam.look);
  sky.position.copy(camera.position);
  const sf = cam.overview || wide ? _v.set(0, 0, 0) : cam.focus;
  sun.target.position.copy(sf); sun.position.copy(sf).addScaledVector(SUN_DIR, 40);
}
let hpArcKey = '';   // which marble/health the health arc was last built for
function updateDecals(t) {
  const show = (G.phase === 'aim' || G.phase === 'aiThink' || G.phase === 'aiAim' || G.phase === 'remote') && !G.paused && vis[G.cur].mode === 'field';
  activeRing.visible = hpBack.visible = hpArc.visible = show;
  if (show) {
    const v = vis[G.cur], y = heightAt(v.x, v.z) + 0.015;
    activeRing.position.set(v.x, y, v.z); hpBack.position.set(v.x, y, v.z); hpArc.position.set(v.x, y + 0.002, v.z);
    activeRing.material.color.set(STYLES[G.cur].ui);
    const s = 1 + Math.sin(t * 5) * 0.06; activeRing.scale.set(s, s, s);
    const hp = Math.round(Math.max(0, G.players[G.cur].hp)), key = G.cur + ':' + hp;
    if (key !== hpArcKey) {
      hpArcKey = key;
      hpArc.geometry.dispose();
      hpArc.geometry = new THREE.RingGeometry(CFG.R * 1.7, CFG.R * 1.92, 48, 1, Math.PI / 2, Math.max(0.02, hp / 100) * TAU);
      hpArc.material.color.setHSL((hp / 100) * 0.33, 0.85, 0.5);
    }
  }
  const p = G.players[G.cur];
  const wantHole = show && p && (G.stage === 'toss' || (G.khopRule && p.needKhop));
  holeRing.material.opacity = wantHole ? 0.45 + Math.sin(t * 6) * 0.35 : 0;
  // বিঘত measuring rings (main game) + in-range markers
  const moving = G.phase === 'rolling' || G.phase === 'resolve';
  const main = G.rings && G.stage === 'main' && !!p && !G.paused && vis[G.cur].mode === 'field' && (show || moving);
  bighotGroup.visible = main;
  const cv = vis[G.cur];
  if (main) {
    bighotGroup.position.set(cv.x, heightAt(cv.x, cv.z) + 0.03, cv.z);
    bighotGroup.rotation.y = cam.yaw + Math.PI;   // labels always read upright from the camera
    bighotMesh.material.opacity = show ? 0.8 : 0.4;
  }
  // "১/৩ · ২/৩ · ৩/৩" above the marble the current player keeps hitting
  const sk = G.streak, tg = sk.target;
  const capOn = G.stage === 'main' && sk.count > 0 && sk.shooter === G.cur && tg >= 0 && tg < G.n && vis[tg].mode === 'field' && !phys[tg].cap
    && !G.paused && G.phase !== 'menu' && G.phase !== 'over';
  capSprite.visible = capOn;
  if (capOn) {
    const tv = vis[tg], sc = clamp(camera.position.distanceTo(_v.set(tv.x, tv.y, tv.z)) * 0.07, 0.55, 2.4);
    capSprite.material.map = capTex[Math.min(HIT_CAP, sk.count) - 1];
    capSprite.position.set(tv.x, tv.y + CFG.R + 0.25 + sc * 0.3, tv.z); capSprite.scale.set(sc, sc * 0.5, 1);
  }
  for (let i = 0; i < MAXP; i++) {
    const mk = rangeMarks[i];
    let on = false;
    if (main && i < G.n && i !== G.cur && vis[i].mode === 'field' && !phys[i].cap) {
      const d = Math.hypot(vis[i].x - cv.x, vis[i].z - cv.z);
      if (d < GAP) {
        on = true;
        mk.material.color.set(d < CFG.bighot ? 0xff6a2a : 0xffd166);
        mk.material.opacity = 0.65 + Math.sin(t * 7) * 0.25;
        mk.position.set(vis[i].x, heightAt(vis[i].x, vis[i].z) + 0.02, vis[i].z);
      }
    }
    mk.visible = on;
  }
}
let last = performance.now(), lastAimSend = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (!G.paused) {
    if (G.phase === 'rolling') {
      G.acc += dt; let n = 0;
      while (G.acc >= CFG.dt && n < 12) {
        evBuf.length = 0; physStep(PH, CFG.dt, evBuf);
        for (const e of evBuf) handleEvent(e);
        G.acc -= CFG.dt; n++;
      }
      if (n >= 12) G.acc = 0;
      G.shot.t += dt;
      if (G.shot.t > 25) PH.forEach((m) => { if (!m.cap && !m.out) { m.vx = m.vz = m.vy = m.y = 0; if (Math.hypot(m.x, m.z) < CFG.holeR) m.cap = true; } });
      if (isRest(PH)) { G.shot.settle += dt; if (G.shot.settle > 0.3) onSettled(); } else G.shot.settle = 0;
    } else if (G.phase === 'aim' && drag.active) {
      updateAim();
      if (G.mode === 'online' && now - lastAimSend > 80) { lastAimSend = now; Net.send({ t: 'aim', seat: G.cur, x: drag.dir.x, z: drag.dir.z, p: drag.power, l: drag.loft ? 1 : 0 }); }
    } else if (G.phase === 'aiAim') {
      const a = G.ai; a.t += dt;
      const k = clamp((a.t - 0.5) / 0.9, 0, 1), p = a.pow * (1 - Math.pow(1 - k, 3));
      showPower(k > 0 ? p : 0, a.loft);
      if (k > 0) {
        const dir = { x: Math.sin(a.ang), z: Math.cos(a.ang) };
        updatePreview(dir, p, a.loft);
        if (G.mode === 'online' && now - lastAimSend > 100) { lastAimSend = now; Net.send({ t: 'aim', seat: G.cur, x: dir.x, z: dir.z, p, l: a.loft ? 1 : 0 }); }
      }
      if (a.t > 1.75) { const v = shotVel(Math.sin(a.ang), Math.cos(a.ang), a.pow, a.loft); fireShot(v.vx, v.vz, a.pow, v.vy); }
    }
  }
  updateMarbles(dt);
  updateCamera(dt);
  updateDecals(t);
  dust.update(dt); sparks.update(dt); shards.update(dt);
  flash.intensity *= Math.exp(-dt * 14);
  TIME.value = t; updateAmbience(dt);
  renderFrame(now);
}
function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); resizePost();
  camera.aspect = w / h; camera.fov = w < h ? 62 : 50; camera.updateProjectionMatrix();
  const sc = (h * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  dust.mat.uniforms.uScale.value = sc; sparks.mat.uniforms.uScale.value = sc;
}

export function startLoop() {
  addEventListener('resize', onResize);
  onResize();
  decorate();
  requestAnimationFrame(frame);
}
