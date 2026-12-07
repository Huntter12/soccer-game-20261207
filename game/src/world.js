// STORMBREAK CUP v2 — world: the match simulation. Teams and players, ball
// flight with lift for rising shots, goals, AI pressing/marking/runs and
// keeper dives, the kickoff/goal/full-time state machine, wind gusts.
// The depth mechanics the painter shows all live here as state: the pass
// pick and its lane, through-ball runs, the shot-charge meter, the pressing
// pair. Pure simulation: no canvas, no DOM anywhere in this file.
import { TUNE, clamp, dist, lerp, seededRng } from './config.js';
import { moveDir } from './input.js';

const { pitchX, pitchY, pitchW, pitchH } = TUNE;
export const FIELD = { x: pitchX, y: pitchY, w: pitchW, h: pitchH, cx: pitchX + pitchW / 2, cy: pitchY + pitchH / 2 };
const GOAL_TOP = FIELD.cy - TUNE.goalMouth / 2;
const GOAL_BOT = FIELD.cy + TUNE.goalMouth / 2;

// Formation slots, as fractions of the pitch, for the team attacking right.
// Order: goalkeeper, left back, right back, midfield, striker.
const SPOTS = [
  { fx: 0.03, fy: 0.50, gk: true },
  { fx: 0.26, fy: 0.24 },
  { fx: 0.26, fy: 0.76 },
  { fx: 0.50, fy: 0.50 },
  { fx: 0.72, fy: 0.50 },
];

function newPlayer(team, idx, slot, attackRight) {
  const fx = attackRight ? slot.fx : 1 - slot.fx;
  const px = FIELD.x + fx * FIELD.w;
  const py = FIELD.y + slot.fy * FIELD.h;
  return {
    team, idx, gk: !!slot.gk,
    homeX: px, homeY: py,
    x: px, y: py,
    vx: 0, vy: 0,
    faceX: attackRight ? 1 : -1, faceY: 0,
    stamina: TUNE.staminaMax,
    sprinting: false,
    diveClock: 0, // keeper dive timer: stretches the sprite, adds a burst
    hasBall: false,
    stridePhase: Math.random() * Math.PI * 2, // leg-cycle offset for the sprite
  };
}

export function newWorld(seed = 1) {
  const rng = seededRng(seed);
  const world = {
    rng,
    phase: 'title', // title | kickoff | play | goal | fulltime
    phaseClock: 0,
    clock: TUNE.matchSeconds,
    score: [0, 0], // [GALE, THUN]
    nextKickoff: 0, // who kicks off next: alternates after every goal
    players: [],
    ball: { x: FIELD.cx, y: FIELD.cy, vx: 0, vy: 0, lift: 0, liftV: 0, trail: [], carrier: null, touchedBy: 0 },
    wind: { angle: rng() * Math.PI * 2, strength: 0.5, timer: TUNE.windChangeSeconds },
    controlled: null, // the player the human drives, always home team
    announce: null, // { text, sub, t }
    crowdRush: 0, // 0..1: how hard the stands are jumping
    lightning: 0, // flash timer
    rain: [], // rain streaks {x,y,len,spd}
    scorer: null,
    still: false, // screenshot mode: paint only, step nothing
    time: 0,
    stats: { shots: 0, passes: 0, goals: 0, throughBalls: 0 },
    // --- v2 visible-depth state: the painter draws every one of these ---
    passPick: null, // best receiver for the controlled carrier (ring + lane)
    through: null, // { tx, ty, player, t }: a through-ball in flight / run onto
    aimingThrough: false, // Space held down: show the run arrow pre-release
    shotPower: 0, // 0..1 while X is held by the carrier
    chargingShot: false,
    pressPair: [], // the two defenders currently pressing the carrier
    spaceHeld: 0,
    spaceHeldPrev: false,
    shotHeldPrev: false,
    lastPower: 0.7,
    postHits: 0,
  };
  for (let i = 0; i < 5; i++) world.players.push(newPlayer(0, i, SPOTS[i], true));
  for (let i = 0; i < 5; i++) world.players.push(newPlayer(1, i, SPOTS[i], false));
  for (let i = 0; i < 130; i++) {
    world.rain.push({ x: rng() * TUNE.canvasW, y: rng() * TUNE.canvasH, len: 10 + rng() * 14, spd: 520 + rng() * 260 });
  }
  world.controlled = world.players[4]; // home striker starts with the ball
  setupKickoff(world, 0);
  world.phase = 'title';
  return world;
}

