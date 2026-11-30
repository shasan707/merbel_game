// Debug / automated-test hook.
import { CFG, GAP } from './core/config.js';
import { TREES, WORLD, rimR } from './core/world.js';
import { shotSpeed, shotVel, simulateShot } from './core/physics.js';
import { bighotGroup, capSprite } from './render/decals.js';
import { G, PH, cam, phys, vis } from './game/state.js';
import { setWear } from './ui/hud.js';
import { fireShot, localRoster, newGame, shoot } from './game/rules.js';
import { aiPlan } from './game/ai.js';
import { setLoft, toScreen } from './input.js';
import { Net } from './net/online.js';

export function initDebug() {
  // debug / automated-test hook
  window.__chora = { G, phys, vis, CFG, cam, toScreen, rimR, GAP, bighotGroup, simulateShot, shotSpeed, shotVel, WORLD, TREES, capSprite, setLoft, shoot, fireShot, aiPlan, Net, newGame, localRoster, setWear, get PH() { return PH; } };
}
