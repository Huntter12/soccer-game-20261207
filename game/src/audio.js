// Synthesized sounds only (WebAudio, no audio files): kick thump, referee
// whistle, crowd cheer, rising shot whistle, through-ball blips, and the
// golden-goal fanfare. The AudioContext is created lazily on the first user
// gesture so browsers never block it.
let audioCtx = null;

export function initAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { audioCtx = null; }
}

// One oscillator note with an exponential decay envelope. `slide` bends the
// pitch across the note (a whistle rising, a kick falling).
function tone({ freq, dur, type, vol, when = 0, slide = null }) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + when;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// A burst of filtered noise (kick thump, crowd roar) that fades out.
function noise({ dur, vol, lowpass }) {
  if (!audioCtx) return;
  const len = Math.floor(audioCtx.sampleRate * dur);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = audioCtx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
}

export const sfx = {
  kick(power = 1) {
    tone({ freq: 140, dur: 0.12, type: 'sine', vol: 0.5 * power, slide: 55 });
    noise({ dur: 0.06, vol: 0.25 * power, lowpass: 900 });
  },
  pass() {
    tone({ freq: 180, dur: 0.08, type: 'sine', vol: 0.3, slide: 90 });
  },
  through() { // through-ball: two rising blips, a pass with intent
    tone({ freq: 220, dur: 0.07, type: 'sine', vol: 0.3, slide: 330 });
    tone({ freq: 330, dur: 0.07, type: 'sine', vol: 0.3, when: 0.07, slide: 440 });
  },
  powerShot(power) { // charged shot: a rising whistle that follows the power
    tone({ freq: 300 + power * 500, dur: 0.35, type: 'sawtooth', vol: 0.10, slide: 900 + power * 700 });
    noise({ dur: 0.12, vol: 0.3 * power, lowpass: 1200 });
  },
  post() { // goalpost clang: metallic ring
    tone({ freq: 1244, dur: 0.35, type: 'square', vol: 0.12 });
    tone({ freq: 1866, dur: 0.28, type: 'square', vol: 0.07, when: 0.01 });
  },
  whistle(long = false) {
    const blows = long ? [0, 0.28, 0.56] : [0];
    for (const w of blows) {
      tone({ freq: 2350, dur: 0.22, type: 'square', vol: 0.10, when: w });
      tone({ freq: 2480, dur: 0.22, type: 'square', vol: 0.06, when: w });
    }
  },
  cheer() {
    // crowd roar: filtered noise swell + a rising whistle of voices
    noise({ dur: 1.6, vol: 0.5, lowpass: 1400 });
    tone({ freq: 520, dur: 1.2, type: 'sawtooth', vol: 0.04, slide: 780 });
    tone({ freq: 660, dur: 1.2, type: 'sawtooth', vol: 0.03, when: 0.1, slide: 990 });
  },
  fanfare() { // golden goal: three rising notes over the roar
    tone({ freq: 523, dur: 0.22, type: 'triangle', vol: 0.22 });
    tone({ freq: 659, dur: 0.22, type: 'triangle', vol: 0.22, when: 0.2 });
    tone({ freq: 784, dur: 0.5, type: 'triangle', vol: 0.25, when: 0.4 });
  },
  click() {
    tone({ freq: 660, dur: 0.05, type: 'sine', vol: 0.15 });
  },
};