export function homeSide(w) { return w.players.filter((p) => p.team === 0); }
export function awaySide(w) { return w.players.filter((p) => p.team === 1); }

// Outfield players of one team, nearest first to a point. Used for pressing
// (nearest two press), marking (who is closest to the carrier) and loose
// balls (nearest two chase). Keepers never press.
export function closestOutfield(w, team, x, y, n) {
  const list = [];
  for (const p of w.players) {
    if (p.team !== team || p.gk) continue;
    list.push({ p, d: dist(p.x, p.y, x, y) });
  }
  list.sort((a, b) => a.d - b.d);
  return list.slice(0, n).map((e) => e.p);
}

export function setupKickoff(w, team) {
  w.nextKickoff = team;
  for (const p of w.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0; p.vy = 0;
    p.hasBall = false;
    p.diveClock = 0;
    p.stamina = Math.max(p.stamina, 55);
  }
  const kicker = w.players[team === 0 ? 4 : 9]; // striker of the kicking-off team
  const b = w.ball;
  b.x = FIELD.cx; b.y = FIELD.cy;
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  b.trail = [];
  b.carrier = kicker;
  b.touchedBy = team;
  kicker.hasBall = true;
  kicker.x = FIELD.cx - (team === 0 ? 26 : -26);
  kicker.y = FIELD.cy;
  // The two midfielders start on the centre spot: push them off it so nobody
  // overlaps the kicker at kickoff.
  w.players[3].y = FIELD.cy + (team === 0 ? 95 : -95);
  w.players[8].y = FIELD.cy + (team === 0 ? -95 : 95);
  w.controlled = team === 0 ? kicker : w.players[4];
  w.passPick = null;
  w.through = null;
  w.aimingThrough = false;
  w.shotPower = 0;
  w.chargingShot = false;
  w.pressPair = [];
  w.phase = 'kickoff';
  w.phaseClock = 0;
}

export function beginMatch(w) {
  w.score = [0, 0];
  w.clock = TUNE.matchSeconds;
  w.stats = { shots: 0, passes: 0, goals: 0, throughBalls: 0 };
  w.announce = null;
  setupKickoff(w, 0);
}

function shiftGust(w) {
  w.wind.angle = w.rng() * Math.PI * 2;
  w.wind.strength = 0.25 + w.rng() * 0.75;
  w.wind.timer = TUNE.windChangeSeconds;
}

export function windPush(w) {
  const a = w.wind.angle;
  const s = w.wind.strength * TUNE.windMax;
  return { x: Math.cos(a) * s, y: Math.sin(a) * s * 0.45 };
}

// --- ball actions ----------------------------------------------------------

