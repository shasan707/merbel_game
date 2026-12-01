// Ground, grass, bricks, props, dirt clods and trees.
import * as THREE from 'three';
import { TAU, clamp, hash3, lerp, mulberry32 } from '../core/util.js';
import { CFG } from '../core/config.js';
import { RIM_MIN, TREES, WORLD, rimAt, rimBase, rimR, treeIndent } from '../core/world.js';
import { bowlY } from '../core/physics.js';
import { TIME, renderer, scene } from './scene.js';
import { barkMap, barkNormal, grainMap, leafBroad, leafLong, leafSingle, soilDetail, soilNormal, strawMap, treelineMap } from './textures.js';
import { registerThinning } from './post.js';

/* ---------- ground ---------- */
export function heightAt(x, z) {
  const d = Math.sqrt(x * x + z * z);
  if (d < CFG.holeR) return bowlY(d);
  let y = 0.045 * Math.exp(-Math.pow((d - CFG.holeR - 0.16) / 0.13, 2));
  if (d > RIM_MIN - 1.5) {
    // the berm follows the irregular border; inward lumps rise a little higher; by the trees it stays low (roots instead)
    const nx = x / d, nz = z / d, base = rimBase(nx, nz), ti = treeIndent(nx, nz), rb = base - ti, rd = d - (rb + 0.5);
    y += lerp(0.32 + Math.max(0, CFG.arenaR - base) * 0.12, 0.12, clamp(ti / 1.5, 0, 1)) * Math.exp(-rd * rd / 0.35);
    const lump = d - rb; if (lump > -0.9 && lump < 2) y += 0.05 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(z * 2.7 - x * 1.9) * (1 - Math.abs(lump - 0.5) / 1.5);
  }
  if (d > CFG.arenaR + 1.2) {
    const k = clamp((d - CFG.arenaR - 1.2) / 6, 0, 1);
    y += k * (0.35 * Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17) + 0.2 * Math.sin(x * 0.5 + z * 0.4));
  }
  return y;
}
/** Grass patches have a wavy outline (the physics still treats them as circles of radius p.r). */
const patchR = (p, i, a) => p.r * (0.95 + 0.13 * Math.sin(a * 3 + i * 1.7) + 0.08 * Math.sin(a * 5 + i * 2.9));
function makeGroundTexture() {
  const W = 2048, S = CFG.texSpan, u = W / S, C = W / 2;
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d');
  const P = (v) => (v / S + 0.5) * W;
  g.fillStyle = '#7a5636'; g.fillRect(0, 0, W, W);
  const mud = ['#5e3f25', '#8a6442', '#6f4c2e', '#9a7450', '#4f3420', '#7f5d3c', '#a07a54'];
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * W, y = Math.random() * W, r = 2 + Math.random() ** 2 * 42;
    g.globalAlpha = 0.04 + Math.random() * 0.08; g.fillStyle = mud[i % mud.length];
    g.beginPath(); g.ellipse(x, y, r, r * (0.4 + Math.random() * 0.6), Math.random() * 3, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  const og = g.createRadialGradient(C, C, (CFG.arenaR + 0.6) * u, C, C, (S / 2) * u * 0.92);
  og.addColorStop(0, 'rgba(88,92,44,0)'); og.addColorStop(0.08, 'rgba(88,96,44,0.55)'); og.addColorStop(1, 'rgba(92,98,50,1)');
  g.fillStyle = og; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 9000; i++) {
    const a = Math.random() * TAU, rr = (CFG.arenaR + 0.8 + Math.random() * 22) * u;
    const x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr;
    g.globalAlpha = 0.25 + Math.random() * 0.3;
    g.strokeStyle = ['#4f6b25', '#6d7f30', '#8b8a45', '#3f5a20'][i % 4]; g.lineWidth = 1 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y - 3 - Math.random() * 6); g.stroke();
  }
  WORLD.grass.forEach((p, pi) => {
    // soft, uneven mat of green under the blades
    for (const [k, al, col] of [[1.16, 0.22, '#5c6a2c'], [1.05, 0.38, '#566e2a'], [0.9, 0.5, '#4c6826']]) {
      g.globalAlpha = al; g.fillStyle = col; g.beginPath();
      for (let s = 0; s <= 48; s++) { const a = (s / 48) * TAU, rr = patchR(p, pi, a) * k * u; s ? g.lineTo(P(p.x) + Math.cos(a) * rr, P(p.z) + Math.sin(a) * rr) : g.moveTo(P(p.x) + Math.cos(a) * rr, P(p.z) + Math.sin(a) * rr); }
      g.closePath(); g.fill();
    }
    for (let k = 0; k < p.r * p.r * 260; k++) {
      const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * patchR(p, pi, a) * 1.08 * u;
      const x = P(p.x) + Math.cos(a) * rr, y = P(p.z) + Math.sin(a) * rr;
      g.globalAlpha = 0.5; g.strokeStyle = ['#4d7a26', '#648a30', '#3f6420', '#7a9040'][k % 4]; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 5, y - 4 - Math.random() * 5); g.stroke();
    }
  });
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * W, y = Math.random() * W, r = 0.8 + Math.random() * 2.6;
    g.globalAlpha = 0.6; g.fillStyle = ['#3e2a19', '#b39572', '#8d7458', '#d1b48c'][i % 4];
    g.beginPath(); g.ellipse(x, y, r, r * 0.7, Math.random() * 3, 0, TAU); g.fill();
    g.globalAlpha = 0.35; g.fillStyle = '#f2dfbf'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU); g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    let x = C + (Math.random() - 0.5) * 30 * u, y = C + (Math.random() - 0.5) * 30 * u, a = Math.random() * TAU;
    g.globalAlpha = 0.25 + Math.random() * 0.25; g.strokeStyle = '#3a2413'; g.lineWidth = 1 + Math.random() * 1.5;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
    g.stroke();
  }
  // the দাগ: a stick-scratched double groove + trampled soil + bare footprints behind it
  const bz = P(CFG.baseZ), bx0 = P(-9.6), bx1 = P(9.6);
  g.globalAlpha = 0.25; g.fillStyle = '#9a7450'; g.fillRect(bx0, bz - 6, bx1 - bx0, 70);
  for (const off of [-3.5, 3.5]) {
    g.globalAlpha = 0.65; g.strokeStyle = '#2e1c0e'; g.lineWidth = 3.4; g.beginPath();
    for (let k = 0; k <= 70; k++) { const x = bx0 + (bx1 - bx0) * k / 70, y = bz + off + Math.sin(k * 1.3) * 1.1 + (Math.random() - 0.5) * 1.4; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 0.4; g.strokeStyle = '#d6b48a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(bx0, bz); g.lineTo(bx1, bz); g.stroke();
  for (let k = 0; k < 14; k++) {
    const x = P((Math.random() - 0.5) * 9), y = P(CFG.baseZ + 0.8 + Math.random() * 1.8);
    g.globalAlpha = 0.18; g.fillStyle = '#3d2614'; g.beginPath(); g.ellipse(x, y, 4.5, 9, Math.random() - 0.5, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  const hg = g.createRadialGradient(C, C, 0, C, C, CFG.holeR * u * 1.3);
  hg.addColorStop(0, '#1a1009'); hg.addColorStop(0.55, '#2c1c10'); hg.addColorStop(0.8, 'rgba(70,46,26,.85)'); hg.addColorStop(1, 'rgba(70,46,26,0)');
  g.fillStyle = hg; g.beginPath(); g.arc(C, C, CFG.holeR * u * 1.3, 0, TAU); g.fill();
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * TAU, rr = (CFG.holeR + 0.05 + Math.random() * 0.6) * u;
    g.globalAlpha = 0.5; g.fillStyle = ['#a8845c', '#8a6a48', '#c09a6c'][i % 3];
    g.beginPath(); g.arc(C + Math.cos(a) * rr, C + Math.sin(a) * rr, 1 + Math.random() * 2.2, 0, TAU); g.fill();
  }
  // rough, trampled band of darker clumpy soil along the irregular border
  for (let k = 0; k < 2600; k++) {
    const a = Math.random() * TAU, nx = Math.cos(a), nz = Math.sin(a), rb = rimR(nx, nz) - Math.random() * 2.4 + 0.3;
    const x = P(nx * rb), y = P(nz * rb), r = 1.5 + Math.random() * 6;
    g.globalAlpha = 0.12 + Math.random() * 0.18; g.fillStyle = ['#4a311c', '#5e3f25', '#8d6a46', '#3b2715'][k % 4];
    g.beginPath(); g.ellipse(x, y, r, r * (0.5 + Math.random() * 0.5), Math.random() * 3, 0, TAU); g.fill();
  }
  for (let k = 0; k < 500; k++) {   // brick dust / crumbs
    const a = Math.random() * TAU, nx = Math.cos(a), nz = Math.sin(a), rb = rimR(nx, nz) - Math.random() * 1.2;
    g.globalAlpha = 0.5; g.fillStyle = ['#a8452b', '#c0653d', '#8e3a22'][k % 3];
    g.beginPath(); g.arc(P(nx * rb), P(nz * rb), 0.8 + Math.random() * 2, 0, TAU); g.fill();
  }
  // shade, fallen leaves and root-trampled soil under the trees
  for (const t of TREES) {
    const R0 = t.kind === 'banyan' ? 8 : 4.5;
    const sg = g.createRadialGradient(P(t.x), P(t.z), 0, P(t.x), P(t.z), R0 * u);
    sg.addColorStop(0, 'rgba(40,26,14,0.45)'); sg.addColorStop(0.6, 'rgba(48,32,18,0.25)'); sg.addColorStop(1, 'rgba(48,32,18,0)');
    g.globalAlpha = 1; g.fillStyle = sg; g.beginPath(); g.arc(P(t.x), P(t.z), R0 * u, 0, TAU); g.fill();
    for (let k = 0; k < (t.kind === 'banyan' ? 900 : 420); k++) {
      const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * R0 * u;
      g.globalAlpha = 0.55; g.fillStyle = ['#6b5a22', '#8a6d2a', '#4e5a1e', '#a0752e', '#5b3d1e'][k % 5];
      g.beginPath(); g.ellipse(P(t.x) + Math.cos(a) * rr, P(t.z) + Math.sin(a) * rr, 2.4 + Math.random() * 2, 1 + Math.random(), Math.random() * 3, 0, TAU); g.fill();
    }
  }
  // dirt clods: a scuffed ring of loose soil and crumbs round each one
  for (const c of WORLD.clods) {
    g.globalAlpha = 0.35; g.fillStyle = '#4a311c'; g.beginPath(); g.ellipse(P(c.x), P(c.z), c.r * u * 1.5, c.r * u * 1.3, c.rot, 0, TAU); g.fill();
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * TAU, rr = (c.r + Math.random() * 0.9) * u;
      g.globalAlpha = 0.5; g.fillStyle = ['#3e2a19', '#6b4a2e', '#8d6a46'][k % 3];
      g.beginPath(); g.arc(P(c.x) + Math.cos(a) * rr, P(c.z) + Math.sin(a) * rr, 0.8 + Math.random() * 2.2, 0, TAU); g.fill();
    }
  }
  // stick-scratched boundary line, following the lumpy border (and bending round the trees)
  g.globalAlpha = 0.55; g.strokeStyle = '#3a2413'; g.lineWidth = 3;
  g.beginPath();
  for (let k = 0; k <= 400; k++) {
    const a = (k / 400) * TAU, nx = Math.cos(a), nz = Math.sin(a), rr = (rimR(nx, nz) - 0.4) * u + (Math.random() - 0.5) * 2;
    const x = C + nx * rr, y = C + nz * rr; k ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.globalAlpha = 1;
  const rim = g.createRadialGradient(C, C, (S / 2) * u * 0.8, C, C, (S / 2) * u);
  rim.addColorStop(0, 'rgba(92,98,50,0)'); rim.addColorStop(1, 'rgba(92,98,50,1)');
  g.fillStyle = rim; g.fillRect(0, 0, W, W);
  g.fillStyle = '#5c6232';
  g.beginPath(); g.rect(0, 0, W, W); g.arc(C, C, (S / 2) * u * 0.999, 0, TAU, true); g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
function buildGround() {
  const HR = CFG.holeR, rings = [];
  for (let i = 0; i <= 12; i++) rings.push(HR * i / 12);
  let r = HR;
  while (r < 150) {
    let step = clamp(0.05 + (r - HR) * 0.03, 0.05, 5);
    if (r > RIM_MIN - 1.5 && r < CFG.arenaR + 3) step = Math.min(step, 0.16);
    r += step; rings.push(r);
  }
  const seg = 288, S = CFG.texSpan, pos = [], uv = [], idx = [];
  for (const rr of rings) for (let s = 0; s < seg; s++) {
    const a = (s / seg) * TAU, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    pos.push(x, heightAt(x, z), z); uv.push(x / S + 0.5, 0.5 - z / S);
  }
  for (let ri = 0; ri < rings.length - 1; ri++) for (let s = 0; s < seg; s++) {
    const a = ri * seg + s, b = ri * seg + (s + 1) % seg, c = (ri + 1) * seg + s, d = (ri + 1) * seg + (s + 1) % seg;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const gn = soilNormal.clone(); gn.repeat.set(30, 30); gn.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: makeGroundTexture(), normalMap: gn, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.95, metalness: 0, envMapIntensity: 0.45 });
  // close-up grit: the painted map is one big picture, so a tiling detail layer is multiplied in at two scales
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: soilDetail };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dA = texture2D(uDetail, vMapUv * 30.0).r, dB = texture2D(uDetail, vMapUv * 6.7 + 0.31).r;
        diffuseColor.rgb *= mix(1.0, dA * 2.0, 0.5) * mix(1.0, dB * 2.0, 0.2) * 1.08;`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
function buildGrass() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.5, 0.06, 0.32, 0.5, 0.06, 0, 1, 0.2], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 0, 2, 1, 1, 2, 3, 2, 4, 3]);
  const mat = new THREE.MeshLambertMaterial();
  // darker at the root, lighter at the tip, and swaying in the breeze
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = TIME;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = position.y;
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.4;
          transformed.z += (sin(uTime * 1.6 + ph) + 0.5 * sin(uTime * 3.1 + ph * 2.3)) * 0.2 * position.y * position.y;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.4, 1.2, vH);');
  };
  const blades = [];
  WORLD.grass.forEach((p, pi) => {
    const c = Math.round(p.r * p.r * 300);
    for (let k = 0; k < c; k++) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * patchR(p, pi, a); blades.push([p.x + Math.cos(a) * rr, p.z + Math.sin(a) * rr, 0.08 + Math.random() * 0.15, 0.035 + Math.random() * 0.025]); }
  });
  // tufts round the tree bases, creeping just over the boundary line
  for (const t of TREES) {
    const c = t.kind === 'banyan' ? 1500 : 800;
    for (let k = 0; k < c; k++) {
      const a = Math.random() * TAU, rr = t.trunkR + 0.2 + Math.pow(Math.random(), 0.8) * (t.kind === 'banyan' ? 5 : 3.2);
      const x = t.x + Math.cos(a) * rr, z = t.z + Math.sin(a) * rr;
      if (Math.hypot(x, z) < rimAt(x, z) - 0.7) continue;
      blades.push([x, z, 0.08 + Math.random() * 0.24, 0.035 + Math.random() * 0.03]);
    }
  }
  for (let k = 0; k < 16000; k++) { const a = Math.random() * TAU, rr = CFG.arenaR + 1.0 + Math.pow(Math.random(), 1.5) * 30; blades.push([Math.cos(a) * rr, Math.sin(a) * rr, 0.14 + Math.random() * 0.38, 0.04 + Math.random() * 0.035]); }
  for (let i = blades.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, tmp = blades[i]; blades[i] = blades[j]; blades[j] = tmp; }   // shuffled, so low quality can draw just the first part
  const mesh = new THREE.InstancedMesh(geo, mat, blades.length);
  const o = new THREE.Object3D(), col = new THREE.Color();
  const greens = [0x5f7a2a, 0x7c9634, 0x4e6e22, 0x9a9a4a, 0x6b8a2e];
  blades.forEach(([x, z, h, w], n) => {
    o.position.set(x, heightAt(x, z) - 0.01, z);
    o.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * TAU, (Math.random() - 0.5) * 0.4);
    o.scale.set(w, h, h); o.updateMatrix();
    mesh.setMatrixAt(n, o.matrix);
    col.setHex(greens[(Math.random() * greens.length) | 0]).multiplyScalar(0.8 + Math.random() * 0.35);
    mesh.setColorAt(n, col);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  registerThinning(mesh, 0.4);
}
function brickGeo(sx, sy, sz, seed) {
  const geo = new THREE.BoxGeometry(sx, sy, sz, 3, 2, 3), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // worn corners and edges, then a little unevenness
    const ext = (Math.abs(x) > sx * 0.49 ? 1 : 0) + (Math.abs(y) > sy * 0.49 ? 1 : 0) + (Math.abs(z) > sz * 0.49 ? 1 : 0), k = ext > 1 ? 1 - 0.07 * (ext - 1) : 1;
    p.setXYZ(i, x * k * (1 + (hash3(x, y, z, seed) - 0.5) * 0.24), y * k * (1 + (hash3(y, z, x, seed) - 0.5) * 0.3), z * k * (1 + (hash3(z, x, y, seed) - 0.5) * 0.24));
  }
  geo.computeVertexNormals();
  return geo;
}
const BRICK_MATS = [0xc4563a, 0xd06a44, 0xae4a2c, 0xd87a50, 0xb85c3a].map((c) => new THREE.MeshStandardMaterial({ color: c, map: grainMap, normalMap: soilNormal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.9 }));
function addBrick(x, z, sx, sy, sz, rot, seed, tilt = 0) {
  const m = new THREE.Mesh(brickGeo(sx, sy, sz, seed), BRICK_MATS[seed % BRICK_MATS.length]);
  m.position.set(x, heightAt(x, z) + sy * 0.3, z);
  m.rotation.set(tilt, rot, tilt * 0.7);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
}
function buildBricks() {
  WORLD.bricks.forEach((b, i) => addBrick(b.x, b.z, b.r * 1.9, b.h, b.r * 1.45, b.rot, i + 3, 0.08));
  // half-buried chunks in the border: bigger tilt, sunk into the berm
  WORLD.rimBricks.forEach((b, i) => {
    addBrick(b.x, b.z, b.r * 1.9, b.h, b.r * 1.5, b.rot, i + 60, 0.25 + (i % 3) * 0.12);
  });
  // mud clods on the inward lumps of the border
  const clodMat = new THREE.MeshStandardMaterial({ color: 0x7a5434, map: grainMap, normalMap: soilNormal, roughness: 1 });
  const crng = mulberry32(31);
  for (let i = 0; i < 70; i++) {
    const a = crng() * TAU, nx = Math.cos(a), nz = Math.sin(a), rb = rimR(nx, nz);
    if (rb > CFG.arenaR - 0.3 || treeIndent(nx, nz) > 0.25 || (nz * rb > CFG.baseZ - 1.5 && Math.abs(nx * rb) < 11)) continue;
    const d = rb + 0.1 + crng() * 0.5, x = nx * d, z = nz * d, s = 0.12 + crng() * 0.22;
    const c = new THREE.Mesh(crumbGeo(i), clodMat);
    c.scale.set(s * 1.3, s * 0.55, s); c.position.set(x, heightAt(x, z) + s * 0.15, z); c.rotation.y = crng() * 3;
    c.castShadow = true; c.receiveShadow = true; scene.add(c);
  }
  const rng = mulberry32(99);
  for (let i = 0; i < 40; i++) {
    const a = rng() * TAU, d = CFG.arenaR + 2.2 + rng() * 18, s = 0.25 + rng() * 0.45;
    addBrick(Math.cos(a) * d, Math.sin(a) * d, s * 1.9, 0.1 + rng() * 0.15, s * 1.2, rng() * 3, i + 20, (rng() - 0.5) * 0.4);
  }
}
/* ---------- foliage: thousands of small leaf sprays instead of solid blobs ---------- */
const barkMat = (c) => new THREE.MeshStandardMaterial({ color: c, map: barkMap, normalMap: barkNormal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.95 });
const BARK = barkMat(0x94785c);
const CORE_GEO = new THREE.SphereGeometry(1, 10, 8), CORE_MAT = new THREE.MeshLambertMaterial({ color: 0x4c7a2e, emissive: 0x16260c });
class Foliage {
  constructor(tex) { this.tex = tex; this.items = []; }
  /** Cover a blob (centre, radius, vertical squash) with n leaf cards; `crown` is the centre of the whole tree top, used for soft lighting. */
  blob(cx, cy, cz, r, ys, n, size, crown, tint) {
    const core = new THREE.Mesh(CORE_GEO, CORE_MAT);   // dark heart, so gaps between leaves read as depth
    core.position.set(cx, cy, cz); core.scale.set(r * 0.66, r * 0.66 * ys, r * 0.66); core.castShadow = true; scene.add(core);
    const o = new THREE.Object3D(), d = new THREE.Vector3(), nrm = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1, a = Math.random() * TAU, q = Math.sqrt(1 - u * u);
      d.set(q * Math.cos(a), u, q * Math.sin(a));
      if (d.y < -0.5 && Math.random() < 0.7) d.y = -d.y;                 // few leaves underneath
      const rad = r * (0.74 + Math.random() * 0.34);
      o.position.set(cx + d.x * rad, cy + d.y * rad * ys, cz + d.z * rad);
      o.lookAt(o.position.x + d.x + (Math.random() - 0.5) * 1.1, o.position.y + d.y + (Math.random() - 0.5) * 1.1, o.position.z + d.z + (Math.random() - 0.5) * 1.1);
      o.rotateZ(Math.random() * TAU);
      o.scale.setScalar(size * (0.75 + Math.random() * 0.6)); o.updateMatrix();
      nrm.set(o.position.x - crown.x, o.position.y - crown.y + r * 0.5, o.position.z - crown.z).normalize();
      const b = tint * (1.25 + 0.3 * Math.max(d.y, 0) + Math.random() * 0.2);
      this.items.push({ m: o.matrix.clone(), n: nrm.clone(), c: [b * (0.9 + Math.random() * 0.2), b, b * (0.8 + Math.random() * 0.25)] });
    }
  }
  build() {
    const it = this.items, N = it.length;
    for (let i = N - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, tmp = it[i]; it[i] = it[j]; it[j] = tmp; }
    const geo = new THREE.PlaneGeometry(1, 1), aN = new Float32Array(N * 3);
    const mat = new THREE.MeshLambertMaterial({ map: this.tex, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, emissive: 0x2e4614, emissiveMap: this.tex });   // the emissive part stands in for light shining through the leaves
    // light every card as if it sat on one big rounded crown, and let the leaves tremble
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = TIME;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aN; uniform float uTime;')
        .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n transformedNormal = normalize(mat3(viewMatrix) * aN);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.5 + instanceMatrix[3].y;
            transformed.xy += vec2(sin(uTime * 1.3 + ph), cos(uTime * 1.1 + ph * 1.3)) * 0.03;
          #endif`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const mesh = new THREE.InstancedMesh(geo, mat, N), col = new THREE.Color();
    it.forEach((e, i) => { mesh.setMatrixAt(i, e.m); mesh.setColorAt(i, col.setRGB(e.c[0], e.c[1], e.c[2])); aN[i * 3] = e.n.x; aN[i * 3 + 1] = e.n.y; aN[i * 3 + 2] = e.n.z; });
    geo.setAttribute('aN', new THREE.InstancedBufferAttribute(aN, 3));
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    registerThinning(mesh, 0.6);
    this.items = [];
  }
}
const FOL_BROAD = new Foliage(leafBroad), FOL_LONG = new Foliage(leafLong);

