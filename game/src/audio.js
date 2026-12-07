// Synthesized sounds only (WebAudio, no audio files): kick thump, referee
// whistle, crowd cheer, rising shot whistle, through-ball blips. The
// AudioContext is created lazily on the first user gesture so browsers never
// block it.
let audioCtx = null;

export function initAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { audioCtx = null; }
}

function beep(freq, dur, type, vol, when = 0, slideTo = null) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + when;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseHit(dur, vol, lowpass) {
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
  const g = audioCtx.createGain();
  g.gain.value = vol;
  src.connect(filter).connect(g).connect(audioCtx.destination);
  src.start();
}

export const sfx = {
  kick(power = 1) {
    beep(140, 0.12, 'sine', 0.5 * power, 0, 55);
    noiseHit(0.06, 0.25 * power, 900);
  },
  pass() { beep(180, 0.08, 'sine', 0.3, 0, 90); },
  through() { // through-ball: two rising blips, a pass with intent
    beep(220, 0.07, 'sine', 0.3, 0, 330);
    beep(330, 0.07, 'sine', 0.3, 0.07, 440);
  },
  powerShot(power) { // charged shot: a rising whistle that follows the power
    beep(300 + power * 500, 0.35, 'sawtooth', 0.10, 0, 900 + power * 700);
    noiseHit(0.12, 0.3 * power, 1200);
  },
  post() { // goalpost clang: metallic ring
    beep(1244, 0.35, 'square', 0.12);
    beep(1866, 0.28, 'square', 0.07, 0.01);
  },
  whistle(long = false) {
    const blows = long ? [0, 0.28, 0.56] : [0];
    for (const w of blows) {
      beep(2350, 0.22, 'square', 0.10, w);
      beep(2480, 0.22, 'square', 0.06, w);
    }
  },
  cheer() {
    // crowd roar: filtered noise swell + a rising whistle of voices
    noiseHit(1.6, 0.5, 1400);
    beep(520, 1.2, 'sawtooth', 0.04, 0, 780);
    beep(660, 1.2, 'sawtooth', 0.03, 0.1, 990);
  },
  click() { beep(660, 0.05, 'sine', 0.15); },
};
