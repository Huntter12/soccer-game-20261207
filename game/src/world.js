// STORMBREAK CUP v3 — the match simulation. Teams and players, ball flight
// with lift for rising shots, goals, AI pressing/marking/runs and keeper
// dives, the kickoff/goal/full-time state machine, wind gusts — plus the
// derby drama: corners and free kicks (setpieces.js), golden-goal overtime
// and the penalty shootout (drama.js), the tactics switch, and the star
// striker. Pure simulation: no canvas, no DOM anywhere in this file.
import { MATCH, clamp, dist, lerp, seededRng } from './config.js';
import { moveDir } from './input.js';
import { startCorner, startFreeKick, nudgeAim, takeSetPiece } from './setpieces.js';
import { applyTactics, cycleTactics, enterOvertime, beginShootout, strikeShootoutKick, advanceShootout, scorerName, storyClock } from './drama.js';

const { pitchX, pitchY, pitchW, pitchH } = MATCH;
export const FIELD = { x: pitchX, y: pitchY, w: pitchW, h: pitchH, cx: pitchX + pitchW / 2, cy: pitchY + pitchH / 2 };
const GOAL_TOP = FIELD.cy - MATCH.goalMouth / 2;
const GOAL_BOT = FIELD.cy + MATCH.goalMouth / 2;

// Formation slots, as fractions of the pitch, for the team attacking right.
// Order: goalkeeper, left back, right back, midfield, striker.
const SPOTS = [
  { fx: 0.03, fy: 0.50, gk: true },
  { fx: 0.26, fy: 0.24 },
  { fx: 0.26, fy: 0.76 },
  { fx: 0.50, fy: 0.50 },
  { fx: 0.72, fy: 0.50 },
];

function newPlayer(team, idx, slot, attackRight, num) {
  const fx = attackRight ? slot.fx : 1 - slot.fx;
  const px = FIELD.x + fx * FIELD.w;
  const py = FIELD.y + slot.fy * FIELD.h;
  return {
    team, idx, num, gk: !!slot.gk,
    star: team === 0 && idx === 4, // No. 9 "STORM GALE", the derby's star
    baseX: px, baseY: py,
    homeX: px, homeY: py,
    x: px, y: py,
    vx: 0, vy: 0,
    faceX: attackRight ? 1 : -1, faceY: 0,
    stamina: MATCH.staminaMax,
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
    phase: 'title', // title | kickoff | play | setpiece | goal | golden | shootout | fulltime
    phaseClock: 0,
    clock: MATCH.matchSeconds,
    overtime: false, // golden-goal period after a level regulation
    goldenGoal: false, // the next goal wins the derby outright
    goldenWinner: null,
    score: [0, 0], // [GALE, THUN]
    nextKickoff: 0, // who kicks off next: alternates after every goal
    players: [],
    ball: { x: FIELD.cx, y: FIELD.cy, vx: 0, vy: 0, lift: 0, liftV: 0, trail: [], carrier: null, touchedBy: 0 },
    wind: { angle: rng() * Math.PI * 2, strength: 0.5, timer: MATCH.windChangeSeconds },
    controlled: null, // the player the human drives, always home team
    announce: null, // { text, sub, t }
    crowdRush: 0, // 0..1: how hard the stands are jumping
    lightning: 0, // flash timer
    rain: [], // rain streaks {x,y,len,spd}
    scorer: null,
    scorerPlayer: null,
    scorers: [], // [{ team, name, at }] — the scoreboard's scorer-names line
    lastShooter: null,
    still: false, // screenshot mode: paint only, step nothing
    time: 0,
    stats: { shots: 0, passes: 0, goals: 0, throughBalls: 0, corners: 0, freeKicks: 0, fouls: 0 },
    // --- visible-depth state: the painter draws every one of these ---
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
    // --- derby drama state (drama.js / setpieces.js own the detail) ---
    tactics: 'BALANCED', // ATTACK | BALANCED | DEFEND, T cycles it
    setPiece: null, // { kind, team, taker, aimX, aimY, wall? } while lining one up
    setPieceCooldown: 0, // seconds before another foul can be given
    shoot: null, // shootout state while phase === 'shootout'
  };
  for (let i = 0; i < 5; i++) world.players.push(newPlayer(0, i, SPOTS[i], true, MATCH.homeNumbers[i]));
  for (let i = 0; i < 5; i++) world.players.push(newPlayer(1, i, SPOTS[i], false, MATCH.awayNumbers[i]));
  for (let i = 0; i < 130; i++) {
    world.rain.push({ x: rng() * MATCH.canvasW, y: rng() * MATCH.canvasH, len: 10 + rng() * 14, spd: 520 + rng() * 260 });
  }
  world.controlled = world.players[4]; // the star striker starts with the ball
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
  const ranked = [];
  for (const p of w.players) {
    if (p.team !== team || p.gk) continue;
    ranked.push({ p, d: dist(p.x, p.y, x, y) });
  }
  ranked.sort((a, b) => a.d - b.d);
  return ranked.slice(0, n).map((e) => e.p);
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
  w.setPiece = null;
  w.phase = 'kickoff';
  w.phaseClock = 0;
}

