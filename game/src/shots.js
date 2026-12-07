// Deterministic screenshot states, reached through the game's own state
// (same update/render path a player sees — never composited).
//   ?shot=start — kickoff formation, 0-0, clock 3:00
//   ?shot=play  — mid-attack, ball travelling with a trail toward the right goal
//   ?shot=goal  — ball in the net, GOAL! banner, crowd cheering, 1-0
//   ?shot=end   — full-time panel, final score 2-1, YOU WIN
import { CFG, clamp } from './config.js';
import { PITCH, resetKickoff } from './world.js';

export function stageShot(w, name) {
  w.frozen = true; // render-only: the staged state holds still for the camera
  w.phaseT = 0;
  if (name === 'start') {
    resetKickoff(w, 0);
    w.phase = 'kickoff';
    w.phaseT = 0.4;
    w.clock = CFG.matchSeconds;
    w.score = [0, 0];
  } else if (name === 'play') {
    resetKickoff(w, 0);
    w.phase = 'play';
    w.clock = 107; // 1:47 left
    w.score = [0, 0];
    // Ball carrier: home striker driving at the right goal; a through-ball
    // in flight with a visible trail; defenders converging.
    const striker = w.players[4];
    const mid = w.players[3];
    striker.x = PITCH.x + PITCH.w * 0.62; striker.y = PITCH.cy - 40;
    striker.faceX = 1; striker.faceY = 0.2;
    mid.x = PITCH.x + PITCH.w * 0.48; mid.y = PITCH.cy + 90;
    const lb = w.players[1]; lb.x = PITCH.x + PITCH.w * 0.40; lb.y = PITCH.cy - 130;
    const rb = w.players[2]; rb.x = PITCH.x + PITCH.w * 0.42; rb.y = PITCH.cy + 150;
    // Away press: two defenders closing on the carrier, keeper set.
    const d1 = w.players[7]; d1.x = PITCH.x + PITCH.w * 0.70; d1.y = PITCH.cy - 95;
    const d2 = w.players[8]; d2.x = PITCH.x + PITCH.w * 0.74; d2.y = PITCH.cy + 60;
    const awMid = w.players[6]; awMid.x = PITCH.x + PITCH.w * 0.55; awMid.y = PITCH.cy + 170;
    const gk = w.players[5]; gk.x = PITCH.x + PITCH.w - 18; gk.y = PITCH.cy - 20;
    const homeGk = w.players[0]; homeGk.x = PITCH.x + 18; homeGk.y = PITCH.cy + 30;
    // The ball: a pass travelling from midfield toward the striker.
    w.ball.carrier = null;
    w.ball.x = PITCH.x + PITCH.w * 0.55; w.ball.y = PITCH.cy + 20;
    w.ball.vx = 520; w.ball.vy = -90;
    w.ball.trail = [];
    for (let i = 0; i < 14; i++) {
      w.ball.trail.push({ x: w.ball.x - i * 16, y: w.ball.y + i * 3.2 });
    }
    w.controlled = striker;
    w.wind.angle = Math.PI * 0.15; w.wind.strength = 0.7;
  } else if (name === 'goal') {
    resetKickoff(w, 0);
    w.phase = 'goal';
    w.phaseT = 0.6;
    w.clock = 132; // 2:12 left
    w.score = [1, 0];
    w.goalScorer = 0;
    w.banner = { text: 'GOAL!', sub: 'GALE RUNNERS score — 1 : 0', t: 0.6 };
    w.crowdExcite = 1;
    // Ball buried in the right-hand net; scorer wheeling away; keeper beaten.
    w.ball.carrier = null;
    w.ball.x = PITCH.x + PITCH.w + 12; w.ball.y = PITCH.cy - 18;
    w.ball.vx = 0; w.ball.vy = 0;
    w.ball.trail = [];
    for (let i = 0; i < 12; i++) {
      w.ball.trail.push({ x: w.ball.x - i * 22, y: w.ball.y + i * 1.4 });
    }
    const striker = w.players[4];
    striker.x = PITCH.x + PITCH.w * 0.78; striker.y = PITCH.cy - 60;
    striker.faceX = 1; striker.faceY = -0.3;
    const mid = w.players[3]; mid.x = PITCH.x + PITCH.w * 0.66; mid.y = PITCH.cy + 80;
    const gk = w.players[5]; gk.x = PITCH.x + PITCH.w - 30; gk.y = PITCH.cy + 55; gk.diveT = 0.3;
    const d1 = w.players[7]; d1.x = PITCH.x + PITCH.w * 0.84; d1.y = PITCH.cy + 110;
    const d2 = w.players[8]; d2.x = PITCH.x + PITCH.w * 0.72; d2.y = PITCH.cy - 140;
    const awMid = w.players[6]; awMid.x = PITCH.x + PITCH.w * 0.58; awMid.y = PITCH.cy + 175;
    w.controlled = striker;
  } else if (name === 'end') {
    resetKickoff(w, 0);
    w.phase = 'fulltime';
    w.phaseT = 1;
    w.clock = 0;
    w.score = [2, 1];
    w.stats = { shots: 9, passes: 21, goals: 2 };
    w.banner = null;
    // Players spread across the pitch behind the panel.
    const spots = [
      [0.18, 0.30], [0.30, 0.68], [0.45, 0.42], [0.58, 0.62], [0.70, 0.35],
      [0.82, 0.70], [0.68, 0.22], [0.52, 0.78], [0.36, 0.28], [0.24, 0.55],
    ];
    w.players.forEach((p, i) => {
      p.x = PITCH.x + spots[i][0] * PITCH.w;
      p.y = PITCH.y + spots[i][1] * PITCH.h;
      p.hasBall = false;
    });
    w.ball.carrier = null;
    w.ball.x = PITCH.cx + 60; w.ball.y = PITCH.cy + 40;
    w.ball.vx = 0; w.ball.vy = 0;
    w.ball.trail = [];
    w.crowdExcite = 0.7;
  }
  void clamp;
}