// Best teammate to pass to: most aligned with where the passer faces,
// preferring closer runners, and never the goalkeeper if avoidable.
export function pickReceiver(w, from) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of w.players) {
    if (mate.team !== from.team || mate === from) continue;
    const dx = mate.x - from.x;
    const dy = mate.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 30) continue;
    const align = (dx * from.faceX + dy * from.faceY) / (d || 1);
    const score = align * 2 - d / 500 + (mate.gk ? -1 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function playPass(w, from) {
  if (w.ball.carrier !== from) return false;
  const best = pickReceiver(w, from);
  if (!best) return false;
  strikeBall(w, from, best.x, best.y, TUNE.passSpeed, 0);
  w.stats.passes++;
  return true;
}

// Through-ball: hit the ball into the space AHEAD of the best receiver, so
// they run onto it instead of receiving it at their feet. The receiver
// sprints for the target point while the ball is in flight.
export function playThroughBall(w, from) {
  if (w.ball.carrier !== from) return false;
  const best = pickReceiver(w, from);
  if (!best) return false;
  const dir = from.team === 0 ? 1 : -1;
  const tx = clamp(best.x + dir * 110, FIELD.x + 20, FIELD.x + FIELD.w - 20);
  const ty = clamp(best.y + (best.y - FIELD.cy) * 0.15, FIELD.y + 20, FIELD.y + FIELD.h - 20);
  strikeBall(w, from, tx, ty, TUNE.throughSpeed, 0);
  w.through = { tx, ty, player: best, t: 0 };
  w.stats.passes++;
  w.stats.throughBalls++;
  return true;
}

export function takeShot(w, from, targetX, targetY, power = 0.7) {
  if (w.ball.carrier !== from) return false;
  // Aim at the goal the player's team attacks; the caller's point is the
  // target when it is near that goal, otherwise aim at the goal centre.
  const goalX = from.team === 0 ? FIELD.x + FIELD.w : FIELD.x;
  const tx = targetX !== undefined ? targetX : goalX;
  const ty = targetY !== undefined ? targetY : FIELD.cy + (w.rng() - 0.5) * TUNE.goalMouth * 0.7;
  const p = clamp(power, 0, 1);
  const speed = lerp(TUNE.shootMinSpeed, TUNE.shootMaxSpeed, p);
  const lift = 120 + 260 * p; // charged shots rise off the grass
  strikeBall(w, from, tx, ty, speed, lift);
  w.stats.shots++;
  w.lastPower = p;
  return true;
}

function strikeBall(w, from, tx, ty, speed, lift) {
  const dx = tx - from.x;
  const dy = ty - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  from.hasBall = false;
  const b = w.ball;
  b.carrier = null;
  b.x = from.x + ux * (TUNE.playerRadius + 6);
  b.y = from.y + uy * (TUNE.playerRadius + 6);
  b.vx = ux * speed;
  b.vy = uy * speed;
  b.lift = 0;
  b.liftV = lift;
  b.touchedBy = from.team;
  b.trail = [{ x: b.x, y: b.y }];
}

// --- AI ---------------------------------------------------------------------

// Steer a player toward a point: accelerate toward the wanted velocity, and
// always face the direction of travel.
function guidePlayer(p, tx, ty, dt, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    p.vx *= 0.8;
    p.vy *= 0.8;
    return;
  }
  const want = Math.min(speed, d * 6);
  const k = Math.min(1, dt * 8);
  p.vx = lerp(p.vx, (dx / d) * want, k);
  p.vy = lerp(p.vy, (dy / d) * want, k);
  p.faceX = dx / d;
  p.faceY = dy / d;
}