export function beginMatch(w) {
  w.score = [0, 0];
  w.clock = MATCH.matchSeconds;
  w.overtime = false;
  w.goldenGoal = false;
  w.goldenWinner = null;
  w.shoot = null;
  w.setPiece = null;
  w.setPieceCooldown = 0;
  w.stats = { shots: 0, passes: 0, goals: 0, throughBalls: 0, corners: 0, freeKicks: 0, fouls: 0 };
  w.scorers = [];
  w.announce = null;
  applyTactics(w, 'BALANCED');
  setupKickoff(w, 0);
}

function shiftGust(w) {
  w.wind.angle = w.rng() * Math.PI * 2;
  w.wind.strength = 0.25 + w.rng() * 0.75;
  w.wind.timer = MATCH.windChangeSeconds;
}

export function windPush(w) {
  const a = w.wind.angle;
  const s = w.wind.strength * MATCH.windMax;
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
  strikeBall(w, from, best.x, best.y, MATCH.passSpeed, 0);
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
  strikeBall(w, from, tx, ty, MATCH.throughSpeed, 0);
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
  const ty = targetY !== undefined ? targetY : FIELD.cy + (w.rng() - 0.5) * MATCH.goalMouth * 0.7;
  const p = clamp(power, 0, 1);
  const speed = lerp(MATCH.shootMinSpeed, MATCH.shootMaxSpeed, p);
  const lift = 120 + 260 * p; // charged shots rise off the grass
  w.lastShooter = from;
  strikeBall(w, from, tx, ty, speed, lift);
  w.stats.shots++;
  w.lastPower = p;
  return true;
}