/* ---------- far tree line, hazy on the horizon ---------- */
function buildHorizon() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(112, 112, 13, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: treelineMap, alphaTest: 0.5, side: THREE.BackSide }));
  m.position.y = 5.2;
  scene.add(m);
}
/* ---------- leaves drifting down from the banyan ---------- */
const falling = [];
function buildFallingLeaves() {
  const t = TREES.find((q) => q.kind === 'banyan'); if (!t) return;
  const geo = new THREE.PlaneGeometry(0.24, 0.12), mat = new THREE.MeshLambertMaterial({ map: leafSingle, alphaTest: 0.5, side: THREE.DoubleSide });
  for (let k = 0; k < 12; k++) {
    const m = new THREE.Mesh(geo, mat); scene.add(m);
    falling.push({ m, t, wait: k * 1.3, ph: Math.random() * TAU, gy: 0, rest: 0 });
  }
}
export function updateAmbience(dt) {
  for (const f of falling) {
    if (f.wait > 0) {
      f.wait -= dt; if (f.wait > 0) continue;
      const a = Math.random() * TAU, rr = 1.5 + Math.sqrt(Math.random()) * 6;
      f.m.position.set(f.t.x + Math.cos(a) * rr, heightAt(f.t.x, f.t.z) + 5.5 + Math.random() * 1.5, f.t.z + Math.sin(a) * rr);
      f.gy = heightAt(f.m.position.x, f.m.position.z) + 0.02; f.rest = 0; f.m.visible = true;
    }
    const p = f.m.position;
    if (p.y > f.gy) {
      f.ph += dt * 2.2;
      p.y = Math.max(f.gy, p.y - dt * (0.55 + 0.25 * Math.sin(f.ph * 2)));
      p.x += Math.sin(f.ph) * dt * 0.5 + dt * 0.12; p.z += Math.cos(f.ph * 0.8) * dt * 0.4;
      f.m.rotation.set(Math.sin(f.ph) * 0.9, f.ph * 0.6, Math.cos(f.ph * 1.3) * 0.7);
      if (p.y <= f.gy) { f.gy = heightAt(p.x, p.z) + 0.02; p.y = f.gy; f.m.rotation.set(-Math.PI / 2, 0, f.ph); }
    } else { f.rest += dt; if (f.rest > 9) { f.m.visible = false; f.wait = 0.5 + Math.random() * 5; } }
  }
}
function buildProps() {
  const rng = mulberry32(777);
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true, ...o });
  const shadow = (o) => o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  const hut = (x, z, rot, s) => {
    const g = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.4, 4.8), mat(0xa8805a, { map: grainMap })); plinth.position.y = 0.2;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 4.2), mat(0xcfa070, { map: grainMap, normalMap: soilNormal })); wall.position.y = 1.6;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.6, 4), mat(0xffffff, { map: strawMap })); roof.position.y = 4.1; roof.rotation.y = Math.PI / 4; roof.scale.set(1.45, 1, 1.05);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.8), mat(0x3a2414)); door.position.set(0.8, 1.3, 2.11);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), mat(0x2a1a0e)); win.position.set(-1.6, 1.8, 2.11);
    g.add(plinth, wall, roof, door, win);
    for (let k = 0; k < 3; k++) {
      const pot = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mat(0xb5562c, { roughness: 0.7 })); body.position.y = 0.36;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10), mat(0xa64c25)); neck.position.y = 0.78;
      pot.add(body, neck); pot.position.set(2.4 + k * 0.8, 0, 2.9); g.add(pot);
    }
    g.position.set(x, 0, z); g.rotation.y = rot; g.scale.setScalar(s);
    shadow(g); scene.add(g);
  };
  hut(-34, -30, 0.75, 1.1); hut(39, -17, -1.0, 0.95);
  const tree = (x, z, s) => {
    const g = new THREE.Group(), y0 = heightAt(x, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.34 * s, 3.4 * s, 9), BARK); trunk.position.y = 1.7 * s;
    g.add(trunk);
    const crown = new THREE.Vector3(x, y0 + 4.2 * s, z);
    for (let k = 0; k < 6; k++) {
      const r = (1.1 + rng() * 0.6) * s, cx = x + (rng() - 0.5) * 2.2 * s, cy = y0 + (3.4 + rng() * 1.6) * s, cz = z + (rng() - 0.5) * 2.2 * s;
      FOL_BROAD.blob(cx, cy, cz, r, 1, 30, 1.25 * s, crown, 0.92 + rng() * 0.16);
    }
    g.position.set(x, y0, z); shadow(g); scene.add(g);
  };
  const palm = (x, z, s) => {
    const g = new THREE.Group(), lean = rng() * TAU, lx = Math.cos(lean), lz = Math.sin(lean);
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < 9; k++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.2 * s, 0.85 * s, 6), mat(k % 2 ? 0x7a5a3a : 0x6b4c30));
      const bend = (k / 9) ** 2 * 0.9;
      px += lx * bend * 0.35 * s; pz += lz * bend * 0.35 * s; py += 0.82 * s;
      seg.position.set(px, py, pz); seg.rotation.set(lz * bend * 0.4, 0, -lx * bend * 0.4); g.add(seg);
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + rng() * 0.3;
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.5 * s, 3.2 * s, 3), mat(k % 2 ? 0x4f7f2a : 0x5f9132));
      fr.scale.set(1, 1, 0.15);
      fr.position.set(px + Math.cos(a) * 1.3 * s, py + 0.2 * s, pz + Math.sin(a) * 1.3 * s);
      fr.rotation.set(0, -a, Math.PI / 2 + 0.45); fr.rotateY(Math.PI / 2);
      g.add(fr);
    }
    g.position.set(x, heightAt(x, z), z); shadow(g); scene.add(g);
  };
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU, d = 32 + rng() * 32, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (TREES.some((t) => Math.hypot(x - t.x, z - t.z) < (t.kind === 'banyan' ? 13 : 8))) continue;
    if (Math.hypot(x + 34, z + 30) < 9 || Math.hypot(x - 39, z + 17) < 9 || Math.hypot(x - 28, z + 35) < 6) continue;
    (i % 3 === 0 ? palm : tree)(x, z, 1.0 + rng() * 0.7);
  }
  const hay = new THREE.Group();
  const hayM = new THREE.MeshStandardMaterial({ color: 0xfff0c0, map: strawMap, roughness: 0.95 });
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 1.8, 16), hayM); hb.position.y = 0.9;
  const ht = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 16), hayM); ht.position.y = 3.1;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), mat(0x5b3b22)); pole.position.y = 4.8;
  hay.add(hb, ht, pole); hay.position.set(28, heightAt(28, -35), -35); shadow(hay); scene.add(hay);
  const fence = new THREE.Group(), bam = mat(0xbfa56c);
  const a0 = 2.2, a1 = 3.0, fr = 29;
  for (let a = a0; a <= a1; a += 0.04) { const fx = Math.cos(a) * fr, fz = Math.sin(a) * fr, p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.3, 6), bam); p.position.set(fx, heightAt(fx, fz) + 0.65, fz); fence.add(p); }
  for (const h of [0.45, 1.0]) for (let a = a0; a < a1; a += 0.08) {
    const r1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, fr * 0.082, 5), bam);
    const am = a + 0.04, fx = Math.cos(am) * fr, fz = Math.sin(am) * fr, hy = heightAt(fx, fz) + h;
    r1.position.set(fx, hy, fz);
    r1.lookAt(Math.cos(a + 0.08) * fr, hy, Math.sin(a + 0.08) * fr); r1.rotateX(Math.PI / 2);
    fence.add(r1);
  }
  shadow(fence); scene.add(fence);
  // twigs marking both ends of the throw line
  for (const sx of [-9.8, 9.8]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 6), mat(0x6b4a2a));
    st.position.set(sx, heightAt(sx, CFG.baseZ) + 0.38, CFG.baseZ); st.rotation.z = sx > 0 ? -0.25 : 0.25;
    const lay = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5), mat(0x7a5634));
    lay.position.set(sx * 0.93, heightAt(sx * 0.93, CFG.baseZ) + 0.04, CFG.baseZ + 0.15); lay.rotation.set(Math.PI / 2, 0, 0.6);
    st.castShadow = lay.castShadow = true; scene.add(st, lay);
  }
}
/* ---------- মাটির ঢিপলা (dirt clods) & the village trees ---------- */
function lumpGeo(seed, wSeg = 20, hSeg = 14) {
  const geo = new THREE.SphereGeometry(1, wSeg, hSeg), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.17 * Math.sin(x * 2.9 + seed) * Math.cos(z * 3.3 + seed * 1.3) + 0.11 * Math.sin(y * 5.1 + x * 3.7 + seed * 2.1) + 0.06 * Math.sin(z * 8 + y * 6 + seed * 0.7);
    p.setXYZ(i, x * k, Math.max(y, -0.2) * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}
const CRUMBS = [0, 1, 2, 3].map((k) => lumpGeo(k * 3.3 + 1, 8, 6));
const crumbGeo = (i) => CRUMBS[i % CRUMBS.length];
function buildClods() {
  const mats = [0x8c6240, 0x7c5636, 0x966a42].map((c) => new THREE.MeshStandardMaterial({ color: c, map: grainMap, normalMap: soilNormal, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1 }));
  const crumb = new THREE.MeshStandardMaterial({ color: 0x7a5434, map: grainMap, roughness: 1 });
  WORLD.clods.forEach((c, i) => {
    const m = new THREE.Mesh(lumpGeo(i + 7), mats[i % 3]);
    m.scale.set(c.r * 1.08, c.h, c.r * 0.95); m.rotation.y = c.rot;
    m.position.set(c.x, heightAt(c.x, c.z) - c.h * 0.05, c.z);
    m.castShadow = m.receiveShadow = true; scene.add(m);
    for (let k = 0; k < 4; k++) {   // a few loose crumbs
      const a = c.rot + k * 1.7, rr = c.r + 0.12 + (k % 2) * 0.25, s = 0.05 + (k % 3) * 0.03;
      const b = new THREE.Mesh(crumbGeo(i + k), crumb), x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      b.scale.setScalar(s); b.position.set(x, heightAt(x, z) + s * 0.3, z); b.rotation.set(a, a * 2, 0); b.castShadow = true; scene.add(b);
    }
  });
}
function buildTrees() {
  const bark = BARK, barkD = barkMat(0x7a6048), rootM = barkMat(0x8a6c4e);
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), crown = new THREE.Vector3();
  const limb = (g, ax, ay, az, bx, by, bz, r0, r1, mat) => {   // a tapered cylinder from A to B (world coordinates)
    dir.set(bx - ax, by - ay, bz - az); const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 10), mat);
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    g.add(m);
  };
  for (const t of TREES) {
    const g = new THREE.Group(), rng = mulberry32(t.seed), y0 = heightAt(t.x, t.z);
    // surface roots: half-buried, knuckled, reaching over the line into the field
    for (const s of t.rootVis) {
      const ya = heightAt(s.ax, s.az) + s.r0 * 0.25, yb = heightAt(s.bx, s.bz) + s.r1 * 0.2;
      limb(g, s.ax, ya, s.az, s.bx, yb, s.bz, s.r0, s.r1, rootM);
      const k = new THREE.Mesh(new THREE.SphereGeometry(s.r1 * 1.05, 10, 7), rootM); k.position.set(s.bx, yb, s.bz); g.add(k);
    }
    if (t.kind === 'banyan') {
      // বটগাছ: a fused trunk of several stems, a broad crown and hanging aerial roots (ঝুরি)
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + rng(), o = t.trunkR * 0.45, x = t.x + Math.cos(a) * o, z = t.z + Math.sin(a) * o;
        limb(g, x, y0 - 0.2, z, x + Math.cos(a) * 0.9, y0 + 5.8 + rng(), z + Math.sin(a) * 0.9, 0.75, 0.42, k % 2 ? bark : barkD);
      }
      const flare = new THREE.Mesh(new THREE.ConeGeometry(t.trunkR * 1.3, 1.3, 14), barkD); flare.position.set(t.x, y0 + 0.5, t.z); g.add(flare);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + rng() * 0.4, L = 4 + rng() * 2.5;
        limb(g, t.x, y0 + 5, t.z, t.x + Math.cos(a) * L, y0 + 6.5 + rng() * 1.5, t.z + Math.sin(a) * L, 0.4, 0.18, bark);
      }
      for (let k = 0; k < 26; k++) {
        const a = rng() * TAU, rr = Math.sqrt(rng()) * 7.2, s = 1.6 + rng() * 1.3;
        FOL_BROAD.blob(t.x + Math.cos(a) * rr, y0 + 6.8 + rng() * 2.4 - rr * 0.12, t.z + Math.sin(a) * rr, s, 0.72, 64, 1.5, crown.set(t.x, y0 + 6.2, t.z), 0.9 + (k % 5) * 0.045);
      }
      for (let k = 0; k < 18; k++) {   // ঝুরি — only the ones outside the boundary reach the ground
        const a = rng() * TAU, rr = 1.8 + rng() * 5, x = t.x + Math.cos(a) * rr, z = t.z + Math.sin(a) * rr;
        const outside = Math.hypot(x, z) > rimAt(x, z) + 0.6, top = y0 + 6.2, bot = outside ? heightAt(x, z) - 0.1 : top - 1.5 - rng() * 2.2;
        limb(g, x, top, z, x + (rng() - 0.5) * 0.3, bot, z + (rng() - 0.5) * 0.3, 0.07, outside ? 0.11 : 0.03, barkD);
      }
    } else {
      // আমগাছ: one sturdy trunk, a dense dark crown with a few green mangoes, bushes beside it
      limb(g, t.x, y0 - 0.2, t.z, t.x + 0.2, y0 + 3.2, t.z - 0.1, t.trunkR, t.trunkR * 0.62, bark);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.6 + rng(), L = 1.6 + rng();
        limb(g, t.x + 0.2, y0 + 3, t.z - 0.1, t.x + Math.cos(a) * L, y0 + 4.4 + rng(), t.z + Math.sin(a) * L, 0.26, 0.12, bark);
      }
      for (let k = 0; k < 16; k++) {
        const a = rng() * TAU, rr = Math.sqrt(rng()) * 3, s = 1.3 + rng() * 0.8;
        FOL_LONG.blob(t.x + Math.cos(a) * rr, y0 + 4.6 + rng() * 1.8 - rr * 0.25, t.z + Math.sin(a) * rr, s, 1, 56, 1.2, crown.set(t.x, y0 + 4.4, t.z), 0.78 + (k % 4) * 0.05);
      }
      const mango = new THREE.MeshStandardMaterial({ color: 0x9cbf3a, roughness: 0.6 });
      for (let k = 0; k < 9; k++) {
        const a = rng() * TAU, rr = 2.2 + rng() * 1.2, m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mango);
        m.scale.set(0.8, 1.15, 0.8); m.position.set(t.x + Math.cos(a) * rr, y0 + 3.4 + rng() * 1.2, t.z + Math.sin(a) * rr); g.add(m);
      }
      for (let k = 0; k < 7; k++) {
        const a = t.a + (rng() - 0.5) * 0.5, rr = rimBase(t.ux, t.uz) - 1.5 + rng() * 4, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (Math.hypot(x, z) < rimAt(x, z) + 0.8 || Math.hypot(x - t.x, z - t.z) < t.trunkR + 0.6) continue;
        const br = 0.6 + rng() * 0.5, by = heightAt(x, z) + 0.3;
        FOL_BROAD.blob(x, by, z, br, 0.7, 26, 0.75, crown.set(x, by - 0.3, z), 0.85 + rng() * 0.2);
      }
    }
    g.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    scene.add(g);
  }
}
buildGround(); buildGrass(); buildBricks(); buildProps(); buildClods(); buildTrees();
FOL_BROAD.build(); FOL_LONG.build(); buildHorizon(); buildFallingLeaves();
