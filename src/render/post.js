// Graphics quality and post-processing (bloom, colour grade, vignette).
// 'high' draws through an effect chain; 'low' draws straight to the screen with thinner grass and foliage.
// 'auto' starts high and drops to low by itself when the device cannot keep up.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { IS_TOUCH, camera, renderer, scene, sun } from './scene.js';

const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} };
const load = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };

const forced = new URLSearchParams(location.search).get('gfx');      // ?gfx=high|low, for testing
/** pref: what the player chose ('auto' | 'high' | 'low'); level: what is in use right now. */
export const Q = { pref: 'auto', level: 'high' };
{
  const p = forced || load('chora-gfx');
  if (p === 'high' || p === 'low') { Q.pref = p; Q.level = p; }
  else if (load('chora-gfx-auto') === 'low') Q.level = 'low';        // this device already proved too slow
}

// things that thin out on 'low': [InstancedMesh, full count]
const thinned = [];
export function registerThinning(mesh, lowFraction) { thinned.push([mesh, mesh.count, lowFraction]); applyThinning(); }
function applyThinning() { for (const [m, full, f] of thinned) m.count = Q.level === 'high' ? full : Math.round(full * f); }

const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, 1.1);                              // a little more colour
      c.rgb *= vec3(1.03, 1.0, 0.95);                                // warm afternoon light
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - 0.34 * smoothstep(0.1, 0.5, dot(d, d));         // vignette
      gl_FragColor = c;
    }`,
};

let composer = null;
function buildComposer() {
  const pr = renderer.getPixelRatio(), w = Math.round(innerWidth * pr), h = Math.round(innerHeight * pr);
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: IS_TOUCH ? 2 : 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.2, 0.55, 1.0));   // glints on glass, the sun
  composer.addPass(new ShaderPass(Grade));
  composer.addPass(new OutputPass());
}
function applyLevel() {
  const high = Q.level === 'high';
  const size = high ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (high && !composer) { try { buildComposer(); } catch (e) { console.warn('post-processing unavailable', e); Q.level = 'low'; } }
  applyThinning();
}
applyLevel();

export function setQuality(pref) {
  Q.pref = pref;
  if (pref === 'auto') { store('chora-gfx', null); store('chora-gfx-auto', null); Q.level = 'high'; slow = 0; frames = 0; }
  else { store('chora-gfx', pref); Q.level = pref; }
  applyLevel(); resizePost();
}
export function resizePost() {
  if (!composer) return;
  const pr = renderer.getPixelRatio();
  composer.setSize(Math.round(innerWidth * pr), Math.round(innerHeight * pr));
}

// auto mode: watch the real frame time for the first few seconds of high quality
let frames = 0, slow = 0, lastT = 0;
function watch(now) {
  const dt = now - lastT; lastT = now;
  if (Q.pref !== 'auto' || forced || Q.level !== 'high' || dt > 250 || document.hidden) return;   // ignore tab switches and stalls
  frames++;
  if (frames < 45) return;                 // let the first frames (shader compile, texture upload) pass
  if (dt > 40) slow++;
  if (frames === 225) {
    if (slow > 110) { Q.level = 'low'; store('chora-gfx-auto', 'low'); applyLevel(); }
    else { frames = 45; slow = 0; }
  }
}
export function renderFrame(now) {
  watch(now);
  if (Q.level === 'high' && composer) composer.render();
  else renderer.render(scene, camera);
}