export function strikeBall(w, from, tx, ty, speed, lift) {
  const dx = tx - from.x;
  const dy = ty - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  from.hasBall = false;
  const b = w.ball;
  b.carrier = null;
  b.x = from.x + ux * (MATCH.playerRadius + 6);
  b.y = from.y + uy * (MATCH.playerRadius + 6);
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
function steerToward(p, tx, ty, dt, speed) {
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
      steerToward(p, w.through.tx, w.through.ty, dt, MATCH.playerSprintSpeed);
      continue;
    }

    if (p.gk) {
      // Keeper: hold the line, shuffle with the ball, dive at close shots.
      const myGoalX = p.team === 0 ? FIELD.x + 14 : FIELD.x + FIELD.w - 14;
      const guardY = clamp(ball.y, GOAL_TOP + 18, GOAL_BOT - 18);
      const ballDist = Math.abs(ball.x - myGoalX);
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (carrier === null && ballDist < 260 && ballSpeed > MATCH.keeperReactSpeed) {
        p.diveClock = Math.max(p.diveClock, 0.35); // dive: lunge at the ball's line
        steerToward(p, ball.x, ball.y, dt, MATCH.playerSprintSpeed * 1.15);
      } else {
        const push = clamp((ball.x - FIELD.cx) / FIELD.w, -1, 1) * 26 * attackDir(p.team);
        steerToward(p, myGoalX + push, guardY, dt, MATCH.playerBaseSpeed * 0.9);
      }
      continue;
    }

    if (carrier && carrier.team === p.team) {
      // Teammate of the carrier: push up into space, stay onside of the ball.
      const ahead = carrier.x + attackDir(p.team) * 130;
      const tx = clamp(p.homeX + attackDir(p.team) * 90, FIELD.x + 30, FIELD.x + FIELD.w - 30);
      const ty = clamp(p.homeY + (ball.y - FIELD.cy) * 0.35, FIELD.y + 30, FIELD.y + FIELD.h - 30);
      steerToward(p, (tx + ahead) / 2, ty, dt, MATCH.playerBaseSpeed * 0.85);
      continue;
    }

    if (carrier) {
      // Defending: the two nearest press the carrier, the rest mark / drop.
      const pressers = closestOutfield(w, p.team, carrier.x, carrier.y, 2);
      const dCarrier = dist(p.x, p.y, carrier.x, carrier.y);
      if (pressers.includes(p) && dCarrier < MATCH.aiPressRadius * 1.6) {
        steerToward(p, carrier.x, carrier.y, dt, MATCH.playerSprintSpeed * 0.92);
      } else {
        const tx = clamp(p.homeX - attackDir(p.team) * 40, FIELD.x + 30, FIELD.x + FIELD.w - 30);
        const ty = clamp(p.homeY + (ball.y - FIELD.cy) * 0.3, FIELD.y + 30, FIELD.y + FIELD.h - 30);
        steerToward(p, tx, ty, dt, MATCH.playerBaseSpeed * 0.8);
      }
      continue;
    }

    // Loose ball: nearest two chase it, everyone else holds shape.
    const chasers = closestOutfield(w, p.team, ball.x, ball.y, 2);
    if (chasers.includes(p)) steerToward(p, ball.x, ball.y, dt, MATCH.playerSprintSpeed * 0.95);
    else steerToward(p, p.homeX, p.homeY, dt, MATCH.playerBaseSpeed * 0.7);
  }

  // AI with the ball: dribble upfield, pass when pressed, shoot when close.
  // Either team — the human may have switched control away from the carrier.
  if (carrier && carrier !== w.controlled) {
    const goalX = carrier.team === 0 ? FIELD.x + FIELD.w : FIELD.x;
    const dGoal = dist(carrier.x, carrier.y, goalX, FIELD.cy);
    const foes = carrier.team === 0 ? awaySide(w) : homeSide(w);
    let nearestFoe = Infinity;
    for (const q of foes) nearestFoe = Math.min(nearestFoe, dist(q.x, q.y, carrier.x, carrier.y));
    if (dGoal < 350 && Math.abs(carrier.y - FIELD.cy) < 210) {
      takeShot(w, carrier, undefined, undefined, 0.85); // v4: shoot early, shoot hard
    } else if (nearestFoe < 55) {
      playPass(w, carrier);
    } else {
      const dir = carrier.team === 0 ? 1 : -1;
      steerToward(carrier, carrier.x + dir * 160, FIELD.cy + (carrier.y - FIELD.cy) * 0.4, dt, MATCH.playerBaseSpeed * 0.9);
    }
  }
}

