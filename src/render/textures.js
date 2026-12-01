// Procedural surface textures (soil, grain, bark, straw, leaves). Everything is generated in code:
// no image downloads, so the game stays small and works offline.
import * as THREE from 'three';
import { TAU, mulberry32 } from '../core/util.js';
import { renderer } from './scene.js';

const MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

/* ---------- tileable value noise ---------- */
function lattice(N, cx, cy, seed) {
  const rnd = mulberry32(seed), g = new Float32Array(cx * cy), out = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cy, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = (iy % cy) * cx, y1 = ((iy + 1) % cy) * cx;
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % cx, x1 = (ix + 1) % cx;
      const a = g[y0 + x0], b = g[y0 + x1], c = g[y1 + x0], d = g[y1 + x1];
      out[y * N + x] = a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
    }
  }
  return out;
}
/** Fractal noise in 0..1, tiling at N. cx/cy: lattice cells of the first octave along x and y. */
export function fbm(N, cx, cy, octaves, seed, gain = 0.5) {
  const out = new Float32Array(N * N); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const l = lattice(N, cx << o, cy << o, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += l[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Add smooth round bumps (pebbles, pits when amp < 0) to a tiling height field. */
function addBumps(h, N, count, rMin, rMax, amp, seed) {
  const rnd = mulberry32(seed);
  for (let k = 0; k < count; k++) {
    const cx = rnd() * N, cy = rnd() * N, r = rMin + rnd() * rnd() * (rMax - rMin), a = amp * (0.5 + rnd() * 0.5), sq = 0.6 + rnd() * 0.4;
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d2 = (dx * dx + (dy * dy) / (sq * sq)) / (r * r); if (d2 >= 1) continue;
      const x = ((cx + dx) | 0), y = ((cy + dy) | 0);
      h[(((y % N) + N) % N) * N + (((x % N) + N) % N)] += a * Math.sqrt(1 - d2);
    }
  }
}
function dataTex(px, N, srgb) {
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = MAX_ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function normalTex(h, N, strength) {
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = h[y * N + ((x + N - 1) % N)], r = h[y * N + ((x + 1) % N)], u = h[((y + N - 1) % N) * N + x], d = h[((y + 1) % N) * N + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1; const k = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    nx *= k; ny *= k; nz *= k;
    const i = (y * N + x) * 4;
    px[i] = (nx * 0.5 + 0.5) * 255; px[i + 1] = (ny * 0.5 + 0.5) * 255; px[i + 2] = (nz * 0.5 + 0.5) * 255; px[i + 3] = 255;
  }
  return dataTex(px, N, false);
}
function grayTex(h, N, lo, hi, srgb, contrast = 1) {
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = Math.min(1, Math.max(0, 0.5 + (h[i] - 0.5) * contrast)), c = (lo + (hi - lo) * v) * 255;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = c; px[i * 4 + 3] = 255;
  }
  return dataTex(px, N, srgb);
}

/* ---------- soil: fine grit, pebbles and small pits ---------- */
const SOIL_N = 512;
const soilH = fbm(SOIL_N, 6, 6, 6, 101, 0.56);
{
  const coarse = fbm(SOIL_N, 3, 3, 3, 151);
  for (let i = 0; i < soilH.length; i++) soilH[i] = soilH[i] * 0.75 + coarse[i] * 0.25;
  addBumps(soilH, SOIL_N, 260, 2, 9, 0.16, 5);     // pebbles and crumbs
  addBumps(soilH, SOIL_N, 160, 2, 7, -0.1, 9);     // pits and heel marks
}
/** Tiling soil normal map. */
export const soilNormal = normalTex(soilH, SOIL_N, 5.5);
/** Tiling soil brightness detail, 0.5 = neutral; multiplied over the big painted ground map. */
export const soilDetail = grayTex(soilH, SOIL_N, 0.12, 0.88, false, 2.2);
/** The same grain as a colour map for bricks, clods and mud walls (mostly light, darker in the pits). */
export const grainMap = grayTex(soilH, SOIL_N, 0.5, 1, true, 2.4);

/* ---------- bark: long vertical ridges ---------- */
const BARK_N = 256;
const barkH = fbm(BARK_N, 20, 2, 4, 211, 0.55);
{
  const knots = fbm(BARK_N, 5, 5, 3, 223);
  for (let i = 0; i < barkH.length; i++) { const r = 1 - Math.abs(barkH[i] * 2 - 1); barkH[i] = r * 0.7 + knots[i] * 0.3; }
}
export const barkNormal = normalTex(barkH, BARK_N, 7);
export const barkMap = grayTex(barkH, BARK_N, 0.38, 1, true, 1.8);
for (const t of [barkNormal, barkMap]) t.repeat.set(2, 2);

/* ---------- straw thatch ---------- */
function canvasTex(cv, repeat) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export const strawMap = (() => {
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), rnd = mulberry32(41);
  g.fillStyle = '#c7a257'; g.fillRect(0, 0, W, W);
  const cols = ['#e3c477', '#a8833c', '#d6b565', '#8f6d2e', '#f0d691', '#b8964a'];
  g.lineCap = 'round';
  for (let i = 0; i < 1700; i++) {
    const x = rnd() * W, y = rnd() * W, len = 14 + rnd() * 40, lean = (rnd() - 0.5) * 7;
    g.globalAlpha = 0.35 + rnd() * 0.5; g.strokeStyle = cols[i % cols.length]; g.lineWidth = 0.7 + rnd() * 1.3;
    for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + lean, y + oy + len); g.stroke(); }
  }
  for (let k = 0; k < 4; k++) {   // darker rows where the bundles overlap
    const y = (k + 0.5) * (W / 4);
    const gr = g.createLinearGradient(0, y - 10, 0, y + 12);
    gr.addColorStop(0, 'rgba(60,40,12,0)'); gr.addColorStop(0.5, 'rgba(60,40,12,0.45)'); gr.addColorStop(1, 'rgba(60,40,12,0)');
    g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(0, y - 10, W, 22);
  }
  return canvasTex(cv, [3, 2]);
})();

