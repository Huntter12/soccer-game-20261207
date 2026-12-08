// STORMBREAK CUP v3 — set pieces. Corners and free kicks, the dead-ball
// drama of the derby: the ball is placed, the taker aims with a visible
// arrow, the box crowds, and one press of Space delivers it. This module
// owns the whole set-piece state machine; the world calls into it when the
// ball goes dead or a foul is committed, and the painter reads w.setPiece
// to draw the aim. Nothing here touches the canvas.
import { MATCH, clamp, dist } from './config.js';

// Where the taker stands, and where the aim starts, for a corner taken by
// `team` (0 = GALE attacks right, 1 = THUN attacks left) from the corner
// nearest `fromY`.
export function cornerSpot(team, fromY, field) {
  const attackingRight = team === 0;
  const x = attackingRight ? field.x + field.w : field.x;
  const top = fromY < field.cy;
  const y = top ? field.y : field.y + field.h;
  return { x, y, top };
}

// Crowd the box for a corner: attackers stack near the six-yard box, the
// keeper holds his line, the taker waits at the corner arc.
function crowdTheBox(w, team, field) {
  const attackX = team === 0 ? 1 : -1;
  const boxX = team === 0 ? field.x + field.w - 150 : field.x + 150;
  const spots = [
    { dx: 0, dy: -70 }, { dx: -40 * attackX, dy: -20 }, { dx: -30 * attackX, dy: 45 },
    { dx: 30 * attackX, dy: -95 }, { dx: 60 * attackX, dy: 60 },
  ];
  let i = 0;
  for (const p of w.players) {
    if (p.team === team && !p.gk) {
      const s = spots[i % spots.length];
      p.x = clamp(boxX + s.dx, field.x + 20, field.x + field.w - 20);
      p.y = clamp(field.cy + s.dy, field.y + 20, field.y + field.h - 20);
      p.vx = 0; p.vy = 0;
      p.faceX = attackX; p.faceY = 0;
      i++;
    }
  }
  // Defenders mark the runners; the keeper stays on his line.
  let j = 0;
  for (const p of w.players) {
    if (p.team !== team && !p.gk) {
      p.x = clamp(boxX - attackX * (60 + j * 45), field.x + 20, field.x + field.w - 20);
      p.y = clamp(field.cy - 90 + j * 60, field.y + 20, field.y + field.h - 20);
      p.vx = 0; p.vy = 0;
      p.faceX = -attackX; p.faceY = 0;
      j++;
    }
  }
  const keeper = w.players[team === 0 ? 5 : 0];
  keeper.x = team === 0 ? field.x + field.w - 14 : field.x + 14;
  keeper.y = field.cy;
  keeper.vx = 0; keeper.vy = 0;
}

// Start a corner for `team`. The ball goes to the corner arc, the aim
// starts at the penalty spot, and play freezes until the taker delivers.
export function startCorner(w, team, field) {
  const spot = cornerSpot(team, w.ball.y, field);
  const b = w.ball;
  b.carrier = null;
  b.x = spot.x + (team === 0 ? -14 : 14);
  b.y = spot.y + (spot.top ? 14 : -14);
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  b.trail = [];
  crowdTheBox(w, team, field);
  // Taker: the outfielder nearest the corner arc.
  let taker = null;
  let best = Infinity;
  for (const p of w.players) {
    if (p.team !== team || p.gk) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < best) { best = d; taker = p; }
  }
  if (taker) {
    taker.x = b.x + (team === 0 ? -34 : 34);
    taker.y = b.y;
    taker.faceX = team === 0 ? 1 : -1;
    taker.faceY = 0;
    taker.hasBall = true;
    b.carrier = taker;
  }
  const aimX = team === 0 ? field.x + field.w - 130 : field.x + 130;
  w.setPiece = { kind: 'corner', team, taker, aimX, aimY: field.cy - 30 };
  w.phase = 'setpiece';
  w.phaseClock = 0;
  w.stats.corners++;
  w.setPieceCooldown = MATCH.setPieceCooldown;
  if (team === 0) w.controlled = taker;
}