// --- human control ----------------------------------------------------------
// The controlled player: movement + stamina, Space (tap pass / hold
// through-ball), X/K (hold to charge, release to shoot), mouse click, and
// T to cycle tactics. The star striker charges his shot faster.
function driveHuman(w, input, dt) {
  const c = w.controlled;
  if (!c) return;
  const mv = input ? moveDir(input) : { x: 0, y: 0 };
  const wantSprint = input ? input.keys.has('shift') : false;
  const canSprint = c.stamina > MATCH.staminaMinSprint || (c.sprinting && c.stamina > 0);
  c.sprinting = wantSprint && canSprint && (mv.x !== 0 || mv.y !== 0);
  if (c.sprinting) c.stamina = Math.max(0, c.stamina - MATCH.staminaDrain * dt);
  else c.stamina = Math.min(MATCH.staminaMax, c.stamina + MATCH.staminaRegen * dt);
  const speed = c.sprinting ? MATCH.playerSprintSpeed : MATCH.playerBaseSpeed;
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
    w.aimingThrough = spaceDown && w.spaceHeld >= MATCH.throughHoldSeconds * 0.5;
    if (spaceDown) w.spaceHeld += dt;
    if (w.spaceHeldPrev && !spaceDown) {
      if (w.spaceHeld >= MATCH.throughHoldSeconds) playThroughBall(w, c);
      else playPass(w, c);
      w.spaceHeld = 0;
      w.aimingThrough = false;
    }
    w.spaceHeldPrev = spaceDown;

    // X / K: hold to charge the shot, release to shoot. The star striker
    // (No. 9) charges faster — his signature trait.
    const shootDown = input.keys.has('x') || input.keys.has('k');
    const chargeRate = c.star ? MATCH.starChargeBoost : 1;
    if (shootDown) {
      w.chargingShot = true;
      w.shotPower = Math.min(1, w.shotPower + (dt / MATCH.shootChargeSeconds) * chargeRate);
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
  const damp = Math.exp(-MATCH.ballFriction * dt);
  b.vx *= damp;
  b.vy *= damp;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MATCH.ballMaxSpeed) {
    b.vx *= MATCH.ballMaxSpeed / sp;
    b.vy *= MATCH.ballMaxSpeed / sp;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Lift: gravity pulls a rising ball back to the grass.
  b.liftV -= MATCH.ballGravity * dt;
  b.lift += b.liftV * dt;
  if (b.lift <= 0) {
    b.lift = 0;
    if (b.liftV < 0) b.liftV = 0;
  }
  b.trail.push({ x: b.x, y: b.y - b.lift });
  if (b.trail.length > 16) b.trail.shift();
  if (sp < 12 && b.lift === 0) b.trail.length = 0;
}

// Ball vs pitch bounds: posts clang, touchlines bounce, goal mouths let it
// in — and a ball that beats the goal line outside the mouth is a corner
// for the team attacking that goal.
function bounceBall(w) {
  const b = w.ball;
  const inMouth = b.y > GOAL_TOP + 4 && b.y < GOAL_BOT - 4;
  const hitPost = (b.y > GOAL_TOP - 16 && b.y <= GOAL_TOP + 4) || (b.y >= GOAL_BOT - 4 && b.y < GOAL_BOT + 16);
  if (b.x - MATCH.ballRadius < FIELD.x) {
    if (inMouth) { registerGoal(w, 1); return; } // away attacks the left goal
    if (hitPost) {
      b.x = FIELD.x + MATCH.ballRadius;
      b.vx = Math.abs(b.vx) * 0.55;
      clangPost(w);
      return;
    }
    startCorner(w, 1, FIELD);
    return;
  }
  if (b.x + MATCH.ballRadius > FIELD.x + FIELD.w) {
    if (inMouth) { registerGoal(w, 0); return; } // home attacks the right goal
    if (hitPost) {
      b.x = FIELD.x + FIELD.w - MATCH.ballRadius;
      b.vx = -Math.abs(b.vx) * 0.55;
      clangPost(w);
      return;
    }
    startCorner(w, 0, FIELD);
    return;
  }
  if (b.y - MATCH.ballRadius < FIELD.y) {
    b.y = FIELD.y + MATCH.ballRadius;
    b.vy = Math.abs(b.vy) * 0.55;
  }
  if (b.y + MATCH.ballRadius > FIELD.y + FIELD.h) {
    b.y = FIELD.y + FIELD.h - MATCH.ballRadius;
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
  let bestD = MATCH.possessionRadius;
  for (const p of w.players) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (w.through && w.through.player) {
    const rp = w.through.player;
    if (dist(rp.x, rp.y, b.x, b.y) < MATCH.possessionRadius + 14) best = rp;
  }
  if (!best) return;
  b.carrier = best;
  best.hasBall = true;
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  w.through = null;
  if (best.team === 0) w.controlled = best;
}

// A foul: a defender crowding a sprinting carrier can bring him down.
// The carrier's team gets a free kick at the spot.
function watchFouls(w, dt) {
  if (w.setPieceCooldown > 0) return;
  const carrier = w.ball.carrier;
  if (!carrier || !carrier.sprinting) return;
  const foes = carrier.team === 0 ? awaySide(w) : homeSide(w);
  let crowded = false;
  for (const q of foes) {
    if (!q.gk && dist(q.x, q.y, carrier.x, carrier.y) < MATCH.foulCrowdRadius) { crowded = true; break; }
  }
  if (crowded && w.rng() < MATCH.foulChancePerSecond * dt) {
    w.stats.fouls++;
    startFreeKick(w, carrier.team, carrier.x, carrier.y, FIELD);
  }
}

// --- update -----------------------------------------------------------------

export function stepWorld(w, input, dt) {
  w.time += dt;
  // Rain always falls; lightning flickers on a slow random timer.
  for (const r of w.rain) {
    r.y += r.spd * dt;
    r.x -= r.spd * 0.22 * dt;
    if (r.y > MATCH.canvasH + 20) { r.y = -20; r.x = w.rng() * (MATCH.canvasW + 100); }
    if (r.x < -20) r.x = MATCH.canvasW + 10;
  }
  if (w.lightning > 0) w.lightning -= dt;
  else if (w.rng() < dt * 0.06) w.lightning = 0.22;
  w.crowdRush = Math.max(0, w.crowdRush - dt * 0.25);
  if (w.through) {
    w.through.t += dt;
    if (w.through.t > 1.6) w.through = null;
  }
  if (w.setPieceCooldown > 0) w.setPieceCooldown -= dt;
  if (w.announce) w.announce.t += dt;
  if (w.still) return;

  // T cycles tactics in any phase where the match is live and no banner
  // owns the announce slot (never during a goal celebration).
  if (input && input.pressed.has('t') && (w.phase === 'play' || w.phase === 'kickoff' || w.phase === 'setpiece')) {
    cycleTactics(w);
  }

  w.wind.timer -= dt;
  if (w.wind.timer <= 0) shiftGust(w);

  if (w.phase === 'title') { w.phaseClock += dt; return; }
  if (w.phase === 'fulltime') { w.phaseClock += dt; return; }

  if (w.phase === 'kickoff') {
    w.phaseClock += dt;
    if (w.phaseClock >= MATCH.kickoffPauseSeconds) { w.phase = 'play'; w.phaseClock = 0; }
    return;
  }

  // Golden-goal banner: the crowd holds its breath, then play resumes.
  if (w.phase === 'golden') {
    w.phaseClock += dt;
    if (w.phaseClock >= 2.2) {
      setupKickoff(w, w.nextKickoff);
      w.phaseClock = 0;
    }
    return;
  }

  // Set piece: aim with W/S or the mouse, Space to deliver. The away side
  // takes theirs quickly; a home taker who waits too long is hurried along.
  if (w.phase === 'setpiece') {
    w.phaseClock += dt;
    const sp = w.setPiece;
    if (!sp) { w.phase = 'play'; return; }
    if (sp.team === 0) {
      if (input) nudgeAim(w, input.keys, dt, FIELD);
      if (input && input.mouse.clicked) {
        sp.aimX = clamp(input.mouse.clickX, FIELD.x - 10, FIELD.x + FIELD.w + 10);
        sp.aimY = clamp(input.mouse.clickY, FIELD.y + 10, FIELD.y + FIELD.h - 10);
      }
      const deliver = (input && input.pressed.has('space')) || (input && input.pressed.has('x')) || w.phaseClock > 10;
      if (deliver) takeSetPiece(w, strikeBall, FIELD);
    } else if (w.phaseClock > 1.1) {
      sp.aimX = FIELD.x + (sp.team === 0 ? FIELD.w - 130 : 130);
      sp.aimY = FIELD.cy + (w.rng() - 0.5) * 120;
      takeSetPiece(w, strikeBall, FIELD);
    }
    return;
  }

  // Shootout: pick a zone and shoot, or watch the away taker think.
  if (w.phase === 'shootout') {
    w.phaseClock += dt;
    const s = w.shoot;
    if (!s) { w.phase = 'fulltime'; return; }
    if (s.stage === 'over') {
      w.phase = 'fulltime';
      w.phaseClock = 0;
      return;
    }
    if (s.stage === 'aim') {
      if (s.kicker === 0) {
        if (input && input.pressed.has('a') || input && input.pressed.has('arrowleft')) s.aimZone = Math.max(0, s.aimZone - 1);
        if (input && input.pressed.has('d') || input && input.pressed.has('arrowright')) s.aimZone = Math.min(2, s.aimZone + 1);
        if (input && input.mouse.clicked) {
          const my = input.mouse.clickY;
          s.aimZone = my < FIELD.cy - 30 ? 0 : my > FIELD.cy + 30 ? 2 : 1;
        }
        if (input && (input.pressed.has('space') || input.pressed.has('x'))) {
          strikeShootoutKick(w, s.aimZone, FIELD);
        }
      } else {
        s.timer -= dt;
        if (s.timer <= 0) strikeShootoutKick(w, Math.floor(w.rng() * 3), FIELD);
      }
    } else if (s.stage === 'struck') {
      s.timer += dt;
      // The ball flies toward its zone while the keeper dives.
      const b = w.ball;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (s.timer >= MATCH.shootoutStrikeSeconds) advanceShootout(w, FIELD);
    }
    return;
  }

  if (w.phase === 'goal') {
    w.phaseClock += dt;
    const bannerFor = w.goldenWinner !== null ? MATCH.goldenBannerSeconds : MATCH.goalBannerSeconds;
    if (w.phaseClock >= bannerFor) {
      w.announce = null;
      if (w.goldenWinner !== null) {
        w.phase = 'fulltime';
        w.phaseClock = 0;
      } else {
        setupKickoff(w, w.scorer === 0 ? 1 : 0); // conceding team kicks off
      }
    }
    return;
  }

  // --- play ---
  w.phaseClock += dt;
  w.clock -= dt;
  if (w.clock <= 0) {
    w.clock = 0;
    if (w.score[0] === w.score[1]) {
      if (w.overtime) beginShootout(w, FIELD);
      else enterOvertime(w);
    } else {
      w.phase = 'fulltime';
      w.phaseClock = 0;
    }
    return;
  }

  driveHuman(w, input, dt);
  if (w.phase !== 'play') return; // a foul or set piece may have interrupted
  runAI(w, dt);
  watchFouls(w, dt);
  if (w.phase !== 'play') return;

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
    ball.x = cp.x + cp.faceX * MATCH.dribbleOffset;
    ball.y = cp.y + cp.faceY * MATCH.dribbleOffset;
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
  if (w.phase === 'play') collectLooseBall(w);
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
  const shooter = w.lastShooter && w.lastShooter.team === scoringTeam ? w.lastShooter : null;
  w.scorerPlayer = shooter;
  // The scoreboard remembers every goal: name + story-clock minute.
  w.scorers.push({ team: scoringTeam, name: scorerName(shooter, scoringTeam), at: storyClock(w) });
  w.phase = 'goal';
  w.phaseClock = 0;
  if (w.goldenGoal) {
    w.goldenWinner = scoringTeam;
    w.announce = { text: 'GOLDEN GOAL!', sub: `${scoringTeam === 0 ? MATCH.home.name : MATCH.away.name} win the derby — ${w.score[0]} : ${w.score[1]}`, t: 0 };
  } else {
    w.announce = { text: 'GOAL!', sub: `${scoringTeam === 0 ? MATCH.home.name : MATCH.away.name} score — ${w.score[0]} : ${w.score[1]}`, t: 0 };
  }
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
  if (w.shoot && w.shoot.winner !== null && w.shoot.winner !== undefined) {
    return w.shoot.winner === 0 ? 'WIN' : 'LOSE';
  }
  if (w.score[0] > w.score[1]) return 'WIN';
  if (w.score[0] < w.score[1]) return 'LOSE';
  return 'DRAW';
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
