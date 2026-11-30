// Glass marble meshes and crack textures.
import * as THREE from 'three';
import { TAU, mulberry32 } from '../core/util.js';
import { CFG, STYLES } from '../core/config.js';
import { scene } from './scene.js';

/* ---------- marbles: glass with cat's-eye vanes + crack shell ---------- */
function vaneGeometry(base, twist) {
  const geo = new THREE.PlaneGeometry(1, 1, 6, 36), p = geo.attributes.position, Rin = CFG.R * 0.8;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, t = p.getY(i) * 2;
    const Y = t * Rin * 0.94, maxw = Math.sqrt(Math.max(0, Rin * Rin - Y * Y));
    const rad = u * maxw * (1 - 0.35 * Math.pow(Math.abs(t), 3)) * 0.92;
    const a = base + t * twist + u * 0.55;
    p.setXYZ(i, Math.cos(a) * rad, Y, Math.sin(a) * rad);
  }
  geo.computeVertexNormals();
  return geo;
}
const radialTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
/* procedural glass fracture textures (equirectangular, for the crack shell) */
function makeCrackTexture(level, seed) {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), rng = mulberry32(seed);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const impacts = level === 1 ? 3 : 6;
  for (let im = 0; im < impacts; im++) {
    const ix = rng() * W, iy = H * (0.28 + rng() * 0.44);
    const queue = [];
    const rays = level === 1 ? 5 + ((rng() * 3) | 0) : 7 + ((rng() * 5) | 0);
    for (let r = 0; r < rays; r++) queue.push([ix, iy, rng() * TAU, (level === 1 ? 150 : 210) * (0.5 + rng()), level === 1 ? 2.6 : 2.8, 0]);
    while (queue.length) {
      const [x0, y0, a0, len, w, depth] = queue.shift();
      let x = x0, y = y0, a = a0;
      const steps = 6 + ((rng() * 8) | 0);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < steps; k++) {
        a += (rng() - 0.5) * 0.9;
        const l = (len / steps) * (0.6 + rng() * 0.8);
        x += Math.cos(a) * l; y += Math.sin(a) * l * 0.55;
        g.lineTo(x, y);
        if (depth < 2 && rng() < 0.22) queue.push([x, y, a + (rng() - 0.5) * 1.8, len * 0.5, w * 0.65, depth + 1]);
      }
      g.shadowColor = 'rgba(190,225,255,0.95)'; g.shadowBlur = 7;
      g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = w; g.stroke();
      g.shadowBlur = 0; g.strokeStyle = 'rgba(40,40,50,0.35)'; g.lineWidth = w * 0.35; g.stroke();
    }
    if (level === 2) for (let c = 1; c <= 2; c++) {
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
      const st = rng() * TAU;
      g.beginPath(); g.ellipse(ix, iy, 22 * c + rng() * 10, (22 * c) * 0.55, 0, st, st + 1.2 + rng() * 2); g.stroke();
    }
    // chip at the impact point
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.strokeStyle = 'rgba(30,30,40,0.5)'; g.lineWidth = 1.2;
    g.beginPath();
    const pts = 6, cr = level === 1 ? 7 : 12;
    for (let k = 0; k < pts; k++) { const a = (k / pts) * TAU, rr = cr * (0.5 + rng() * 0.8); k ? g.lineTo(ix + Math.cos(a) * rr, iy + Math.sin(a) * rr * 0.6) : g.moveTo(ix + Math.cos(a) * rr, iy + Math.sin(a) * rr * 0.6); }
    g.closePath(); g.fill(); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export const CRACK_TEX = [makeCrackTexture(1, 11), makeCrackTexture(2, 23)];
function makeMarble(st, k) {
  const outer = new THREE.Group(), spin = new THREE.Group();
  outer.add(spin);
  const glass = new THREE.MeshPhysicalMaterial({
    color: st.tint, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.5, ior: 1.5,
    attenuationColor: new THREE.Color(st.atten), attenuationDistance: 0.55,
    clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1, envMapIntensity: 1.6,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(CFG.R, 48, 32), glass);
  ball.castShadow = true;
  spin.add(ball);
  for (let v = 0; v < 4; v++) {
    const c = st.vanes[v % 2];
    const vm = new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.05, emissive: c, emissiveIntensity: 0.2, side: THREE.DoubleSide });
    spin.add(new THREE.Mesh(vaneGeometry((v * TAU) / 4 + k * 0.4, 1.8 + (k % 3) * 0.25), vm));
  }
  const crack = new THREE.Mesh(new THREE.SphereGeometry(CFG.R * 1.006, 48, 32),
    new THREE.MeshBasicMaterial({ map: CRACK_TEX[0], transparent: true, depthWrite: false, opacity: 0.95 }));
  crack.rotation.set(k * 1.7, k * 2.3, k * 0.9);
  crack.visible = false;
  spin.add(crack);
  spin.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  scene.add(outer);
  const caustic = new THREE.Mesh(new THREE.PlaneGeometry(CFG.R * 2.3, CFG.R * 2.3),
    new THREE.MeshBasicMaterial({ map: radialTex, color: st.atten, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  caustic.rotation.x = -Math.PI / 2;
  scene.add(caustic);
  return { outer, spin, glass, crack, caustic };
}
export const marbleMeshes = STYLES.map(makeMarble);
