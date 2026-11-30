// Spoken rhymes (Web Speech).
import { sfx } from './sfx.js';
import { G } from '../game/state.js';

export const Voice = {
  bn: null, en: null,
  init() {
    if (!('speechSynthesis' in window)) return;
    const load = () => { const vs = speechSynthesis.getVoices(); this.bn = vs.find((v) => /^bn/i.test(v.lang)) || null; this.en = vs.find((v) => /en-IN/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null; };
    load(); speechSynthesis.onvoiceschanged = load;
  },
  say(r) {
    if (!G.voice || !('speechSynthesis' in window) || sfx.muted) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(this.bn ? r.bn : r.en.replace('—', ','));
      const v = this.bn || this.en; if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = 1.0; u.pitch = 1.35; u.volume = 1;
      speechSynthesis.speak(u);
    } catch (e) { /* optional */ }
  },
};
Voice.init();
