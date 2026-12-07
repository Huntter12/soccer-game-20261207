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
    const striker = w.players[4];
    const mid = w.players[3];
    striker.x = FIELD.x + FIELD.w * 0.62; striker.y = FIELD.cy - 30;
    striker.faceX = 1; striker.faceY = 0.15;
    striker.hasBall = true;
    mid.x = FIELD.x + FIELD.w * 0.48; mid.y = FIELD.cy + 110;
    const lb = w.players[1]; lb.x = FIELD.x + FIELD.w * 0.44; lb.y = FIELD.cy - 140;
    const rb = w.players[2]; rb.x = FIELD.x + FIELD.w * 0.80; rb.y = FIELD.cy + 140;
    const d1 = w.players[7]; d1.x = FIELD.x + FIELD.w * 0.72; d1.y = FIELD.cy - 105;
    const d2 = w.players[8]; d2.x = FIELD.x + FIELD.w * 0.76; d2.y = FIELD.cy + 65;
    const awMid = w.players[6]; awMid.x = FIELD.x + FIELD.w * 0.60; awMid.y = FIELD.cy + 180;
    const gk = w.players[5]; gk.x = FIELD.x + FIELD.w - 18; gk.y = FIELD.cy - 20;
    const homeGk = w.players[0]; homeGk.x = FIELD.x + 18; homeGk.y = FIELD.cy + 30;
    w.ball.carrier = striker;
    w.ball.x = striker.x + 22; w.ball.y = striker.y + 3;
    w.ball.vx = 0; w.ball.vy = 0; w.ball.lift = 0; w.ball.liftV = 0;
    w.ball.trail = [];
    w.controlled = striker;
    w.passPick = pickReceiver(w, striker);
    w.pressPair = [d1, d2];
    w.chargingShot = true;
    w.shotPower = 0.72; // power meter ~3/4 full on the cover
    w.wind.angle = Math.PI * 0.15; w.wind.strength = 0.7;
  } else if (name === 'through') {
    setupKickoff(w, 0);
    w.phase = 'play';
    w.clock = 125; // 2:05 left
    w.score = [0, 0];
    // A through-ball in flight toward the space ahead of the winger, who is
    // sprinting onto it with a run arrow; the passer watches it go.
    const passer = w.players[3];
    const winger = w.players[1];
    passer.x = FIELD.x + FIELD.w * 0.44; passer.y = FIELD.cy + 40;
    passer.faceX = 1; passer.faceY = -0.4;
    winger.x = FIELD.x + FIELD.w * 0.62; winger.y = FIELD.cy - 130;
    winger.faceX = 1; winger.faceY = -0.2;
    const striker = w.players[4]; striker.x = FIELD.x + FIELD.w * 0.72; striker.y = FIELD.cy + 20;
    const rb = w.players[2]; rb.x = FIELD.x + FIELD.w * 0.36; rb.y = FIELD.cy + 170;
    const d1 = w.players[7]; d1.x = FIELD.x + FIELD.w * 0.70; d1.y = FIELD.cy - 80;
    const d2 = w.players[8]; d2.x = FIELD.x + FIELD.w * 0.66; d2.y = FIELD.cy + 90;
    const awMid = w.players[6]; awMid.x = FIELD.x + FIELD.w * 0.52; awMid.y = FIELD.cy + 150;
    const gk = w.players[5]; gk.x = FIELD.x + FIELD.w - 18; gk.y = FIELD.cy + 10;
    const homeGk = w.players[0]; homeGk.x = FIELD.x + 18; homeGk.y = FIELD.cy - 30;
    w.ball.carrier = null;
    w.ball.x = FIELD.x + FIELD.w * 0.58; w.ball.y = FIELD.cy - 70;
    w.ball.vx = 640; w.ball.vy = -160;
    w.ball.lift = 6; w.ball.liftV = 60;
    w.ball.trail = [];
    for (let i = 0; i < 14; i++) {
      w.ball.trail.push({ x: w.ball.x - i * 15, y: w.ball.y + i * 4.2 });
    }
    w.through = { tx: FIELD.x + FIELD.w * 0.74, ty: FIELD.cy - 150, player: winger, t: 0.4 };
    w.controlled = passer;
    w.passPick = null;
    w.pressPair = [d1];
    w.wind.angle = Math.PI * 0.15; w.wind.strength = 0.7;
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
    w.ball.carrier = null;
    w.ball.x = FIELD.x + FIELD.w + 12; w.ball.y = FIELD.cy - 18;
    w.ball.vx = 0; w.ball.vy = 0; w.ball.lift = 0; w.ball.liftV = 0;
    w.ball.trail = [];
    for (let i = 0; i < 12; i++) {
      w.ball.trail.push({ x: w.ball.x - i * 22, y: w.ball.y + i * 1.4 });
    }
    const striker = w.players[4];
    striker.x = FIELD.x + FIELD.w * 0.78; striker.y = FIELD.cy - 60;
    striker.faceX = 1; striker.faceY = -0.3;
    const mid = w.players[3]; mid.x = FIELD.x + FIELD.w * 0.66; mid.y = FIELD.cy + 80;
    const gk = w.players[5]; gk.x = FIELD.x + FIELD.w - 30; gk.y = FIELD.cy + 55; gk.diveClock = 0.3;
    const d1 = w.players[7]; d1.x = FIELD.x + FIELD.w * 0.84; d1.y = FIELD.cy + 110;
    const d2 = w.players[8]; d2.x = FIELD.x + FIELD.w * 0.72; d2.y = FIELD.cy - 140;
    const awMid = w.players[6]; awMid.x = FIELD.x + FIELD.w * 0.58; awMid.y = FIELD.cy + 175;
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
    w.ball.carrier = null;
    w.ball.x = FIELD.cx + 60; w.ball.y = FIELD.cy + 40;
    w.ball.vx = 0; w.ball.vy = 0; w.ball.lift = 0; w.ball.liftV = 0;
    w.ball.trail = [];
    w.crowdRush = 0.7;
  }
}
