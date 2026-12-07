// Staged screenshot states for STORMBREAK CUP v2, reached through the
// game's own state (the same step/paint path a player sees — never
// composited, never edited).
//   ?shot=attack — mid-attack cover: carrier charging a shot, pass lane to a
//                  teammate, defenders pressing, 0-0, clock 1:47
//   ?shot=through — a through-ball in flight, receiver sprinting onto it with
//                  a run arrow, 0-0, clock 2:05
//   ?shot=goal   — ball in the net, GOAL! banner, crowd erupting, 1-0
//   ?shot=end    — full-time panel, final score 2-1, YOU WIN
import { TUNE } from './config.js';
import { FIELD, setupKickoff, pickReceiver } from './world.js';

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
  if (name === 'attack') {
    setupKickoff(w, 0);
    w.phase = 'play';
    w.clock = 107; // 1:47 left
    w.score = [0, 0];
    // Home striker driving at the right goal, charging a power shot; the
    // pass lane runs forward to the overlapping full-back; two defenders press.
    const striker = place(w, 4, 0.62, 0.44, 1, 0.15);
    striker.hasBall = true;
    place(w, 3, 0.48, 0.69); // midfielder, behind the play
    place(w, 1, 0.44, 0.25); // left back
    place(w, 2, 0.80, 0.75); // right back, overlapping — the pass target
    const d1 = place(w, 7, 0.72, 0.32);
    const d2 = place(w, 8, 0.76, 0.61);
    place(w, 6, 0.60, 0.82); // away midfield
    place(w, 5, 0.985, 0.46); // away keeper, set on his line
    place(w, 0, 0.015, 0.55); // home keeper
    w.ball.carrier = striker;
    w.ball.x = striker.x + 22;
    w.ball.y = striker.y + 3;
    w.ball.vx = 0; w.ball.vy = 0;
    w.ball.lift = 0; w.ball.liftV = 0;
    w.ball.trail = [];
    w.controlled = striker;
    w.passPick = pickReceiver(w, striker);
    w.pressPair = [d1, d2];
    w.chargingShot = true;
    w.shotPower = 0.72; // power meter ~3/4 full on the cover
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'through') {
    setupKickoff(w, 0);
    w.phase = 'play';
    w.clock = 125; // 2:05 left
    w.score = [0, 0];
    // A through-ball in flight toward the space ahead of the winger, who is
    // sprinting onto it with a run arrow; the passer watches it go.
    const passer = place(w, 3, 0.44, 0.57, 1, -0.4);
    const winger = place(w, 1, 0.62, 0.27, 1, -0.2);
    place(w, 4, 0.72, 0.54); // striker, making the far-post run
    place(w, 2, 0.36, 0.80); // right back
    const d1 = place(w, 7, 0.70, 0.36);
    place(w, 8, 0.66, 0.66);
    place(w, 6, 0.52, 0.76); // away midfield
    place(w, 5, 0.985, 0.52); // away keeper
    place(w, 0, 0.015, 0.45); // home keeper
    placeBall(w, 0.58, 0.38, 640, -160, 6, 14);
    w.through = { tx: FIELD.x + FIELD.w * 0.74, ty: FIELD.cy - 150, player: winger, t: 0.4 };
    w.controlled = passer;
    w.passPick = null;
    w.pressPair = [d1];
    w.wind.angle = Math.PI * 0.15;
    w.wind.strength = 0.7;
  } else if (name === 'goal') {
    setupKickoff(w, 0);
    w.phase = 'goal';
    w.phaseClock = 0.6;
    w.clock = 132; // 2:12 left
    w.score = [1, 0];
    w.scorer = 0;
    w.announce = { text: 'GOAL!', sub: 'GALE RUNNERS score — 1 : 0', t: 0.6 };
    w.crowdRush = 1;
    // Ball buried in the right-hand net; scorer wheeling away; keeper beaten.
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
    w.controlled = striker;
  } else if (name === 'end') {
    setupKickoff(w, 0);
    w.phase = 'fulltime';
    w.phaseClock = 1;
    w.clock = 0;
    w.score = [2, 1];
    w.stats = { shots: 9, passes: 21, goals: 2, throughBalls: 3 };
    w.announce = null;
    // Players spread across the pitch behind the panel.
    const spots = [
      [0.18, 0.30], [0.30, 0.68], [0.45, 0.42], [0.58, 0.62], [0.70, 0.35],
      [0.82, 0.70], [0.68, 0.22], [0.52, 0.78], [0.36, 0.28], [0.24, 0.55],
    ];
    w.players.forEach((p, i) => {
      p.x = FIELD.x + spots[i][0] * FIELD.w;
      p.y = FIELD.y + spots[i][1] * FIELD.h;
      p.hasBall = false;
    });
    const b = w.ball;
    b.carrier = null;
    b.x = FIELD.cx + 60;
    b.y = FIELD.cy + 40;
    b.vx = 0; b.vy = 0;
    b.lift = 0; b.liftV = 0;
    b.trail = [];
    w.crowdRush = 0.7;
  }
}
