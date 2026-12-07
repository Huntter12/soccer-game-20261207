// Synthesized sounds only (WebAudio, no audio files): kick thump, referee
// whistle, crowd cheer, rising shot whistle. The AudioContext is created
// lazily on the first user gesture so browsers never block it.
let ctx = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { ctx = null; }
}

function tone(freq, dur, type, vol, when = 0, slideTo = null) {
  if (!ctx) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, lowpass) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start();
}

export const sfx = {
  kick(power = 1) {
    tone(140, 0.12, 'sine', 0.5 * power, 0, 55);
    noiseBurst(0.06, 0.25 * power, 900);
  },
  pass() { tone(180, 0.08, 'sine', 0.3, 0, 90); },
  through() { // through-ball: two rising blips, a pass with intent
    tone(220, 0.07, 'sine', 0.3, 0, 330);
    tone(330, 0.07, 'sine', 0.3, 0.07, 440);
  },
  powerShot(power) { // charged shot: a rising whistle that follows the power
    tone(300 + power * 500, 0.35, 'sawtooth', 0.10, 0, 900 + power * 700);
    noiseBurst(0.12, 0.3 * power, 1200);
  },
  post() { // goalpost clang: metallic ring
    tone(1244, 0.35, 'square', 0.12);
    tone(1866, 0.28, 'square', 0.07, 0.01);
  },
  whistle(long = false) {
    const blows = long ? [0, 0.28, 0.56] : [0];
    for (const w of blows) {
      tone(2350, 0.22, 'square', 0.10, w);
      tone(2480, 0.22, 'square', 0.06, w);
    }
  },
  cheer() {
    // crowd roar: filtered noise swell + a rising whistle of voices
    noiseBurst(1.6, 0.5, 1400);
    tone(520, 1.2, 'sawtooth', 0.04, 0, 780);
    tone(660, 1.2, 'sawtooth', 0.03, 0.1, 990);
  },
  click() { tone(660, 0.05, 'sine', 0.15); },
};
