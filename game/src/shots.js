// Staged screenshot states for STORMBREAK CUP v4, reached through the
// game's own state (the same step/paint path a player sees — never
// composited, never edited). H-v4: "every frame is a goal-moment".
//   ?shot=golden  — cover: GOLDEN GOAL winner, ball buried in the net with
//                   the burst star, No. 9 STORM GALE celebrating arms-up,
//                   teammates piling in, keeper beaten, crowd wave rolling,
//                   scoreboard 2-1 WITH scorer names
//   ?shot=volley  — power volley in flight: long ball trail, keeper diving
//                   the wrong way, 1-1 at 88:00, LAST ATTACK strip lit
//   ?shot=corner  — corner-kick setup: ball on the arc, ONE clean aim arrow
//                   into a crowded box, 1-1 at 89:00 (v4 declutter)
//   ?shot=shootout — penalty shootout decider STRUCK: ball in the top
//                   corner, keeper dived the other way, SCORED! flash,
//                   tally 3-2 GALE
import { MATCH } from './config.js';
import { FIELD, setupKickoff, pickReceiver } from './world.js';
import { startCorner, startFreeKick } from './setpieces.js';
import { beginShootout } from './drama.js';

// Put a player at a pitch fraction, facing a direction.
function place(w, idx, fx, fy, faceX = 1, faceY = 0) {
  const p = w.players[idx];
  p.x = FIELD.x + fx * FIELD.w;
  p.y = FIELD.y + fy * FIELD.h;
  p.faceX = faceX;
  p.faceY = faceY;
  return p;
}

// Put the free ball at a pitch fraction with a velocity and a trail behind it.
function placeBall(w, fx, fy, vx, vy, lift = 0, trailSteps = 0) {
  const b = w.ball;
  b.carrier = null;
  b.x = FIELD.x + fx * FIELD.w;
  b.y = FIELD.y + fy * FIELD.h;
  b.vx = vx; b.vy = vy;
  b.lift = lift; b.liftV = 0;
  b.trail = [];
  for (let i = 0; i < trailSteps; i++) {
    b.trail.push({ x: b.x - i * 15, y: b.y + i * 4.2 });
  }
  return b;
}

