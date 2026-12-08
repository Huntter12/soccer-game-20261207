// STORMBREAK CUP v3 — game loop and wiring: input -> world -> paint -> audio.
// State machine: title -> kickoff -> play -> (setpiece | goal | golden |
// shootout) -> fulltime. The derby adds set pieces, golden goal and the
// shootout to the loop v2 ran.
import { newInput, bindInput, clearEdges } from './input.js';
import { newWorld, beginMatch, stepWorld, setupKickoff } from './world.js';
import { startCorner, startFreeKick } from './setpieces.js';
import { paint } from './render.js';
import { initAudio, sfx } from './audio.js';
import { stageFrame } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shotName = params.get('shot');

const input = newInput();
bindInput(input, canvas);
const world = newWorld(seed);

// Sound hooks: watch the world's counters each frame and play the event
// whose counter moved. Keeps audio out of the simulation itself.
const seen = { postHits: 0, phase: world.phase, passes: 0, shots: 0, score: 0, corners: 0, freeKicks: 0, golden: false };

function watchSounds(w) {
  const total = w.score[0] + w.score[1];
  if (total > seen.score) {
    sfx.cheer();
    sfx.whistle(false);
    if (w.goldenWinner !== null) sfx.fanfare();
  }
  if (w.phase === 'fulltime' && seen.phase !== 'fulltime') sfx.whistle(true);
  if (w.phase === 'kickoff' && seen.phase === 'goal') sfx.whistle(false);
  if (w.phase === 'golden' && !seen.golden) sfx.whistle(false);
  if (w.phase === 'setpiece' && seen.phase !== 'setpiece') sfx.whistle(false);
  if ((w.postHits || 0) > seen.postHits) sfx.post();
  if (w.stats.passes > seen.passes) {
    if (w.through) sfx.through();
    else sfx.pass();
  }
  if (w.stats.shots > seen.shots) {
    sfx.powerShot(w.lastPower ?? 0.7);
    sfx.kick(w.lastPower ?? 0.7);
  }
  if (w.stats.corners > seen.corners) sfx.whistle(false);
  if (w.stats.freeKicks > seen.freeKicks) sfx.whistle(false);
  seen.postHits = w.postHits || 0;
  seen.phase = w.phase;
  seen.passes = w.stats.passes;
  seen.shots = w.stats.shots;
  seen.score = total;
  seen.corners = w.stats.corners;
  seen.freeKicks = w.stats.freeKicks;
  seen.golden = w.phase === 'golden';
}

if (shotName) {
  stageFrame(world, shotName);
  // One paint pass is enough for a screenshot, but keep painting so the
  // rain/crowd animation settles before the capture.
} else {
  world.phase = 'title';
}

function frame(now) {
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || 0.016);
  frame.last = now;

  if (!world.still) {
    // Title-screen start.
    if (world.phase === 'title' && (input.pressed.has('enter') || input.mouse.clicked)) {
      initAudio();
      sfx.click();
      beginMatch(world);
      sfx.whistle(false);
    }
    // Full-time restart.
    if (world.phase === 'fulltime' && (input.pressed.has('r') || input.mouse.clicked)) {
      initAudio();
      beginMatch(world);
      sfx.whistle(false);
    }
    // Mouse click anywhere also unlocks audio on first interaction.
    if (input.mouse.clicked) initAudio();

    stepWorld(world, input, dt);
    watchSounds(world);
  }

  paint(ctx, world, now);
  clearEdges(input);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Expose the world for headless play-testing (keyboard/mouse via CDP).
window.__game = { world, input, beginMatch, setupKickoff, stageFrame, startCorner, startFreeKick };