// Start a free kick for `team` at (x, y): ball placed, a two-man wall
// between ball and goal, aim starting at the far top corner.
export function startFreeKick(w, team, x, y, field) {
  const b = w.ball;
  b.carrier = null;
  b.x = clamp(x, field.x + 30, field.x + field.w - 30);
  b.y = clamp(y, field.y + 30, field.y + field.h - 30);
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  b.trail = [];
  const goalX = team === 0 ? field.x + field.w : field.x;
  const dir = team === 0 ? 1 : -1;
  // The wall: two defenders standing between the ball and the goal.
  const wall = [];
  let placed = 0;
  for (const p of w.players) {
    if (p.team === team || p.gk || placed >= 2) continue;
    p.x = b.x + dir * (95 + placed * 6);
    p.y = b.y + (placed === 0 ? -26 : 26);
    p.vx = 0; p.vy = 0;
    p.faceX = -dir; p.faceY = 0;
    wall.push(p);
    placed++;
  }
  // The rest of the defence drops into the box.
  for (const p of w.players) {
    if (p.team === team || p.gk || wall.includes(p)) continue;
    p.x = clamp(goalX - dir * 150, field.x + 20, field.x + field.w - 20);
    p.y = clamp(field.cy + (p.idx % 2 === 0 ? -90 : 90), field.y + 20, field.y + field.h - 20);
    p.vx = 0; p.vy = 0;
  }
  const keeper = w.players[team === 0 ? 5 : 0];
  keeper.x = goalX - dir * 14;
  keeper.y = field.cy + (b.y > field.cy ? -40 : 40);
  keeper.vx = 0; keeper.vy = 0;
  // Taker: the nearest teammate, standing over the ball.
  let taker = null;
  let best = Infinity;
  for (const p of w.players) {
    if (p.team !== team || p.gk) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < best) { best = d; taker = p; }
  }
  if (taker) {
    taker.x = b.x - dir * 34;
    taker.y = b.y + 10;
    taker.faceX = dir; taker.faceY = 0;
    taker.hasBall = true;
    b.carrier = taker;
  }
  w.setPiece = {
    kind: 'freekick', team, taker, wall,
    aimX: goalX - dir * 6,
    aimY: field.cy + (b.y > field.cy ? -MATCH.goalMouth / 2 + 12 : MATCH.goalMouth / 2 - 12),
  };
  w.phase = 'setpiece';
  w.phaseClock = 0;
  w.stats.freeKicks++;
  w.setPieceCooldown = MATCH.setPieceCooldown;
  if (team === 0) w.controlled = taker;
}

// Nudge the aim with the keys while a set piece is being lined up.
// W/S move the aim up/down the goal; A/D pull it nearer/farther.
export function nudgeAim(w, keys, dt, field) {
  const sp = w.setPiece;
  if (!sp) return;
  const step = 260 * dt;
  if (keys.has('w') || keys.has('arrowup')) sp.aimY -= step;
  if (keys.has('s') || keys.has('arrowdown')) sp.aimY += step;
  if (keys.has('a') || keys.has('arrowleft')) sp.aimX -= step * 0.6;
  if (keys.has('d') || keys.has('arrowright')) sp.aimX += step * 0.6;
  sp.aimX = clamp(sp.aimX, field.x - 10, field.x + field.w + 10);
  sp.aimY = clamp(sp.aimY, field.y + 10, field.y + field.h - 10);
}

// Deliver the set piece: strike the ball at the aim and resume open play.
export function takeSetPiece(w, strikeBall, field) {
  const sp = w.setPiece;
  if (!sp || !sp.taker) return false;
  const corner = sp.kind === 'corner';
  const speed = corner ? MATCH.cornerSpeed : MATCH.freeKickSpeed;
  const lift = corner ? MATCH.cornerLift : MATCH.freeKickLift;
  strikeBall(w, sp.taker, sp.aimX, sp.aimY, speed, lift);
  if (!corner) w.stats.shots++;
  w.setPiece = null;
  w.phase = 'play';
  w.phaseClock = 0;
  return true;
}