function runAI(w, dt) {
  const ball = w.ball;
  const carrier = ball.carrier;
  const attackDir = (team) => (team === 0 ? 1 : -1);

  // Who is pressing the carrier? The two nearest outfield defenders — the
  // painter marks them so the press is visible, not just felt.
  w.pressPair = carrier ? closestOutfield(w, carrier.team === 0 ? 1 : 0, carrier.x, carrier.y, 2) : [];

  for (const p of w.players) {
    if (p === w.controlled && p.team === 0 && w.phase === 'play') continue; // human drives this one
    if (p.hasBall) continue;

    // A through-ball is live: its receiver sprints for the target point.
    if (w.through && p === w.through.player) {
      guidePlayer(p, w.through.tx, w.through.ty, dt, TUNE.playerSprintSpeed);
      continue;
    }

    if (p.gk) {
      // Keeper: hold the line, shuffle with the ball, dive at close shots.
      const myGoalX = p.team === 0 ? FIELD.x + 14 : FIELD.x + FIELD.w - 14;
      const guardY = clamp(ball.y, GOAL_TOP + 18, GOAL_BOT - 18);
      const ballDist = Math.abs(ball.x - myGoalX);
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (carrier === null && ballDist < 260 && ballSpeed > 420) {
        p.diveClock = Math.max(p.diveClock, 0.35); // dive: lunge at the ball's line
        guidePlayer(p, ball.x, ball.y, dt, TUNE.playerSprintSpeed * 1.15);
      } else {
        const push = clamp((ball.x - FIELD.cx) / FIELD.w, -1, 1) * 26 * attackDir(p.team);
        guidePlayer(p, myGoalX + push, guardY, dt, TUNE.playerBaseSpeed * 0.9);
      }
      continue;
    }

    if (carrier && carrier.team === p.team) {
      // Teammate of the carrier: push up into space, stay onside of the ball.
      const ahead = carrier.x + attackDir(p.team) * 130;
      const tx = clamp(p.homeX + attackDir(p.team) * 90, FIELD.x + 30, FIELD.x + FIELD.w - 30);
      const ty = clamp(p.homeY + (ball.y - FIELD.cy) * 0.35, FIELD.y + 30, FIELD.y + FIELD.h - 30);
      guidePlayer(p, (tx + ahead) / 2, ty, dt, TUNE.playerBaseSpeed * 0.85);
      continue;
    }

    if (carrier) {
      // Defending: the two nearest press the carrier, the rest mark / drop.
      const pressers = closestOutfield(w, p.team, carrier.x, carrier.y, 2);
      const dCarrier = dist(p.x, p.y, carrier.x, carrier.y);
      if (pressers.includes(p) && dCarrier < TUNE.aiPressRadius * 1.6) {
        guidePlayer(p, carrier.x, carrier.y, dt, TUNE.playerSprintSpeed * 0.92);
      } else {
        const tx = clamp(p.homeX - attackDir(p.team) * 40, FIELD.x + 30, FIELD.x + FIELD.w - 30);
        const ty = clamp(p.homeY + (ball.y - FIELD.cy) * 0.3, FIELD.y + 30, FIELD.y + FIELD.h - 30);
        guidePlayer(p, tx, ty, dt, TUNE.playerBaseSpeed * 0.8);
      }
      continue;
    }

    // Loose ball: nearest two chase it, everyone else holds shape.
    const chasers = closestOutfield(w, p.team, ball.x, ball.y, 2);
    if (chasers.includes(p)) guidePlayer(p, ball.x, ball.y, dt, TUNE.playerSprintSpeed * 0.95);
    else guidePlayer(p, p.homeX, p.homeY, dt, TUNE.playerBaseSpeed * 0.7);
  }

  // AI with the ball: dribble upfield, pass when pressed, shoot when close.
  // Either team — the human may have switched control away from the carrier.
  if (carrier && carrier !== w.controlled) {
    const goalX = carrier.team === 0 ? FIELD.x + FIELD.w : FIELD.x;
    const dGoal = dist(carrier.x, carrier.y, goalX, FIELD.cy);
    const foes = carrier.team === 0 ? awaySide(w) : homeSide(w);
    let nearestFoe = Infinity;
    for (const q of foes) nearestFoe = Math.min(nearestFoe, dist(q.x, q.y, carrier.x, carrier.y));
    if (dGoal < 300 && Math.abs(carrier.y - FIELD.cy) < 190) {
      takeShot(w, carrier);
    } else if (nearestFoe < 55) {
      playPass(w, carrier);
    } else {
      const dir = carrier.team === 0 ? 1 : -1;
      guidePlayer(carrier, carrier.x + dir * 160, FIELD.cy + (carrier.y - FIELD.cy) * 0.4, dt, TUNE.playerBaseSpeed * 0.9);
    }
  }
}

