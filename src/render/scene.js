// Renderer, scene, camera, sky and lights.
import * as THREE from 'three';
import { $ } from '../ui/dom.js';

/* =====================================================================
   RENDERER / SCENE
   ===================================================================== */
export const canvas = $('c');
export let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.body.insertAdjacentHTML('beforeend', '<div id="err">WebGL চালু নেই · WebGL is not available on this device/browser.</div>'); throw e; }
export const IS_TOUCH = matchMedia('(pointer:coarse)').matches;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe6cc9c, 48, 150);
export const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 700);
export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, -0.56).normalize();

/** Shared clock for wind and clouds (seconds); the frame loop advances it. */
export const TIME = { value: 0 };
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    cTop: { value: new THREE.Color(0x5d93cf) }, cMid: { value: new THREE.Color(0xbcd4df) },
    cHor: { value: new THREE.Color(0xf6d59e) }, cGround: { value: new THREE.Color(0x6a5034) }, sunDir: { value: SUN_DIR }, uTime: TIME,
  },
  vertexShader: /* glsl */`varying vec3 vDir;
    void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
  fragmentShader: /* glsl */`uniform vec3 cTop,cMid,cHor,cGround,sunDir; uniform float uTime; varying vec3 vDir;
    float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y); }
    float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s; }
    void main(){
      vec3 d = normalize(vDir); float h = d.y;
      vec3 col = mix(cHor, cMid, smoothstep(0.0, 0.18, h));
      col = mix(col, cTop, smoothstep(0.18, 0.75, h));
      col = mix(cGround, col, smoothstep(-0.12, 0.0, h));
      float s = max(dot(d, normalize(sunDir)), 0.0);
      if (h > 0.0) {   // slow drifting afternoon clouds, lit warm on the sun side
        vec2 cp = d.xz / (h + 0.14) * 1.1 + vec2(uTime * 0.004, uTime * 0.0015);
        float c = fbm(cp), cov = smoothstep(0.47, 0.74, c) * smoothstep(0.0, 0.14, h);
        float shade = smoothstep(0.4, 0.8, fbm(cp + normalize(sunDir.xz) * 0.22));
        vec3 cc = mix(vec3(1.0, 0.95, 0.86), vec3(0.74, 0.72, 0.76), shade) + vec3(1.0, 0.78, 0.5) * pow(s, 5.0) * 0.4;
        col = mix(col, cc, cov * 0.9);
      }
      col += vec3(1.0,0.82,0.55) * pow(s, 500.0) * 8.0 + vec3(1.0,0.72,0.42) * pow(s, 8.0) * 0.3;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
});
export const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat);
sky.frustumCulled = false; sky.renderOrder = -1;
scene.add(sky);
{
  const envScene = new THREE.Scene();
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat); s2.frustumCulled = false;
  envScene.add(s2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  pmrem.dispose();
}
scene.add(new THREE.HemisphereLight(0xffe6c0, 0x4a3420, 0.7));
export const sun = new THREE.DirectionalLight(0xffd6a0, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
let shadowSize = 0;
export function setShadowSize(s) { if (s === shadowSize) return; shadowSize = s; const c = sun.shadow.camera; c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.updateProjectionMatrix(); }
setShadowSize(10);
scene.add(sun, sun.target);
export const flash = new THREE.PointLight(0xfff0c8, 0, 5, 2);
scene.add(flash);