/* ---------- leaves ---------- */
function drawLeaf(g, x, y, ang, len, wid, col, rib) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wid, len * 0.75, -wid * 0.8, len, 0);
  g.bezierCurveTo(len * 0.75, wid * 0.8, len * 0.25, wid, 0, 0);
  const gr = g.createLinearGradient(0, -wid, 0, wid);
  gr.addColorStop(0, col[0]); gr.addColorStop(0.5, col[1]); gr.addColorStop(1, col[2]);
  g.fillStyle = gr; g.fill();
  g.strokeStyle = rib; g.lineWidth = 1.3; g.beginPath(); g.moveTo(2, 0); g.lineTo(len * 0.94, 0); g.stroke();
  g.lineWidth = 0.6; g.globalAlpha = 0.6;
  for (let k = 1; k <= 4; k++) { const t = (k / 5) * len; g.beginPath(); g.moveTo(t, 0); g.lineTo(t + len * 0.12, -wid * 0.55); g.moveTo(t, 0); g.lineTo(t + len * 0.12, wid * 0.55); g.stroke(); }
  g.restore();
}
/** A spray of leaves on a transparent card. kind: 'broad' (banyan and village trees) or 'long' (mango). */
function leafCard(kind, seed) {
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), rnd = mulberry32(seed), C = W / 2;
  const pals = kind === 'long'
    ? [['#2c5a1e', '#3c7426', '#254c19'], ['#35661f', '#4a842b', '#2b561b'], ['#3f7023', '#5a9432', '#32601d'], ['#6f8a2e', '#8fa83a', '#5c7426']]
    : [['#2f6420', '#42822a', '#27541b'], ['#3a7225', '#55962f', '#2f611f'], ['#447c28', '#63a436', '#366a21'], ['#5b8a2c', '#7fae3c', '#4a7424']];
  const n = kind === 'long' ? 26 : 22;
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = rnd() * 44, len = kind === 'long' ? 62 + rnd() * 26 : 46 + rnd() * 22, wid = kind === 'long' ? 9 + rnd() * 4 : 15 + rnd() * 7;
    const out = a + (rnd() - 0.5) * 1.5;
    g.globalAlpha = 1;
    drawLeaf(g, C + Math.cos(a) * d, C + Math.sin(a) * d, out, len, wid, pals[(rnd() * pals.length) | 0], 'rgba(200,225,140,0.55)');
  }
  const t = canvasTex(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
export const leafBroad = leafCard('broad', 7);
export const leafLong = leafCard('long', 13);
/** One fallen leaf, for the leaves drifting down from the banyan. */
export const leafSingle = (() => {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32;
  drawLeaf(cv.getContext('2d'), 3, 16, 0, 58, 13, ['#8a7a26', '#b39a34', '#7a6a20'], 'rgba(90,70,20,0.7)');
  const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
})();

/* ---------- the far tree line on the horizon ---------- */
export const treelineMap = (() => {
  const W = 2048, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), rnd = mulberry32(57);
  const layer = (col, base, hMin, hMax, count) => {
    g.fillStyle = col;
    for (let i = 0; i < count; i++) {
      const x = rnd() * W, r = hMin + rnd() * (hMax - hMin), palm = rnd() < 0.12;
      for (const ox of [-W, 0, W]) {
        if (palm) {
          g.fillRect(x + ox - 1.5, H - base - r * 1.5, 3, r * 1.5 + base);
          for (let k = 0; k < 7; k++) { const a = -Math.PI * (k / 6); g.beginPath(); g.ellipse(x + ox + Math.cos(a) * r * 0.45, H - base - r * 1.5 + Math.sin(a) * r * 0.25, r * 0.5, r * 0.13, a * 0.6, 0, TAU); g.fill(); }
        } else {
          for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + ox + (rnd() - 0.5) * r * 1.4, H - base - r * (0.3 + rnd() * 0.6), r * (0.45 + rnd() * 0.3), 0, TAU); g.fill(); }
        }
      }
    }
    g.fillRect(0, H - base - 2, W, base + 2);
  };
  layer('#5f7a52', 22, 22, 46, 70);
  layer('#3f5e36', 8, 20, 40, 90);
  const t = canvasTex(cv, [2, 1]); t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
})();
