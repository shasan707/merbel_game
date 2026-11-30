// Ground decals: rings, aim dots, hit-counter badge, span rings.
import * as THREE from 'three';
import { TAU, range, toBn } from '../core/util.js';
import { CFG, GAP, MAXP } from '../core/config.js';
import { scene } from './scene.js';

/* ---------- decals ---------- */
const decalMat = (c, o = 0.8) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide });
export const activeRing = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 1.35, CFG.R * 1.55, 48), decalMat(0xffffff, 0.75));
activeRing.rotation.x = -Math.PI / 2; scene.add(activeRing);
export const hpBack = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 1.7, CFG.R * 1.92, 48), decalMat(0x000000, 0.35));
hpBack.rotation.x = -Math.PI / 2; scene.add(hpBack);
export const hpArc = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 1.7, CFG.R * 1.92, 48), decalMat(0x2ecc71, 0.9));
hpArc.rotation.x = -Math.PI / 2; scene.add(hpArc);
export const holeRing = new THREE.Mesh(new THREE.RingGeometry(CFG.holeR * 1.05, CFG.holeR * 1.22, 64), decalMat(0xffd166, 0));
holeRing.rotation.x = -Math.PI / 2; holeRing.position.y = 0.06; scene.add(holeRing);
export const DOTS = 110;
export const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false }), DOTS);
dots.frustumCulled = false;
for (let i = 0; i < DOTS; i++) dots.setColorAt(i, new THREE.Color(1, 1, 1));
dots.count = 0; scene.add(dots);
export const ghost = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 0.86, CFG.R * 1.02, 40), decalMat(0xffffff, 0.85));
ghost.rotation.x = -Math.PI / 2; ghost.visible = false; scene.add(ghost);
// where a lofted throw will come down
export const landMark = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 0.85, CFG.R * 1.3, 40), decalMat(0x7fd8ff, 0.9));
landMark.rotation.x = -Math.PI / 2; landMark.visible = false; scene.add(landMark);
export const capTex = [1, 2, 3].map((k) => {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d'), col = k >= 3 ? '#ff5a3c' : k === 2 ? '#ffd166' : '#ffffff';
  g.fillStyle = 'rgba(30,16,6,0.78)'; g.beginPath(); if (g.roundRect) g.roundRect(8, 14, 240, 100, 50); else g.rect(8, 14, 240, 100); g.fill();
  g.lineWidth = 6; g.strokeStyle = col; g.stroke();
  g.font = '800 64px "Hind Siliguri", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col;
  g.fillText(`${toBn(k)}/৩`, 128, 68);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
});
export const capSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: capTex[0], depthTest: false, transparent: true }));
capSprite.renderOrder = 10; capSprite.visible = false; scene.add(capSprite);

/* ---------- বিঘত measuring rings around the active marble ---------- */
const BIGHOT_SPAN = GAP * 2 * 1.15;
const bighotCanvas = document.createElement('canvas'); bighotCanvas.width = bighotCanvas.height = 1024;
const bighotTex = new THREE.CanvasTexture(bighotCanvas); bighotTex.colorSpace = THREE.SRGBColorSpace; bighotTex.anisotropy = 4;
function drawBighot() {
  const S = 1024, g = bighotCanvas.getContext('2d'), u = S / BIGHOT_SPAN, C = S / 2;
  g.clearRect(0, 0, S, S);
  const ring = (r, col, w, dash) => { g.setLineDash(dash); g.strokeStyle = 'rgba(30,16,6,0.45)'; g.lineWidth = w + 4; g.beginPath(); g.arc(C, C, r * u, 0, TAU); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
  ring(GAP, 'rgba(255,214,102,0.9)', 5, [24, 16]);
  ring(CFG.bighot, 'rgba(255,128,64,0.95)', 6, [16, 12]);
  g.setLineDash([]);
  g.font = '700 40px "Hind Siliguri", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lab = (txt, r, col) => { const y = C - r * u - 26; g.lineWidth = 8; g.strokeStyle = 'rgba(30,16,6,0.85)'; g.strokeText(txt, C, y); g.fillStyle = col; g.fillText(txt, C, y); };
  lab('১ বিঘত', CFG.bighot, '#ffb07a'); lab('দেড় বিঘত', GAP, '#ffe08a');
  bighotTex.needsUpdate = true;
}
drawBighot();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawBighot);
export const bighotGroup = new THREE.Group();
export const bighotMesh = new THREE.Mesh(new THREE.PlaneGeometry(BIGHOT_SPAN, BIGHOT_SPAN),
  new THREE.MeshBasicMaterial({ map: bighotTex, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }));
bighotMesh.rotation.x = -Math.PI / 2; bighotGroup.add(bighotMesh); bighotGroup.visible = false; scene.add(bighotGroup);
// markers under marbles that are within 1 or 1.5 bighot of the active marble
export const rangeMarks = range(MAXP).map(() => {
  const m = new THREE.Mesh(new THREE.RingGeometry(CFG.R * 1.45, CFG.R * 1.95, 32), decalMat(0xff8040, 0.9));
  m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m;
});
