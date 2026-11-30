// Shared game state: G, marbles (physics + visual), camera state.
import * as THREE from 'three';
import { range } from '../core/util.js';
import { CFG, MAXP } from '../core/config.js';

/* =====================================================================
   GAME STATE
   player = { name, en, kind:'human'|'ai'|'remote', me, bot, score, needKhop, lockAt, shots, hits, hp, breaks, toss, left }
   vis[i].mode: 'hand' (waiting behind the line) | 'field' | 'hidden' (shattered / unused)
   ===================================================================== */
export const G = {
  mode: 'ai', n: 2, difficulty: 'normal', khopRule: true, wear: 'real', voice: true, rings: false, guide: 'short', target: 20, botFill: true,
  phase: 'menu', stage: 'toss', paused: false, players: [], order: [], turnPos: 0, cur: 0, tossIdx: 0,
  shot: null, acc: 0, ai: null, token: 0, aimVis: null,
  loft: false,                                       // HUD toggle: গড়ানো (ground) / তোলা (lofted) throw
  streak: { shooter: -1, target: -1, count: 0 },     // consecutive hits on the same marble (max 3)
};
export const phys = range(MAXP).map(() => ({ x: 0, z: 0, vx: 0, vz: 0, vy: 0, y: 0, cap: false, out: true }));
export const vis = range(MAXP).map(() => ({ x: 0, y: 0, z: 0, anim: null, dust: 0, mode: 'hidden' }));
export let PH = phys.slice(0, 2);   // the marbles in the current game (same objects)
export let menuN = MAXP;            // how many marbles to show on the menu backdrop
// imported bindings are read-only, so other modules change these through setters
export function setPH(list) { PH = list; }
export function setMenuN(n) { menuN = n; }

export const CAM = { pitch: 0.56, dist: 7.4, pitchMin: 0.2, pitchMax: 1.42, distMin: 3.2, distMax: 26 };
export const cam = { yaw: 0, yawTarget: 0, auto: true, pitch: CAM.pitch, dist: CAM.dist, extra: 0, reset: false,
  overview: false, shake: 0, rot: 0, tilt: 0,
  focus: new THREE.Vector3(), look: new THREE.Vector3(), pos: new THREE.Vector3(0, 14, 28) };

export const handSpot = (i) => ({ x: (i - (G.n - 1) / 2) * 0.8, z: CFG.handZ });
export const inPlay = (i) => i < G.n && !phys[i].out && !phys[i].cap;
export const capOffset = (i) => ({ x: Math.cos(i * 0.9) * 0.14 * (i ? 1 : 0), z: Math.sin(i * 0.9) * 0.14 * (i ? 1 : 0) });