// --- human control ----------------------------------------------------------
// The controlled player: movement + stamina, Space (tap pass / hold
// through-ball), X/K (hold to charge, release to shoot), mouse click.
function driveHuman(w, input, dt) {
  const c = w.controlled;
  if (!c) return;
  const mv = input ? moveDir(input) : { x: 0, y: 0 };
  const wantSprint = input ? input.keys.has('shift') : false;
  const canSprint = c.stamina > TUNE.staminaMinSprint || (c.sprinting && c.stamina > 0);
  c.sprinting = wantSprint && canSprint && (mv.x !== 0 || mv.y !== 0);
  if (c.sprinting) c.stamina = Math.max(0, c.stamina - TUNE.staminaDrain * dt);
  else c.stamina = Math.min(TUNE.staminaMax, c.stamina + TUNE.staminaRegen * dt);
  const speed = c.sprinting ? TUNE.playerSprintSpeed : TUNE.playerBaseSpeed;
  if (mv.x !== 0 || mv.y !== 0) {
    const k = Math.min(1, dt * 10);
    c.vx = lerp(c.vx, mv.x * speed, k);
    c.vy = lerp(c.vy, mv.y * speed, k);
    c.faceX = mv.x;
    c.faceY = mv.y;
  } else {
    const k = Math.min(1, dt * 8);
    c.vx = lerp(c.vx, 0, k);
    c.vy = lerp(c.vy, 0, k);
  }

  // Pass pick: always show who a tap of Space would find.
  w.passPick = w.ball.carrier === c ? pickReceiver(w, c) : null;

  if (input && w.ball.carrier === c) {
    // Space: tap = pass, hold = through-ball.
    const spaceDown = input.keys.has('space');
    w.aimingThrough = spaceDown && w.spaceHeld >= TUNE.throughHoldSeconds * 0.5;
    if (spaceDown) w.spaceHeld += dt;
    if (w.spaceHeldPrev && !spaceDown) {
      if (w.spaceHeld >= TUNE.throughHoldSeconds) playThroughBall(w, c);
      else playPass(w, c);
      w.spaceHeld = 0;
      w.aimingThrough = false;
    }
    w.spaceHeldPrev = spaceDown;

    // X / K: hold to charge the shot, release to shoot.
    const shootDown = input.keys.has('x') || input.keys.has('k');
    if (shootDown) {
      w.chargingShot = true;
      w.shotPower = Math.min(1, w.shotPower + dt / TUNE.shootChargeSeconds);
    }
    if (w.shotHeldPrev && !shootDown && w.chargingShot) {
      takeShot(w, c, undefined, undefined, Math.max(0.15, w.shotPower));
      w.shotPower = 0;
      w.chargingShot = false;
    }
    w.shotHeldPrev = shootDown;

    // Mouse click: shoot at the point near a goal, else switch player.
    if (input.mouse.clicked) {
      const mx = input.mouse.clickX;
      const my = input.mouse.clickY;
      const dGoal = Math.min(dist(mx, my, FIELD.x, FIELD.cy), dist(mx, my, FIELD.x + FIELD.w, FIELD.cy));
      if (dGoal < 240) takeShot(w, c, mx, my, 0.7);
      else handControl(w, mx, my);
    }
    return;
  }

  w.spaceHeldPrev = false;
  w.shotHeldPrev = false;
  w.spaceHeld = 0;
  w.shotPower = 0;
  w.chargingShot = false;
  w.aimingThrough = false;
  if (input && input.mouse.clicked && w.ball.carrier === null) {
    handControl(w, input.mouse.clickX, input.mouse.clickY);
  }
}

// --- ball physics -----------------------------------------------------------

function moveBallFree(w, dt) {
  const b = w.ball;
  const push = windPush(w);
  b.vx += push.x * dt;
  b.vy += push.y * dt;
  const damp = Math.exp(-TUNE.ballFriction * dt);
  b.vx *= damp;
  b.vy *= damp;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > TUNE.ballMaxSpeed) {
    b.vx *= TUNE.ballMaxSpeed / sp;
    b.vy *= TUNE.ballMaxSpeed / sp;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Lift: gravity pulls a rising ball back to the grass.
  b.liftV -= TUNE.ballGravity * dt;
  b.lift += b.liftV * dt;
  if (b.lift <= 0) {
    b.lift = 0;
    if (b.liftV < 0) b.liftV = 0;
  }
  b.trail.push({ x: b.x, y: b.y - b.lift });
  if (b.trail.length > 16) b.trail.shift();
  if (sp < 12 && b.lift === 0) b.trail.length = 0;
}

