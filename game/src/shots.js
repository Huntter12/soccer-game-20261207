// Staged screenshot states for STORMBREAK CUP v3, reached through the
// game's own state (the same step/paint path a player sees — never
// composited, never edited).
//   ?shot=golden  — cover: GOLDEN GOAL winner, No. 9 STORM GALE, 2-1, the
//                   crowd erupting under the LAST ATTACK strip
//   ?shot=corner  — corner-kick setup: ball on the arc, aim arrow into a
//                   crowded box, 1-1 at 89:00
//   ?shot=freekick — free-kick aim: ball 25 yards out, two-man wall, aim
//                   arc to the top corner, 1-1 at 88:00
//   ?shot=shootout — penalty shootout: 2-2 after two rounds each, the
//                   star striker on the spot, three targets on the goal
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
    // The derby winner: golden goal in overtime, 2-1, No. 9 wheeling away,
    // ball buried in the net, keeper beaten, crowd on its feet.
    setupKickoff(w, 0);
    w.phase = 'goal';
    w.phaseClock = 0.6;
    w.overtime = true;
    w.goldenGoal = true;
    w.goldenWinner = 0;
    w.clock = 23; // 23 seconds of golden goal left when it went in
    w.score = [2, 1];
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
    const striker = place(w, 4, 0.78, 0.39, 1, -0.3);
    place(w, 3, 0.66, 0.64);
    const gk = place(w, 5, 0.975, 0.60);
    gk.diveClock = 0.3;
    place(w, 7, 0.84, 0.69);
    place(w, 8, 0.72, 0.25);
    place(w, 6, 0.58, 0.81);
    place(w, 2, 0.62, 0.80);
    place(w, 1, 0.55, 0.22);
    w.controlled = striker;
    w.tactics = 'ATTACK';
  } else if (name === 'corner') {
    // Corner at 89:00, 1-1: the ball on the arc, the aim arrow curving into
    // a box crowded with attackers and markers, keeper on his line.
    setupKickoff(w, 0);
    w.ball.y = FIELD.cy - 200; // the ball went out low, near corner
    startCorner(w, 0, FIELD);
    w.phase = 'setpiece';
    w.clock = 60; // 89:00 on the story clock, 1-1, last attack
    w.score = [1, 1];
    w.tactics = 'ATTACK';
    w.crowdRush = 0.55;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'freekick') {
    // Free kick 25 yards out at 88:00, 1-1: the wall set, the aim arc
    // bending to the top corner, the star striker over the ball.
    setupKickoff(w, 0);
    startFreeKick(w, 0, FIELD.x + FIELD.w * 0.72, FIELD.cy - 110, FIELD);
    w.phase = 'setpiece';
    w.clock = 72; // 88:48 on the story clock
    w.score = [1, 1];
    w.tactics = 'BALANCED';
    // The star takes it: swap the taker to No. 9 for the camera.
    const sp = w.setPiece;
    if (sp && sp.taker) {
      const star = w.players[4];
      star.x = sp.taker.x;
      star.y = sp.taker.y;
      star.faceX = 1;
      star.faceY = 0;
      star.hasBall = true;
      sp.taker.hasBall = false;
      sp.taker = star;
      w.ball.carrier = star;
      w.controlled = star;
    }
    w.crowdRush = 0.4;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'shootout') {
    // Penalties, 2-2 after two rounds each: the star on the spot for the
    // third GALE kick, three targets lit on the goal, tally board up.
    setupKickoff(w, 0);
    w.score = [1, 1];
    beginShootout(w, FIELD);
    const s = w.shoot;
    s.round = 2;
    s.tally = [2, 2];
    s.taken = [2, 2];
    s.kicker = 0;
    s.aimZone = 0;
    place(w, 0, 0.015, 0.45); // home keeper watches from the line
    w.crowdRush = 0.85;
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  }
}

export { MATCH };
