// Tuning constants, rhymes and marble styles (no DOM, no Three.js).
import { hexRGB } from './util.js';

/* =====================================================================
   CONFIG & DATA
   ===================================================================== */
export const MAXP = 7;
export const CFG = {
  R: 0.28, holeR: 0.85, holeDepth: 0.45,
  arenaR: 22.1,         // 1.7 × the original 13 — nominal radius of the (irregular) mud border
  g: 9.8,
  decelMud: 2.0, decelGrass: 4.4, decelHole: 3.0, drag: 0.3,
  rest: 0.92, brickRest: 0.45, stopSpeed: 0.06,
  wallRest: 0.3,        // rough mud border: soaks up the normal bounce …
  wallScrub: 0.55,      // … keeps only this much of the sliding (tangential) speed …
  wallJitter: 0.35,     // … and kicks the rebound by up to ±0.35 rad (deterministic "random")
  rimRough: 2.6,        // extra rolling resistance in the rough strip along the border
  clodRest: 0.25, clodScrub: 0.82, rootRest: 0.4, bumpJitter: 0.22,   // dirt clods & tree roots: dull, lumpy deflection
  hopV: 3.0, hopK: 0.42, hopMax: 2.4, hopKeepN: 0.5, hopKeepT: 0.85,     // … fast marbles ride up and hop over instead
  airDrag: 0.04, landMin: 1.3, landBounce: 0.3, landKeep: 0.6, landRoll: 0.78,   // lofted marbles landing on soft dirt
  aerialDmg: 1.6,       // a marble dropped from the air onto another one does extra wear damage
  minShot: 0.8, maxShot: 17, dt: 1 / 120,
  milestones: [5, 10, 15],
  bighot: 3.5,          // 1 বিঘত (hand-span) in world units; spacing rules use দেড় (1.5) বিঘত
  swayBase: 0.015, swayPow: 0.22,   // aim wobble = base + pow × power²  (radians)
  baseZ: 17.5,          // the দাগ (throw line) for the opening toss
  handZ: 19.2,          // where waiting marbles sit, behind the line
  breakPenalty: 2,
  texSpan: 72,
};
export const GAP = CFG.bighot * 1.5;   // "দেড় বিঘত" (1.5 hand-spans): minimum spacing between marbles

export const RHYMES = [
  { bn: 'একে ইঁদুর!', en: 'Eke Indur!' }, { bn: 'দুয়ে দাঁত!', en: 'Duye Daat!' }, { bn: 'তিনে টেডি!', en: 'Tine Tedi!' },
  { bn: 'চারে চার!', en: 'Chare Char!' }, { bn: 'পাঁচে পাঁচ - খোপে যা!', en: 'Pache Pach — Khope Ja!' },
  { bn: 'ছয়ে ছয়!', en: 'Choye Choy!' }, { bn: 'সাতে সাত!', en: 'Sate Sat!' }, { bn: 'আটে আট!', en: 'Ate At!' },
  { bn: 'নয়ে নয়!', en: 'Noye Noy!' }, { bn: 'দশে দশ - খোপে বস!', en: 'Doshe Dosh — Khope Bosh!' },
  { bn: 'এগারোয় এগারো!', en: 'Egaroy Egaro!' }, { bn: 'বারোয় বারো!', en: 'Baroy Baro!' }, { bn: 'তেরোয় তেরো!', en: 'Teroy Tero!' },
  { bn: 'চৌদ্দয় চৌদ্দ!', en: 'Chouddoy Chouddo!' }, { bn: 'পনেরোয় পনেরো - খোপে ফেরো!', en: 'Poneroy Ponero — Khope Fero!' },
  { bn: 'ষোলোয় ষোলো!', en: 'Sholoy Sholo!' }, { bn: 'সতেরোয় সতেরো!', en: 'Soteroy Sotero!' }, { bn: 'আঠারোয় আঠারো!', en: 'Atharoy Atharo!' },
  { bn: 'উনিশে উনিশ!', en: 'Unishe Unish!' }, { bn: 'বিশে বিশ - খেলা ফিনিশ!', en: 'Bishe Bish — Khela Finish!' },
];

/* 7 glass styles: Green, Red, Blue, Amber, Purple, Cyan, Pink */
export const STYLES = [
  { bn: 'সবুজ', tint: 0xdffcf1, atten: 0x1fae86, vanes: [0x1460ff, 0x0fd17d], ui: '#2fd39a', c: ['#1460ff', '#0fd17d'] },
  { bn: 'লাল', tint: 0xfff1e4, atten: 0xd85a20, vanes: [0xff2222, 0xffaa00], ui: '#ff5a3c', c: ['#ff2222', '#ffaa00'] },
  { bn: 'নীল', tint: 0xe6efff, atten: 0x2f62e0, vanes: [0x1b3cff, 0xdfe8ff], ui: '#4c8dff', c: ['#1b3cff', '#cfe0ff'] },
  { bn: 'হলুদ', tint: 0xfff6dc, atten: 0xd9a21a, vanes: [0xffc400, 0xff6a00], ui: '#ffc23d', c: ['#ffc400', '#ff6a00'] },
  { bn: 'বেগুনি', tint: 0xf3e8ff, atten: 0x8a3fd6, vanes: [0x9b30ff, 0xff4fd8], ui: '#b06cff', c: ['#9b30ff', '#ff4fd8'] },
  { bn: 'আকাশি', tint: 0xe2fbff, atten: 0x1fb5c9, vanes: [0x00d5ff, 0x0058ff], ui: '#2fd6f0', c: ['#00d5ff', '#0058ff'] },
  { bn: 'গোলাপি', tint: 0xffe9f2, atten: 0xe0508a, vanes: [0xff3d8b, 0xffd1e3], ui: '#ff6fa8', c: ['#ff3d8b', '#ffc0da'] },
];
STYLES.forEach((s) => { s.spark = hexRGB(s.ui).map((v) => 0.4 + v * 0.6); });
export const ballStyle = (i) => `--c1:${STYLES[i].c[0]};--c2:${STYLES[i].c[1]};--pc:${STYLES[i].ui}`;
/* "১/৩ · ২/৩ · ৩/৩": consecutive hits on the same marble, shown above that marble */
export const HIT_CAP = 3;
export const newStreak = () => ({ shooter: -1, target: -1, count: 0 });