// Ball vs pitch bounds: posts clang, walls bounce, goal mouths let it in.
function bounceBall(w) {
  const b = w.ball;
  const inMouth = b.y > GOAL_TOP + 4 && b.y < GOAL_BOT - 4;
  const nearPost = b.y > GOAL_TOP - 30 && b.y < GOAL_BOT + 30;
  if (b.x - TUNE.ballRadius < FIELD.x) {
    if (inMouth) { registerGoal(w, 1); return; } // away attacks the left goal
    b.x = FIELD.x + TUNE.ballRadius;
    b.vx = Math.abs(b.vx) * 0.55;
    if (nearPost) clangPost(w);
  }
  if (b.x + TUNE.ballRadius > FIELD.x + FIELD.w) {
    if (inMouth) { registerGoal(w, 0); return; } // home attacks the right goal
    b.x = FIELD.x + FIELD.w - TUNE.ballRadius;
    b.vx = -Math.abs(b.vx) * 0.55;
    if (nearPost) clangPost(w);
  }
  if (b.y - TUNE.ballRadius < FIELD.y) {
    b.y = FIELD.y + TUNE.ballRadius;
    b.vy = Math.abs(b.vy) * 0.55;
  }
  if (b.y + TUNE.ballRadius > FIELD.y + FIELD.h) {
    b.y = FIELD.y + FIELD.h - TUNE.ballRadius;
    b.vy = -Math.abs(b.vy) * 0.55;
  }
}

// Possession: nearest player inside the radius takes a loose ball. A
// through-ball's receiver gets priority while the ball is near the run.
function collectLooseBall(w) {
  const b = w.ball;
  if (b.carrier) return;
  if (Math.hypot(b.vx, b.vy) >= 640 || b.lift >= 30) return;
  let best = null;
  let bestD = TUNE.possessionRadius;
  for (const p of w.players) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (w.through && w.through.player) {
    const rp = w.through.player;
    if (dist(rp.x, rp.y, b.x, b.y) < TUNE.possessionRadius + 14) best = rp;
  }
  if (!best) return;
  b.carrier = best;
  best.hasBall = true;
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  w.through = null;
  if (best.team === 0) w.controlled = best;
}

// --- update -----------------------------------------------------------------

