// Dust, sparks, confetti and glass shards.
import * as THREE from 'three';
import { TAU, hexRGB, range } from '../core/util.js';
import { scene } from './scene.js';
import { heightAt } from './terrain.js';

/* ---------- particles (dust, sparks, confetti) ---------- */
class Particles {
  constructor(max, additive) {
    this.max = max; this.cursor = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max); this.grow = new Float32Array(max); this.a0 = new Float32Array(max);
    this.s0 = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol);
    g.setAttribute('aAlpha', this.aAlpha); g.setAttribute('aSize', this.aSize);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 800 } }, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */`attribute vec3 aColor; attribute float aAlpha; attribute float aSize; uniform float uScale;
        varying vec3 vC; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / max(-mv.z, 0.1); vC = aColor; vA = aAlpha; }`,
      fragmentShader: /* glsl */`varying vec3 vC; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA; if(a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, alpha = 1, grav = 0, grow = 0, drag = 1) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([r, g, b], i * 3);
    this.life[i] = this.maxLife[i] = life; this.s0[i] = this.size[i] = size; this.a0[i] = alpha;
    this.grav[i] = grav; this.grow[i] = grow; this.drag[i] = drag; this.alpha[i] = 0;
    this.aCol.needsUpdate = true;
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      const l = (this.life[i] -= dt);
      if (l <= 0) { this.alpha[i] = 0; continue; }
      const k = l / this.maxLife[i], j = i * 3;
      V[j + 1] -= this.grav[i] * dt;
      const dr = Math.max(0, 1 - this.drag[i] * dt); V[j] *= dr; V[j + 1] *= dr; V[j + 2] *= dr;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      if (this.grav[i] > 0 && P[j + 1] < 0.02) { P[j + 1] = 0.02; V[j + 1] *= -0.35; V[j] *= 0.7; V[j + 2] *= 0.7; }
      this.alpha[i] = this.a0[i] * Math.min(1, (1 - k) * 8) * k;
      this.size[i] = this.s0[i] * (1 + this.grow[i] * (1 - k));
    }
    this.aPos.needsUpdate = true; this.aAlpha.needsUpdate = true; this.aSize.needsUpdate = true;
  }
}
export const dust = new Particles(900, false);
export const sparks = new Particles(500, true);
export const MUD = [0.6, 0.46, 0.32];
export function dustBurst(x, z, n, spd = 1) {
  const y = heightAt(x, z) + 0.05;
  for (let k = 0; k < n; k++) {
    const a = Math.random() * TAU, s = (0.3 + Math.random()) * spd, v = 0.85 + Math.random() * 0.3;
    dust.emit(x, y, z, Math.cos(a) * s, 0.2 + Math.random() * 0.6 * spd, Math.sin(a) * s, 0.7 + Math.random() * 0.7, 0.18 + Math.random() * 0.18,
      MUD[0] * v, MUD[1] * v, MUD[2] * v, 0.45, -0.05, 2.2, 1.8);
  }
}
export function sparkBurst(x, y, z, n, power, tint) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * TAU, e = Math.random() * 1.2, s = (1.5 + Math.random() * 3) * power, w = Math.random() < 0.5;
    sparks.emit(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 0.5, Math.sin(a) * Math.cos(e) * s,
      0.2 + Math.random() * 0.35, 0.06 + Math.random() * 0.09, w ? 1 : tint[0], w ? 0.95 : tint[1], w ? 0.8 : tint[2], 1, 7, 0, 2);
  }
}
const CONFETTI = ['#ff4d4d', '#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#ffffff', '#ff9f1c'].map(hexRGB);
export function confetti(x, z) {
  for (let k = 0; k < 90; k++) {
    const a = Math.random() * TAU, s = 1 + Math.random() * 3, c = CONFETTI[k % CONFETTI.length];
    dust.emit(x, 0.4, z, Math.cos(a) * s, 4 + Math.random() * 5, Math.sin(a) * s, 1.6 + Math.random() * 1.2, 0.1 + Math.random() * 0.09, c[0], c[1], c[2], 1, 6, 0, 0.8);
  }
}

/* ---------- 3D glass shards for the shatter explosion ---------- */
class Shards {
  constructor(max) {
    this.max = max; this.cursor = 0;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.15, roughness: 0.04, transparent: true, opacity: 0.78, envMapIntensity: 2.4 });
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.items = range(max).map(() => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), ax: new THREE.Vector3(1, 0, 0), w: 0, s: 0 }));
    this.m4 = new THREE.Matrix4(); this.dq = new THREE.Quaternion(); this.sc = new THREE.Vector3(); this.c = new THREE.Color();
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.c.set(0xffffff)); }
    scene.add(this.mesh);
  }
  burst(x, y, z, n, colors, power = 1) {
    for (let k = 0; k < n; k++) {
      const it = this.items[this.cursor]; const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * TAU, e = Math.random() * 1.3, s = (1.5 + Math.random() * 4.5) * power;
      it.p.set(x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2);
      it.v.set(Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 1.5 + Math.random() * 2.5, Math.sin(a) * Math.cos(e) * s);
      it.q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      it.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      it.w = 6 + Math.random() * 18; it.s = 0.025 + Math.random() * 0.07; it.life = 2.2 + Math.random() * 1.2;
      this.mesh.setColorAt(i, this.c.set(colors[k % colors.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const it = this.items[i];
      if (it.life <= 0) continue;
      any = true;
      it.life -= dt;
      if (it.life <= 0) { this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); continue; }
      it.v.y -= 12 * dt;
      it.p.addScaledVector(it.v, dt);
      const gy = heightAt(it.p.x, it.p.z) + it.s * 0.4;
      if (it.p.y < gy) { it.p.y = gy; it.v.y *= -0.3; it.v.x *= 0.55; it.v.z *= 0.55; it.w *= 0.6; }
      this.dq.setFromAxisAngle(it.ax, it.w * dt); it.q.premultiply(this.dq);
      const s = it.s * Math.min(1, it.life / 0.6);
      this.mesh.setMatrixAt(i, this.m4.compose(it.p, it.q, this.sc.set(s, s * 1.6, s * 0.5)));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
export const shards = new Shards(240);
