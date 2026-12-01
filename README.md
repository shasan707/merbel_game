# ছড়া মার্বেল · Chora Marble

A 3D take on the Bangladeshi village marble game, built with Three.js, custom deterministic physics and procedural audio. The code is split into ES modules under `src/` and built with [Vite](https://vite.dev). Three.js, PeerJS and the fonts are bundled locally, so the game loads nothing from a CDN.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install        # once
npm run dev        # development server with live reload, at http://localhost:5173
npm test           # automated tests for the game core
npm run build      # production build into dist/
npm run preview    # serve the production build locally
```

- `npm run dev` also prints a network address (`http://<your-PC-IP>:5173`) that phones on the same Wi-Fi can open.
- Opening `index.html` by double-click no longer works: browsers block module scripts from `file://`. Use `npm run dev`.
- On Windows, run `npm test` from PowerShell or the VS Code terminal. From Git Bash (`/e/...` paths) Vitest fails with a drive-letter mismatch.

## Deploy

Vercel builds every push: `main` goes to production, and any other branch gets its own preview URL. `vercel.json` sets the build command (`npm run build`) and output folder (`dist`). The build is a plain static site, so any static host works.

## Modes

- **🤖 Bots:** you plus 1–6 bots (Easy, Normal or Hard).
- **👥 Pass & Play:** 2–7 people sharing one device.
- **🌐 Online:** a room for 2–7 friends, joined by room code. The host can fill empty seats with bots.

All modes have room settings for **15 or 20 points to win**, the aim guide, the khop rule, marble wear and spoken rhymes.

## Play online with friends (built in)

1. Enter your name, pick **🌐 অনলাইন / Online**, choose the room size (2–7), then tap **Create room**.
2. Send your friends the 5-letter code or the share link (`…/?room=CODE`).
3. Each friend opens the link, enters a name and taps **Join**. The host sees everyone in the lobby and taps **Start**. If **Fill empty seats** is on, bots take the empty seats.

This needs no server. The browsers connect peer-to-peer over WebRTC, using [PeerJS](https://peerjs.com) only to find each other. It is a star layout: guests talk only to the host, and the host is the referee. The host:
- relays every shot (sent as `{vx, vz, vy}`, where `vy` > 0 means a lofted throw) and the live aim to everyone; every client then simulates the shot identically;
- runs the bots;
- resolves every shot (scores, durability, shatters, respawns, toss ranking, turn order) and broadcasts the settled state.

If a guest leaves mid-game, a bot takes over their seat. If the host leaves, the game ends.

Very strict networks (some office or school Wi-Fi) can block peer-to-peer. A public TURN relay is configured as a fallback. If connecting still fails, try mobile data. Keep the game tab in the foreground while playing.

## Opening toss (প্রথম দান)

Everyone starts behind the scratched throw line (দাগ) and throws once toward the khop, in seat order. Thrown marbles stay where they land and can be knocked by later throws. When everyone has thrown, each marble's distance from the khop centre is measured, and a marble in the khop counts as 0. A ranking board shows the result. The closest player plays first, and the rest follow in order of closeness. The marbles then stay where they landed for the main game.

## Marble wear, cracks and shattering

- Every marble starts at **100% durability**. Your chip in the top bar shows a health bar, and the active marble has a health ring on the ground.
- In a marble-on-marble hit, both marbles can lose durability. The **Marble wear** menu setting picks one of three models:

  | Setting | How it works | Marble breaks after |
  |---|---|---|
  | **Realistic** (default) | Glass is tough. Impacts slower than speed 3 do nothing. Harder ones chip it, in proportion to impact energy (speed² − 3²) × 0.05. A single hit can take at most 12%. Existing cracks make each new hit up to 60% worse. | ≈ 8 point-blank full-power smashes, ≈ 14 normal full-power hits, ≈ 22 firm hits |
  | **Arcade** | The original fast table: 5–15% for light hits, 15–30% for firm, 30–50% for full power | 2–3 hard hits |
  | **Off** | No wear | never |

  In every mode, the slower (struck) marble takes 15% more. Tune the realistic model with `WEAR` (`S0`, `K`, `CAP`, `CRACK_GROWTH`) in `src/core/physics.js`.
- **Below 60%** the glass shows fracture lines; **below 30%** it is badly cracked and chipped. Worn glass also gets cloudier.
- **At 0%** the marble shatters into flying glass shards, with a breaking-glass sound and a screen shake. That player loses **2 points** (never below 0) and gets a fresh 100% marble at a safe spot. If your own marble shatters, your turn ends.
- Wear applies to the main game, not the opening toss. It can be switched off in the menu.

## Difficulty

- **Aim guide:** Long / Short / Off, chosen in the menu. Short is the default and shows only the first stretch of the path.
- **Hand wobble:** your aim sways, and the sway grows with power², so long hard shots need a well-timed release.
- **No auto-aim:** each turn the camera faces near the target, but never straight down the line.
- **দেড় বিঘত (1.5 bighot) rule:** no marble may sit within 5.25 units of yours when your turn starts, so there are no free taps (details below).

## Arena, spacing and border

- **Big arena:** the playable radius is 22.1 units, 1.7× the original 13. Full power now rolls about 28 units, and the toss line (দাগ) sits 17.5 units from the khop. There are 18 brick fragments and 16 grass patches inside.
- **দেড় বিঘত (1.5 bighot) spacing:** 1 bighot is 3.5 units, so 1.5 bighot is 5.25 units. The value is `GAP` in the code.
  - At the start of every main-game turn, any marble within 1.5 bighot of the shooter is moved straight back to 1.5 bighot.
  - A marble that comes out of the khop, and a fresh marble after a shatter, are placed at least 1.5 bighot from the khop and from every other marble.
  - **বিঘত দাগ (span rings)** is a menu toggle, off by default and remembered on each device. When it's on, dashed **১ বিঘত / দেড় বিঘত** rings surround the active marble, and a marble inside them gets an orange (1 bighot) or yellow (1.5 bighot) marker. It only changes what you see, so each online player can set it differently.
- **Rough mud-and-brick border:** the edge is lumpy, not a smooth circle. Its shape is built from 78 seeded bumps, and 40 half-buried brick chunks are scattered along it. When a marble hits it:
  - the bounce is weak (restitution 0.3);
  - it keeps only 55% of its sliding speed;
  - it gets an irregular kick of up to ±20°;
  - a rough strip just inside the edge adds extra rolling resistance.

  In a test of 300 "ride the wall" shots at a marble resting on the edge, 295 hit with the old smooth wall and 3 hit with the new border. The kick is deterministic (a position hash, not `Math.random`), so online clients stay in sync.

## Village ground: dirt clods, trees and roots

- **মাটির ঢিপলা (dirt clods):** 9–12 seeded lumps of dirt. Three or four small ones guard the khop and the rest sit out in the open (11 with the current seed). The toss lane is kept clear.
  - A slow marble that rolls into one deflects off it with a dull, lumpy bounce. It keeps 25% of the speed into the clod, 82% of the sliding speed, and gets a deterministic kick of up to ±13°.
  - A fast marble rides up and **hops over**, losing about half its speed into the clod. The hop speed threshold is about 3 units/s for a 0.3-tall clod, and scales with √height.
  - A marble that lands on top of a clod just rolls off.
- **অসমান গ্রামীণ মাঠ (uneven village ground):** a big **বটগাছ (banyan)** and an **আমগাছ (mango)** stand at the edge of the ground. The boundary line bends inward around them, the way village kids scratch the line around a tree: a smooth dent 4.4 units deep for the banyan and 2.7 for the mango.
  - Their surface roots reach over the line into the field: the banyan's up to about 3.3 units in. The roots are collision capsules and behave like clods: slow marbles knock off them, fast ones hop over.
  - The banyan has hanging aerial roots (ঝুরি); the mango has green mangoes and bushes beside it; grass tufts creep over the line around both.
  - The border collision follows the dented shape exactly. `rimR(direction)` = the lumpy mud border − `treeIndent(direction)`. In tests, none of 3,000 random shots (ground and lofted) left the field, and none of 21 hard rolls into the banyan dent crossed the line.

## Lofted throw (দুই আঙুলে তুলে মারা)

- **How:** press on your marble and pull back as usual, then **put a second finger down while pulling**. The shot becomes a high-arc throw. On desktop, or with one finger, use the **⚪ গড়ানো / 🌈 তোলা** button (or `L` key) to switch the next shots to lofted, or hold `Shift` while pulling.
- **Preview:** only the first third of the flight is drawn: a blue dotted arc that fades out in mid-air while still climbing. You see the launch angle and direction, but you judge the distance and landing spot yourself. There is no landing marker, whatever the aim guide setting; the Off guide hides the arc too.
- **Flight:** launched at about 47°, at speeds from 1.6 up to 10.5 units/s. It lands 1–11 units away and comes to rest 1.3–13.8 units away, versus up to 28 for a ground roll. It clears clods, roots and marbles.
  - It lands with a soft thud and a dust puff: a small bounce (30% of the drop speed), keeping 60% of its speed, then rolls on a little.
  - The hand wobbles 25% more than for a ground shot.
- **Aerial hits:** coming down on a marble counts as a normal hit (+1), and the impact does **1.6×** wear damage (`CFG.aerialDmg`).
- Lofted throws work in the opening toss as well. Bots consider them too (15% / 25% / 30% of their candidate shots on Easy / Normal / Hard), so they will throw over a clod that blocks a roll.

## একটানা ৩ বারের বেশি হিট নয় · Max 3 hits in a row on one marble (3–7 players)

- **1v1 has no limit:** keep chain-hitting the one opponent marble for as long as you don't miss (classic 1v1 streak).
- **3–7 players:** during your streak, the game counts consecutive hits on the same opponent marble, and a **১/৩ · ২/৩ · ৩/৩** badge floats above that marble. After the 3rd straight hit, the notice *"একই গুটিতে টানা ৩ বার হিট! অন্য গুটিতে মারুন বা খোপে ফেলুন"* appears and you keep shooting. A 4th straight hit on the same marble **does not score** and ends your turn.
  - To reset the counter, hit a **different** marble (the counter starts again at 1 for that marble), or **drop into the khop**. Dropping in at 3/3 resets it and you shoot again.
- The counter resets whenever the turn passes. The host syncs it to every online client.

## Controls

| Action | Desktop | Touch |
|---|---|---|
| Aim and shoot (ground roll) | Press **on your marble** (or its ring), pull back, release | Same, one finger |
| Lofted throw | 🌈 button or `L` to toggle, or hold `Shift` while pulling | Put a **second finger** down while pulling (or tap 🌈) |
| Orbit 360° and tilt the camera | Drag anywhere else, right-drag, or `A`/`D` and `W`/`S` (arrow keys too) | Drag anywhere else |
| Zoom | Mouse wheel | Pinch with two fingers |
| Reset view (behind your marble, facing the khop) | `R` / 🎥 **ক্যামেরা ঠিক করুন** | 🎥 |
| Overview | `V` / 🗺️ | 🗺️ |
| Mute / Menu | `M` / `Esc` | 🔊 / ☰ |

The camera follows a rolling marble smoothly and zooms out on its own when the marbles in play are far apart.

The dotted line shows the first stretch of your path. If the path reaches the other marble, a ghost ring and coloured dots show where that marble will go.

## Graphics

The whole scene is generated in code: no image or model files are downloaded.

- **Ground:** a painted map of the field plus a tiling soil layer (grit, pebbles, pits) with a normal map, so it holds up close to the camera.
- **Grass:** dense 3D blades that sway, darker at the root; the patches have uneven edges.
- **Trees:** bark-textured trunks and thousands of small leaf sprays that tremble and cast dappled shade; leaves drift down from the banyan.
- **Sky:** slow drifting clouds and a hazy tree line on the horizon.
- **Effects (High only):** soft bloom on glass and the sun, a warm colour grade and a vignette.

The menu has a **গ্রাফিক্স · Graphics** setting, remembered per device:

| Setting | What it does |
|---|---|
| স্বয়ংক্রিয় · Auto (default) | Starts on High. If the device stays under about 25 frames a second for a few seconds, it switches to Low and remembers that. |
| উঁচু · High | Effects on, full grass and foliage, sharper shadows. |
| কম · Low | No effects, 40% of the grass, 60% of the leaves, smaller shadow map. |

Add `?gfx=high` or `?gfx=low` to the address to force a level for one visit (used by the tests).

## Rules as implemented

- Hit **any** other marble: **+1**, a rhyme pops up (and is spoken), and **you shoot again**. Each shot scores at most 1 point. A miss passes the turn to the next player in toss order.
- **Khop rule** (on by default, can be switched off in the menu): after reaching 5, 10 or 15 you must first drop your marble into the khop. Hits made while locked don't count. Getting it in unlocks hits, your marble pops out on the rim, and you shoot again.
- A marble knocked into the khop pops back out onto the rim.
- **দেড় বিঘত (1.5 bighot) rule:** when your turn starts, no other marble may be within 5.25 units of yours. Any that is gets moved out to 5.25 units.
- **3–7 players: max 3 hits in a row on the same marble** (see above). A 4th doesn't score and ends your turn. No limit in 1v1.
- A lofted marble that lands on another one scores like any hit, with 1.6× wear damage.
- First to **15 or 20** (room setting) wins: *বিশে বিশ – খেলা ফিনিশ!*

## How the code is organised

```
index.html            markup only (HUD, menu, overlays)
src/
  main.js             entry point: imports every module in order, then starts input, menu, online and the loop
  style.css
  core/               pure game logic: no DOM, no Three.js, runs in Node
    util.js             math helpers, seeded random, hashes
    config.js           CFG tuning constants, GAP, HIT_CAP, rhymes, marble styles
    world.js            seeded layout: border shape, trees and roots, bricks, grass, clods
    physics.js          physStep, simulateShot, computePreview, shotVel (ground and lofted), wearDamage
  render/
    scene.js            renderer, scene, camera, sky and clouds, lights
    textures.js         procedural textures: soil, bark, straw, leaves, horizon
    terrain.js          ground texture and mesh, grass, bricks, props, clods, trees, foliage
    post.js             graphics quality (auto/high/low) and the effect chain
    marbles.js          glass marbles, cat's-eye vanes, crack textures
    decals.js           rings, aim dots, hit-counter badge, span rings
    particles.js        dust, sparks, confetti, glass shards
  audio/
    sfx.js              procedural Web Audio sounds
    voice.js            spoken rhymes (Web Speech)
  game/
    state.js            shared state: G, marbles (physics and visual), camera state
    rules.js            turn flow, scoring, khop rule, 3-hit rule, wear, respawns, sync snapshots
    ai.js               bot: searches shots with the real physics engine
    preview.js          aim preview (ground line, lofted arc)
  ui/
    dom.js, hud.js, menu.js
  net/online.js       online rooms over WebRTC (PeerJS, loaded on demand)
  input.js            pointer, touch and keyboard input, camera orbit, HUD buttons
  loop.js             per-frame update and the fixed-step physics loop
  debug.js            window.__chora hook for automated browser tests
tests/core.test.js    Vitest tests for src/core
```

- **Dependency rule:** `core/` imports nothing outside `core/`. `render/`, `audio/` and `game/state.js` never import the gameplay modules (`rules`, `ai`, `preview`, `input`, `menu`, `online`, `loop`, `hud`). Keep it that way: the gameplay modules reference each other freely, which is safe only because their start-up code runs from `main.js` through explicit `init…()` / `startLoop()` calls, not at import time.
- **Shared variables:** an imported binding is read-only. A module that needs to change another module's variable calls a setter (`setPH`, `setMenuN`, `resetActiveChip`).
- **Game flow:** `newGame → startTurn → shoot → handleEvent → onSettled` in `game/rules.js`.
- **Physics** is fixed 120 Hz and deterministic: only `+ − × ÷ √`, polynomial sin/cos, and a position hash instead of randomness. Because `core/` runs in Node, a referee server can import the same files.

Tuning tips: change `decelMud`, `decelGrass` and `maxShot` in `core/config.js` to alter how far marbles roll; change `holeDepth` and `holeR` to make the khop easier or harder; change `DIFF` in `game/ai.js` to adjust bot strength.

## Tests

`npm test` runs 14 checks on the core: the seeded world layout, determinism, containment (no marble ever leaves the field), ground and lofted ranges, aerial hits, clod behaviour and the wear model.

Two of them are fingerprints: one of the world layout and one of 300 seeded shots. They fail on any change to physics or layout, including intended ones. After an intended change, review the difference in behaviour, then update them with `npx vitest run -u`.

## Alternative online back-ends

The built-in online mode is peer-to-peer (see above). The approaches below are for when you want a server that has the final say on results, for example a public game where cheating matters.

### Key idea: send the shot, not the positions

The physics is deterministic and the world is seeded, so a turn is fully described by one message: **`{ vx, vz }` (the shooter's starting velocity) plus the state before the shot**. Every client runs `physStep` locally and gets the same result. JavaScript doubles are IEEE-754, and the step only uses `+ − × ÷ Math.sqrt`, which are exact on every engine. To be safe, the active player (or the server) also sends the **settled positions** after each shot, and everyone snaps to them. That corrects any drift.

The flow for each turn:

1. Shooter releases → client sends `shot {seq, vx, vz}`.
2. Server checks it's that player's turn and that the speed is ≤ `CFG.maxShot`, then broadcasts it.
3. All clients call `shoot(vx, vz)` and animate locally, so there's no lag while rolling.
4. Server (or shooter) simulates and broadcasts `settled {seq, phys, scores, needKhop, cur}`, and clients snap to it.

### Option A: Socket.io with an authoritative Node server

```js
// server.js  —  npm i socket.io
import { Server } from 'socket.io';
import { simulateShot } from './src/core/physics.js';   // same modules as the client
import { CFG } from './src/core/config.js';
import { WORLD } from './src/core/world.js';

const io = new Server(3001, { cors: { origin: '*' } });
const rooms = new Map();   // roomId -> { players:[sid,sid], state }

io.on('connection', (sock) => {
  sock.on('join', (roomId) => {
    const r = rooms.get(roomId) ?? { players: [], state: freshState() };
    if (r.players.length >= 2) return sock.emit('full');
    r.players.push(sock.id); rooms.set(roomId, r); sock.join(roomId);
    sock.emit('joined', { seat: r.players.length - 1, state: r.state });
    if (r.players.length === 2) io.to(roomId).emit('start', r.state);
  });

  sock.on('shot', ({ roomId, vx, vz }) => {
    const r = rooms.get(roomId); if (!r) return;
    const seat = r.players.indexOf(sock.id);
    if (seat !== r.state.cur || Math.hypot(vx, vz) > CFG.maxShot + 1e-6) return;   // anti-cheat
    io.to(roomId).emit('shot', { seat, vx, vz });                     // clients animate now
    const res = simulateShot(r.state.phys, seat, vx, vz, 0, 4000);    // server decides the outcome (5th argument = vy for lofted throws)
    applyRules(r.state, seat, res);  // same scoring / khop / turn logic as game/rules.js
    io.to(roomId).emit('settled', r.state);
  });

  sock.on('disconnect', () => { /* mark seat empty, notify room, allow rejoin by token */ });
});
```

On the client, put a small adapter in front of the existing calls:

```js
// net/socket.js
const sock = io('https://your-server:3001');
export const net = {
  join: (room) => sock.emit('join', room),
  sendShot: (vx, vz) => sock.emit('shot', { roomId, vx, vz }),
  onShot: (fn) => sock.on('shot', fn),        // → shoot(vx, vz)
  onSettled: (fn) => sock.on('settled', fn),  // → copy phys/scores, startTurn()
};
```

In `pointerEnd`, call `net.sendShot()` instead of `shoot()` when online, and only allow aiming when `G.cur === mySeat`. The existing `G.mode` switch gets a third value, `'online'`.

### Option B: Firebase Realtime Database (no server to run)

```js
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, push, onChildAdded, set, onValue } from 'firebase/database';
const db = getDatabase(initializeApp(firebaseConfig));

// write a shot
push(ref(db, `rooms/${roomId}/shots`), { seat: mySeat, vx, vz, seq, at: Date.now() });
// everyone replays shots in order
onChildAdded(ref(db, `rooms/${roomId}/shots`), (s) => shoot(s.val().vx, s.val().vz));
// the shooter publishes the settled state; others snap to it
set(ref(db, `rooms/${roomId}/state`), { phys, scores, needKhop, cur, seq });
onValue(ref(db, `rooms/${roomId}/state`), (s) => applySettled(s.val()));
```

Add Security Rules so only the seat whose turn it is can push a shot, and reject `vx² + vz² > maxShot²`. Without a server, the shooter's client is the referee. That's fine for friends; use a Cloud Function (running `src/core/physics.js`) if you need cheat-proof results.

### Extras worth adding

- Room codes or invite links, a rematch button, and reconnecting with a seat token.
- Show the opponent's live aim by sending `{dir, power}` at about 10 Hz while they drag. It's purely cosmetic.
- Use a turn timer (for example 30 s) to stop players from stalling.
