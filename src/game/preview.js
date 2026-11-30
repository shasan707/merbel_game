// Aim preview (ground line / lofted arc).
import * as THREE from 'three';
import { CFG, STYLES } from '../core/config.js';
import { computePreview, shotVel } from '../core/physics.js';
import { heightAt } from '../render/terrain.js';
import { DOTS, dots, ghost, landMark } from '../render/decals.js';
import { G, PH } from './state.js';

/* =====================================================================
   AIM PREVIEW
   ===================================================================== */
const tmpC = new THREE.Color(), tmpM = new THREE.Matrix4();
export const GUIDE = {
  long: { len: 4.5, k: 3, contact: true },
  short: { len: 1.4, k: 0.8, contact: false },
  off: { len: 0, k: 0, contact: false },
};
export function hidePreview() { dots.count = 0; ghost.visible = false; landMark.visible = false; }
// Ground shot: dotted line along the dirt (length set by the aim guide).
// Lofted throw: only the first third of the climb is drawn, fading out in mid-air — you see the launch
// angle and direction, but the distance and landing spot are yours to judge.
const LOFT_SHOW = 0.33;
export function updatePreview(dir, power, loft) {
  G.aimVis = { dir, power, loft: !!loft };
  const gd = GUIDE[G.guide] || GUIDE.short;
  if (power < 0.02 || gd.len === 0) { hidePreview(); return; }
  const s = G.cur, v = shotVel(dir.x, dir.z, power, loft);
  const res = computePreview(PH, s, v.vx, v.vz, v.vy, loft ? 0 : gd.len + power * gd.k, !!loft);
  const pts = res.pts, contact = gd.contact && !loft ? res.contact : null;
  let n = 0;
  const count = loft ? Math.max(2, Math.ceil((pts.length / 3) * LOFT_SHOW)) : pts.length / 3;
  if (!loft) tmpC.setHSL((1 - power) * 0.33, 0.95, 0.55);
  for (let k = 0; k < count && k < pts.length / 3 && n < DOTS - 6; k++) {
    const x = pts[k * 3], yy = pts[k * 3 + 1], z = pts[k * 3 + 2], f = k / count;
    const sc = loft ? 1.1 - f * 0.8 : 1 - f * 0.55;
    if (loft) tmpC.setHSL(0.53 - power * 0.08, 0.9 - f * 0.5, 0.64 - f * 0.26);   // fades out toward the end
    const y = yy === null ? heightAt(x, z) + 0.05 : Math.max(heightAt(x, z), yy) + CFG.R;
    tmpM.makeScale(sc, sc, sc).setPosition(x, y, z);
    dots.setMatrixAt(n, tmpM); dots.setColorAt(n, tmpC); n++;
  }
  landMark.visible = false;   // no landing marker: judge it yourself
  ghost.visible = !!contact;
  if (contact) {
    ghost.position.set(contact.x, heightAt(contact.x, contact.z) + 0.03, contact.z);
    const l = Math.hypot(contact.ovx, contact.ovz);
    if (l > 0.01) {
      tmpC.set(STYLES[contact.o].ui);
      for (let k = 1; k <= 5 && n < DOTS; k++) {
        const x = contact.ox + (contact.ovx / l) * k * 0.3, z = contact.oz + (contact.ovz / l) * k * 0.3, sc = 1.1 - k * 0.12;
        tmpM.makeScale(sc, sc, sc).setPosition(x, heightAt(x, z) + 0.05, z);
        dots.setMatrixAt(n, tmpM); dots.setColorAt(n, tmpC); n++;
      }
    }
  }
  dots.count = n;
  dots.instanceMatrix.needsUpdate = true;
  if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
}
