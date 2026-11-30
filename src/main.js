// Entry point. Modules are imported in dependency order; the ones that only declare things come first,
// then each gameplay module's start-up code runs explicitly, in a fixed order.
import '@fontsource/galada/400.css';
import '@fontsource/hind-siliguri/400.css';
import '@fontsource/hind-siliguri/600.css';
import '@fontsource/hind-siliguri/700.css';
import './style.css';

// core: pure logic, shared with tests (and a future referee server)
import './core/util.js';
import './core/config.js';
import './core/world.js';
import './core/physics.js';
// rendering and audio: build the scene as they load
import './render/scene.js';
import './render/terrain.js';
import './render/marbles.js';
import './render/decals.js';
import './render/particles.js';
import './audio/sfx.js';
import './audio/voice.js';
// gameplay
import './game/state.js';
import './ui/hud.js';
import './game/rules.js';
import './game/ai.js';
import './game/preview.js';
import { initInput } from './input.js';
import { initMenu } from './ui/menu.js';
import { initOnline } from './net/online.js';
import { startLoop } from './loop.js';
import { initDebug } from './debug.js';

initInput();
initMenu();
initOnline();
startLoop();
initDebug();