export function stepWorld(w, input, dt) {
  w.time += dt;
  // Rain always falls; lightning flickers on a slow random timer.
  for (const r of w.rain) {
    r.y += r.spd * dt;
    r.x -= r.spd * 0.22 * dt;
    if (r.y > TUNE.canvasH + 20) { r.y = -20; r.x = w.rng() * (TUNE.canvasW + 100); }
    if (r.x < -20) r.x = TUNE.canvasW + 10;
  }
  if (w.lightning > 0) w.lightning -= dt;
  else if (w.rng() < dt * 0.06) w.lightning = 0.22;
  w.crowdRush = Math.max(0, w.crowdRush - dt * 0.25);
  if (w.through) {
    w.through.t += dt;
    if (w.through.t > 1.6) w.through = null;
  }
  if (w.still) return;

  w.wind.timer -= dt;
  if (w.wind.timer <= 0) shiftGust(w);

  if (w.phase === 'title') { w.phaseClock += dt; return; }
  if (w.phase === 'fulltime') { w.phaseClock += dt; return; }

  if (w.phase === 'kickoff') {
    w.phaseClock += dt;
    if (w.phaseClock >= TUNE.kickoffPauseSeconds) { w.phase = 'play'; w.phaseClock = 0; }
    return;
  }

  if (w.phase === 'goal') {
    w.phaseClock += dt;
    if (w.announce) w.announce.t += dt;
    if (w.phaseClock >= TUNE.goalBannerSeconds) {
      w.announce = null;
      setupKickoff(w, w.scorer === 0 ? 1 : 0); // conceding team kicks off
    }
    return;
  }

  // --- play ---
  w.phaseClock += dt;
  w.clock -= dt;
  if (w.clock <= 0) {
    w.clock = 0;
    w.phase = 'fulltime';
    w.phaseClock = 0;
    return;
  }

  driveHuman(w, input, dt);
  runAI(w, dt);

  // Integrate players, keep them on the pitch.
  for (const p of w.players) {
    if (p.diveClock > 0) p.diveClock -= dt;
    const spd = Math.hypot(p.vx, p.vy);
    p.stridePhase += dt * (4 + spd / 28); // legs cycle faster when running
    p.x = clamp(p.x + p.vx * dt, FIELD.x - 6, FIELD.x + FIELD.w + 6);
    p.y = clamp(p.y + p.vy * dt, FIELD.y - 6, FIELD.y + FIELD.h + 6);
    // Players cannot run through the goal mouth frame except the keeper.
    if (!p.gk) {
      if (p.x < FIELD.x + 4 && (p.y < GOAL_TOP || p.y > GOAL_BOT)) p.x = FIELD.x + 4;
      if (p.x > FIELD.x + FIELD.w - 4 && (p.y < GOAL_TOP || p.y > GOAL_BOT)) p.x = FIELD.x + FIELD.w - 4;
    }
  }

  // Ball: carried by its carrier, or free with friction + wind + lift.
  const ball = w.ball;
  if (ball.carrier) {
    const cp = ball.carrier;
    ball.x = cp.x + cp.faceX * TUNE.dribbleOffset;
    ball.y = cp.y + cp.faceY * TUNE.dribbleOffset;
    ball.lift = 0;
    ball.liftV = 0;
    ball.vx = cp.vx;
    ball.vy = cp.vy;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
  } else {
    moveBallFree(w, dt);
  }
  bounceBall(w);
  collectLooseBall(w);
}

function clangPost(w) {
  // A post hit: the sound hook lives in main.js via w.postHits.
  w.postHits = (w.postHits || 0) + 1;
}

function registerGoal(w, scoringTeam) {
  // scoringTeam 0 = GALE scored in the right-hand goal; 1 = THUN in the left.
  w.score[scoringTeam]++;
  w.stats.goals++;
  w.scorer = scoringTeam;
  w.phase = 'goal';
  w.phaseClock = 0;
  w.announce = { text: 'GOAL!', sub: `${scoringTeam === 0 ? TUNE.teamHome.name : TUNE.teamAway.name} score — ${w.score[0]} : ${w.score[1]}`, t: 0 };
  w.crowdRush = 1;
  w.ball.vx *= 0.25;
  w.ball.vy *= 0.25;
  if (w.ball.carrier) { w.ball.carrier.hasBall = false; w.ball.carrier = null; }
  w.through = null;
  w.passPick = null;
  w.shotPower = 0;
  w.chargingShot = false;
}

// Switch human control to the home teammate nearest the clicked point.
export function handControl(w, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of homeSide(w)) {
    if (p.gk) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) w.controlled = best;
}

export function finalResult(w) {
  if (w.score[0] > w.score[1]) return 'WIN';
  if (w.score[0] < w.score[1]) return 'LOSE';
  return 'DRAW';
}

export function clockLabel(w) {
  const s = Math.max(0, Math.ceil(w.clock));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function windLabel(w) {
  const deg = ((w.wind.angle * 180) / Math.PI + 360) % 360;
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const dir = dirs[Math.round(deg / 45) % 8];
  let strength = 'LIGHT';
  if (w.wind.strength >= 0.75) strength = 'GALE';
  else if (w.wind.strength >= 0.45) strength = 'STRONG';
  return { dir, strength, angle: w.wind.angle };
}