export function stageFrame(w, name) {
  w.still = true; // paint-only: the staged state holds still for the camera
  w.phaseClock = 0;
  if (name === 'golden') {
    // The derby winner: golden goal in overtime, 2-1, No. 9 wheeling away
    // arms-up, ball buried in the net with the burst star, keeper beaten,
    // crowd wave rolling under the LAST ATTACK strip, scorer names on the
    // board: 87' THUN No. 11, 88' + GG STORM GALE.
    setupKickoff(w, 0);
    w.phase = 'goal';
    w.phaseClock = 0.6;
    w.overtime = true;
    w.goldenGoal = true;
    w.goldenWinner = 0;
    w.clock = 23; // 23 seconds of golden goal left when it went in
    w.score = [2, 1];
    w.scorers = [
      { team: 1, name: 'THUN No. 11', at: "87'" },
      { team: 0, name: 'No. 9 "STORM GALE"', at: "88'" },
      { team: 0, name: 'No. 9 "STORM GALE"', at: "GG" },
    ];
    w.scorer = 0;
    w.scorerPlayer = w.players[4]; // No. 9 STORM GALE
    w.announce = { text: 'GOLDEN GOAL!', sub: 'GALE RUNNERS win the derby — 2 : 1', t: 0.6 };
    w.crowdRush = 1;
    const b = w.ball;
    b.carrier = null;
    b.x = FIELD.x + FIELD.w + 12;
    b.y = FIELD.cy - 18;
    b.vx = 0; b.vy = 0;
    b.lift = 0; b.liftV = 0;
    b.trail = [];
    for (let i = 0; i < 12; i++) {
      b.trail.push({ x: b.x - i * 22, y: b.y + i * 1.4 });
    }
    // Scorer wheeling away arms-up, two teammates piling in to celebrate.
    const striker = place(w, 4, 0.78, 0.39, 1, -0.3);
    place(w, 3, 0.66, 0.64);
    place(w, 2, 0.70, 0.30);
    const gk = place(w, 5, 0.975, 0.60);
    gk.diveClock = 0.3;
    place(w, 7, 0.84, 0.69);
    place(w, 8, 0.72, 0.25);
    place(w, 6, 0.58, 0.81);
    place(w, 1, 0.55, 0.22);
    w.controlled = striker;
    w.tactics = 'ATTACK';
  } else if (name === 'volley') {
    // A power volley in flight at 88:00, 1-1: the ball screaming toward the
    // top corner on a long trail, the keeper diving the wrong way, the
    // striker watching it in, LAST ATTACK strip lit, crowd on its feet.
    setupKickoff(w, 0);
    w.phase = 'play';
    w.clock = 45; // 89:15 on the story clock, 1-1, LAST ATTACK strip lit
    w.score = [1, 1];
    w.scorers = [
      { team: 0, name: 'No. 9 "STORM GALE"', at: "87'" },
      { team: 1, name: 'THUN No. 11', at: "88'" },
    ];
    w.tactics = 'ATTACK';
    w.crowdRush = 0.85;
    // Ball mid-flight, 25 yards out, arrowing at the top corner.
    placeBall(w, 0.86, 0.40, 950, -120, 40, 14);
    // The striker who hit it, watching it in; keeper diving the wrong way,
    // stretched out toward the ball's line so the dive reads at a glance.
    const striker = place(w, 4, 0.70, 0.48, 1, -0.2);
    const gk = place(w, 5, 0.93, 0.48);
    gk.diveClock = 0.5;
    gk.faceX = -1;
    place(w, 3, 0.62, 0.66);
    place(w, 8, 0.76, 0.28);
    place(w, 7, 0.86, 0.72);
    place(w, 6, 0.55, 0.78);
    place(w, 2, 0.60, 0.24);
    place(w, 1, 0.48, 0.30);
    place(w, 9, 0.82, 0.60);
    w.controlled = striker;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'corner') {
    // Corner at 89:00, 1-1: the ball on the arc, ONE clean aim arrow into
    // a box crowded with attackers and markers, keeper on his line.
    setupKickoff(w, 0);
    w.ball.y = FIELD.cy - 200; // the ball went out low, near corner
    startCorner(w, 0, FIELD);
    w.phase = 'setpiece';
    w.clock = 60; // 89:00 on the story clock, 1-1, last attack
    w.score = [1, 1];
    w.scorers = [
      { team: 0, name: 'No. 9 "STORM GALE"', at: "87'" },
      { team: 1, name: 'THUN No. 11', at: "88'" },
    ];
    w.tactics = 'ATTACK';
    w.crowdRush = 0.55;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'shootout') {
    // Penalties, decider struck: GALE's third kick, top corner, keeper
    // dived the other way — SCORED! flash, tally 3-2, ball in the net.
    setupKickoff(w, 0);
    w.score = [1, 1];
    beginShootout(w, FIELD);
    const s = w.shoot;
    s.round = 2;
    s.tally = [3, 2];
    s.taken = [3, 2];
    s.kicker = 0;
    s.aimZone = 0; // top corner
    s.keeperZone = 2; // keeper dived low the other way
    s.stage = 'struck';
    s.result = 'GOAL';
    s.timer = 0.4;
    place(w, 0, 0.015, 0.45); // home keeper watches from the line
    // The taker, mid-celebration turn; the beaten keeper stretched out low.
    const taker = w.players[4];
    taker.x = FIELD.x + FIELD.w - 168;
    taker.y = FIELD.cy + 4;
    taker.faceX = 1;
    const keeper = w.players[5];
    keeper.x = FIELD.x + FIELD.w - 14;
    keeper.y = FIELD.cy + 58;
    keeper.diveClock = 0.6;
    keeper.faceX = -1;
    // Ball buried in the top corner, trail behind it.
    const b = w.ball;
    b.carrier = null;
    taker.hasBall = false;
    b.x = FIELD.x + FIELD.w + 2;
    b.y = FIELD.cy - 58;
    b.vx = 0; b.vy = 0;
    b.lift = 0; b.liftV = 0;
    b.trail = [];
    for (let i = 0; i < 10; i++) {
      b.trail.push({ x: b.x - i * 20, y: b.y + i * 5.5 });
    }
    w.crowdRush = 1;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  }
}

export { MATCH };
