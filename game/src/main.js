// STORMBREAK CUP — game loop and wiring: input -> world -> render -> audio.
// State machine: title -> kickoff -> play -> goal -> play ... -> fulltime.
import { CFG } from './config.js';
import { createInput, attachInput, clearPressed } from './input.js';
import { createWorld, startMatch, updateWorld, resetKickoff } from './world.js';
import { render } from './render.js';
import { ensureAudio, sfx } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shotName = params.get('shot');

const input = createInput();
attachInput(input, canvas);
const world = createWorld(seed);

// Sound hooks: watch the world's counters each frame.
let lastPostHits = 0;
let lastPhase = world.phase;
let lastScore = [0, 0];

if (shotName) {
  stageShot(world, shotName);
  // One render pass is enough for a screenshot, but keep rendering so the
  // rain/crowd animation settles before the capture.
} else {
  world.phase = 'title';
}

function frame(now) {
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || 0.016);
  frame.last = now;

  if (!world.frozen) {
    // Title-screen start.
    if (world.phase === 'title' && (input.pressed.has('enter') || input.mouse.clicked)) {
      ensureAudio();
      sfx.click();
      startMatch(world);
      sfx.whistle(false);
    }
    // Full-time restart.
    if (world.phase === 'fulltime' && (input.pressed.has('r') || input.mouse.clicked)) {
      ensureAudio();
      startMatch(world);
      sfx.whistle(false);
    }
    // Mouse click anywhere also unlocks audio on first interaction.
    if (input.mouse.clicked) ensureAudio();

    const prevScore = world.score[0] + world.score[1];
    updateWorld(world, input, dt);

    // Sound events detected from state changes.
    if (world.score[0] + world.score[1] > prevScore) { sfx.cheer(); sfx.whistle(false); }
    if (world.phase === 'fulltime' && lastPhase !== 'fulltime') sfx.whistle(true);
    if (world.phase === 'kickoff' && lastPhase === 'goal') sfx.whistle(false);
    if ((world.postHit || 0) > lastPostHits) sfx.post();
    lastPostHits = world.postHit || 0;
    lastPhase = world.phase;
    lastScore = [...world.score];
  }

  render(ctx, world, now);
  clearPressed(input);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Expose the world for headless play-testing (keyboard/mouse via CDP).
window.__game = { world, input, startMatch, resetKickoff };
