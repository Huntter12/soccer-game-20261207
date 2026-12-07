// STORMBREAK CUP v2 — world: teams, players, ball physics (with lift for
// rising shots), goal detection, AI (pressing, marking, runs, goalkeeper
// dives), kickoff/goal/full-time state machine, wind gusts.
// Depth mechanics the renderer shows: pass target + lane, through-ball runs,
// shot-charge power, pressing defenders. Pure simulation: no canvas, no DOM.
import { CFG, clamp, dist, lerp, makeRng } from './config.js';
import { moveVector } from './input.js';

const { pitchX, pitchY, pitchW, pitchH } = CFG;
export const PITCH = { x: pitchX, y: pitchY, w: pitchW, h: pitchH, cx: pitchX + pitchW / 2, cy: pitchY + pitchH / 2 };
const GOAL_TOP = PITCH.cy - CFG.goalMouth / 2;
const GOAL_BOT = PITCH.cy + CFG.goalMouth / 2;

// Formation slots, as fractions of the pitch, for the team attacking right.
// [goalkeeper, left back, right back, midfield, striker]
const FORMATION = [
  { fx: 0.03, fy: 0.50, gk: true },
  { fx: 0.26, fy: 0.24 },
  { fx: 0.26, fy: 0.76 },
  { fx: 0.50, fy: 0.50 },
  { fx: 0.72, fy: 0.50 },
];

function makePlayer(team, idx, slot, attackRight) {
  const fx = attackRight ? slot.fx : 1 - slot.fx;
  return {
    team, idx, gk: !!slot.gk,
    homeX: PITCH.x + fx * PITCH.w,
    homeY: PITCH.y + slot.fy * PITCH.h,
    x: PITCH.x + fx * PITCH.w,
    y: PITCH.y + slot.fy * PITCH.h,
    vx: 0, vy: 0,
    faceX: attackRight ? 1 : -1, faceY: 0,
    stamina: CFG.staminaMax,
    sprinting: false,
    diveT: 0, // goalkeeper dive timer (visual + burst)
    hasBall: false,
    runPhase: Math.random() * Math.PI * 2, // leg-cycle offset for the sprite
  };
}

export function createWorld(seed = 1) {
  const rng = makeRng(seed);
  const world = {
    rng,
    phase: 'title', // title | kickoff | play | goal | fulltime
    phaseT: 0,
    clock: CFG.matchSeconds,
    score: [0, 0], // [GALE, THUN]
    kickoffTeam: 0, // who kicks off next (alternates)
    players: [],
    ball: { x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0, z: 0, vz: 0, trail: [], carrier: null, lastTouch: 0 },
    wind: { angle: rng() * Math.PI * 2, strength: 0.5, timer: CFG.windChangeSeconds },
    controlled: null, // the player the human drives (home team)
    banner: null, // { text, sub, t }
    crowdExcite: 0, // 0..1, crowd jump energy
    lightning: 0, // flash timer
    rain: [], // rain streaks {x,y,len,spd}
    goalScorer: null,
    frozen: false, // screenshot mode: render only, no simulation
    time: 0,
    stats: { shots: 0, passes: 0, goals: 0, throughBalls: 0 },
    // --- v2 visible-depth state (the renderer draws all of these) ---
    passTarget: null, // best receiver for the controlled carrier (ring + lane)
    through: null, // { tx, ty, player, t } — a through-ball in flight / being run onto
    throughAim: false, // Space is being held: show the run arrow before release
    shotCharge: 0, // 0..1 while X is held by the carrier
    shotCharging: false,
    pressers: [], // the two defenders currently pressing the carrier
    spaceHoldT: 0,
    spaceWasDown: false,
    shotWasDown: false,
  };
  for (let i = 0; i < 5; i++) world.players.push(makePlayer(0, i, FORMATION[i], true));
  for (let i = 0; i < 5; i++) world.players.push(makePlayer(1, i, FORMATION[i], false));
  for (let i = 0; i < 130; i++) {
    world.rain.push({ x: rng() * CFG.canvasW, y: rng() * CFG.canvasH, len: 10 + rng() * 14, spd: 520 + rng() * 260 });
  }
  world.controlled = world.players[4]; // home striker starts with the ball
  resetKickoff(world, 0);
  world.phase = 'title';
  return world;
}

export function homePlayers(w) { return w.players.filter((p) => p.team === 0); }
export function awayPlayers(w) { return w.players.filter((p) => p.team === 1); }

export function resetKickoff(w, team) {
  w.kickoffTeam = team;
  for (const p of w.players) {
    p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; p.hasBall = false; p.diveT = 0;
    p.stamina = Math.max(p.stamina, 55);
  }
  const kicker = w.players[team === 0 ? 4 : 9]; // striker of the kicking-off team
  w.ball.x = PITCH.cx; w.ball.y = PITCH.cy; w.ball.vx = 0; w.ball.vy = 0;
  w.ball.z = 0; w.ball.vz = 0;
  w.ball.trail = [];
  w.ball.carrier = kicker;
  w.ball.lastTouch = team;
  kicker.hasBall = true;
  kicker.x = PITCH.cx - (team === 0 ? 26 : -26);
  kicker.y = PITCH.cy;
  // The two midfielders start on the centre spot: push them off it so nobody
  // overlaps the kicker at kickoff.
  w.players[3].y = PITCH.cy + (team === 0 ? 95 : -95);
  w.players[8].y = PITCH.cy + (team === 0 ? -95 : 95);
  w.controlled = team === 0 ? kicker : w.players[4];
  w.passTarget = null;
  w.through = null;
  w.throughAim = false;
  w.shotCharge = 0;
  w.shotCharging = false;
  w.pressers = [];
  w.phase = 'kickoff';
  w.phaseT = 0;
}

export function startMatch(w) {
  w.score = [0, 0];
  w.clock = CFG.matchSeconds;
  w.stats = { shots: 0, passes: 0, goals: 0, throughBalls: 0 };
  w.banner = null;
  resetKickoff(w, 0);
}

function rollWind(w) {
  w.wind.angle = w.rng() * Math.PI * 2;
  w.wind.strength = 0.25 + w.rng() * 0.75;
  w.wind.timer = CFG.windChangeSeconds;
}

export function windVector(w) {
  return { x: Math.cos(w.wind.angle) * w.wind.strength * CFG.windMax, y: Math.sin(w.wind.angle) * w.wind.strength * CFG.windMax * 0.45 };
}

// --- ball actions ----------------------------------------------------------

// Best teammate to pass to: most aligned with where the passer faces,
// preferring closer runners and never the goalkeeper if avoidable.
export function bestReceiver(w, from) {
  let best = null, bestScore = -Infinity;
  for (const mate of w.players) {
    if (mate.team !== from.team || mate === from) continue;
    const dx = mate.x - from.x, dy = mate.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 30) continue;
    const align = (dx * from.faceX + dy * from.faceY) / (d || 1);
    const score = align * 2 - d / 500 + (mate.gk ? -1 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function passBall(w, from) {
  if (w.ball.carrier !== from) return false;
  const best = bestReceiver(w, from);
  if (!best) return false;
  kickBall(w, from, best.x, best.y, CFG.passSpeed, 0);
  w.stats.passes++;
  return true;
}

// Through-ball: hit the ball into the space AHEAD of the best receiver, so
// they run onto it instead of receiving it at their feet. The receiver
// sprints for the target point while the ball is in flight.
export function throughBall(w, from) {
  if (w.ball.carrier !== from) return false;
  const best = bestReceiver(w, from);
  if (!best) return false;
  const dir = from.team === 0 ? 1 : -1;
  const tx = clamp(best.x + dir * 110, PITCH.x + 20, PITCH.x + PITCH.w - 20);
  const ty = clamp(best.y + (best.y - PITCH.cy) * 0.15, PITCH.y + 20, PITCH.y + PITCH.h - 20);
  kickBall(w, from, tx, ty, CFG.throughSpeed, 0);
  w.through = { tx, ty, player: best, t: 0 };
  w.stats.passes++;
  w.stats.throughBalls++;
  return true;
}

export function shootBall(w, from, targetX, targetY, power = 0.7) {
  if (w.ball.carrier !== from) return false;
  // Aim at the goal the player's team attacks, with the caller's point as the
  // target when it is near that goal; otherwise aim at the goal centre.
  const goalX = from.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
  const tx = targetX !== undefined ? targetX : goalX;
  const ty = targetY !== undefined ? targetY : PITCH.cy + (w.rng() - 0.5) * CFG.goalMouth * 0.7;
  const speed = lerp(CFG.shootMinSpeed, CFG.shootMaxSpeed, clamp(power, 0, 1));
  const lift = 120 + 260 * clamp(power, 0, 1); // charged shots rise off the grass
  kickBall(w, from, tx, ty, speed, lift);
  w.stats.shots++;
  w.lastShotPower = clamp(power, 0, 1);
  return true;
}

function kickBall(w, from, tx, ty, speed, lift) {
  const dx = tx - from.x, dy = ty - from.y;
  const d = Math.hypot(dx, dy) || 1;
  from.hasBall = false;
  w.ball.carrier = null;
  w.ball.x = from.x + (dx / d) * (CFG.playerRadius + 6);
  w.ball.y = from.y + (dy / d) * (CFG.playerRadius + 6);
  w.ball.vx = (dx / d) * speed;
  w.ball.vy = (dy / d) * speed;
  w.ball.z = 0;
  w.ball.vz = lift;
  w.ball.lastTouch = from.team;
  w.ball.trail = [{ x: w.ball.x, y: w.ball.y - w.ball.z }];
}

// --- AI ---------------------------------------------------------------------

function steerPlayer(p, tx, ty, dt, speed) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const want = Math.min(speed, d * 6);
  p.vx = lerp(p.vx, (dx / d) * want, Math.min(1, dt * 8));
  p.vy = lerp(p.vy, (dy / d) * want, Math.min(1, dt * 8));
  p.faceX = dx / d; p.faceY = dy / d;
}

function aiThink(w, dt) {
  const ball = w.ball;
  const carrier = ball.carrier;
  const attackDir = (team) => (team === 0 ? 1 : -1);

  // Who is pressing the carrier? The two nearest outfield defenders — the
  // renderer marks them so the press is visible, not just felt.
  w.pressers = [];
  if (carrier) {
    const foes = w.players.filter((q) => q.team !== carrier.team && !q.gk);
    foes.sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
    w.pressers = foes.slice(0, 2);
  }

  for (const p of w.players) {
    if (p === w.controlled && p.team === 0 && w.phase === 'play') continue; // human drives this one
    if (p.hasBall) continue;

    // A through-ball is live: its receiver sprints for the target point.
    if (w.through && p === w.through.player) {
      steerPlayer(p, w.through.tx, w.through.ty, dt, CFG.playerSprintSpeed);
      continue;
    }

    if (p.gk) {
      // Goalkeeper: hold the line, shuffle with the ball, dive at close shots.
      const myGoalX = p.team === 0 ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
      const guardY = clamp(ball.y, GOAL_TOP + 18, GOAL_BOT - 18);
      const ballDist = Math.abs(ball.x - myGoalX);
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (carrier === null && ballDist < 260 && ballSpeed > 420) {
        // Dive: lunge at the ball's line.
        p.diveT = Math.max(p.diveT, 0.35);
        steerPlayer(p, ball.x, ball.y, dt, CFG.playerSprintSpeed * 1.15);
      } else {
        const push = clamp((ball.x - PITCH.cx) / PITCH.w, -1, 1) * 26 * attackDir(p.team);
        steerPlayer(p, myGoalX + push, guardY, dt, CFG.playerBaseSpeed * 0.9);
      }
      continue;
    }

    if (carrier && carrier.team === p.team) {
      // Teammate of the carrier: push up into space, stay onside of the ball.
      const ahead = carrier.x + attackDir(p.team) * 130;
      const tx = clamp(p.homeX + attackDir(p.team) * 90, PITCH.x + 30, PITCH.x + PITCH.w - 30);
      const ty = clamp(p.homeY + (ball.y - PITCH.cy) * 0.35, PITCH.y + 30, PITCH.y + PITCH.h - 30);
      steerPlayer(p, (tx + ahead) / 2, ty, dt, CFG.playerBaseSpeed * 0.85);
    } else if (carrier) {
      // Defending: the two nearest press the carrier, the rest mark / drop.
      const dCarrier = dist(p.x, p.y, carrier.x, carrier.y);
      const mates = w.players.filter((q) => q.team === p.team && !q.gk);
      const rank = mates.slice().sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y)).indexOf(p);
      if (rank < 2 && dCarrier < CFG.aiPressRadius * 1.6) {
        steerPlayer(p, carrier.x, carrier.y, dt, CFG.playerSprintSpeed * 0.92);
      } else {
        const tx = clamp(p.homeX - attackDir(p.team) * 40, PITCH.x + 30, PITCH.x + PITCH.w - 30);
        const ty = clamp(p.homeY + (ball.y - PITCH.cy) * 0.3, PITCH.y + 30, PITCH.y + PITCH.h - 30);
        steerPlayer(p, tx, ty, dt, CFG.playerBaseSpeed * 0.8);
      }
    } else {
      // Loose ball: nearest two chase it, everyone else holds shape.
      const mates = w.players.filter((q) => q.team === p.team && !q.gk);
      const rank = mates.slice().sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y)).indexOf(p);
      if (rank < 2) steerPlayer(p, ball.x, ball.y, dt, CFG.playerSprintSpeed * 0.95);
      else steerPlayer(p, p.homeX, p.homeY, dt, CFG.playerBaseSpeed * 0.7);
    }
  }

  // AI with the ball: dribble upfield, pass when pressed, shoot when close.
  // (Either team — the human may have switched control away from the carrier.)
  if (carrier && carrier !== w.controlled) {
    const goalX = carrier.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
    const dGoal = dist(carrier.x, carrier.y, goalX, PITCH.cy);
    const foes = carrier.team === 0 ? awayPlayers(w) : homePlayers(w);
    const nearestFoe = foes.reduce((m, q) => Math.min(m, dist(q.x, q.y, carrier.x, carrier.y)), Infinity);
    if (dGoal < 300 && Math.abs(carrier.y - PITCH.cy) < 190) {
      shootBall(w, carrier);
    } else if (nearestFoe < 55) {
      passBall(w, carrier);
    } else {
      const dir = carrier.team === 0 ? 1 : -1;
      steerPlayer(carrier, carrier.x + dir * 160, PITCH.cy + (carrier.y - PITCH.cy) * 0.4, dt, CFG.playerBaseSpeed * 0.9);
    }
  }
}

// --- update -----------------------------------------------------------------

export function updateWorld(w, input, dt) {
  w.time += dt;
  // Rain always falls; lightning flickers on a slow random timer.
  for (const r of w.rain) {
    r.y += r.spd * dt; r.x -= r.spd * 0.22 * dt;
    if (r.y > CFG.canvasH + 20) { r.y = -20; r.x = w.rng() * (CFG.canvasW + 100); }
    if (r.x < -20) r.x = CFG.canvasW + 10;
  }
  if (w.lightning > 0) w.lightning -= dt;
  else if (w.rng() < dt * 0.06) w.lightning = 0.22;
  w.crowdExcite = Math.max(0, w.crowdExcite - dt * 0.25);
  if (w.through) {
    w.through.t += dt;
    if (w.through.t > 1.6) w.through = null;
  }
  if (w.frozen) return;

  w.wind.timer -= dt;
  if (w.wind.timer <= 0) rollWind(w);

  if (w.phase === 'title') { w.phaseT += dt; return; }
  if (w.phase === 'fulltime') { w.phaseT += dt; return; }

  if (w.phase === 'kickoff') {
    w.phaseT += dt;
    if (w.phaseT >= CFG.kickoffPauseSeconds) { w.phase = 'play'; w.phaseT = 0; }
    return;
  }

  if (w.phase === 'goal') {
    w.phaseT += dt;
    if (w.banner) w.banner.t += dt;
    if (w.phaseT >= CFG.goalBannerSeconds) {
      w.banner = null;
      resetKickoff(w, w.goalScorer === 0 ? 1 : 0); // conceding team kicks off
    }
    return;
  }

  // --- play ---
  w.phaseT += dt;
  w.clock -= dt;
  if (w.clock <= 0) {
    w.clock = 0;
    w.phase = 'fulltime';
    w.phaseT = 0;
    return;
  }

  // Human control.
  const c = w.controlled;
  if (c) {
    const mv = input ? moveVector(input) : { x: 0, y: 0 };
    const wantSprint = input ? (input.keys.has('shift')) : false;
    const canSprint = c.stamina > CFG.staminaMinSprint || (c.sprinting && c.stamina > 0);
    c.sprinting = wantSprint && canSprint && (mv.x !== 0 || mv.y !== 0);
    if (c.sprinting) c.stamina = Math.max(0, c.stamina - CFG.staminaDrain * dt);
    else c.stamina = Math.min(CFG.staminaMax, c.stamina + CFG.staminaRegen * dt);
    const speed = c.sprinting ? CFG.playerSprintSpeed : CFG.playerBaseSpeed;
    if (mv.x !== 0 || mv.y !== 0) {
      c.vx = lerp(c.vx, mv.x * speed, Math.min(1, dt * 10));
      c.vy = lerp(c.vy, mv.y * speed, Math.min(1, dt * 10));
      c.faceX = mv.x; c.faceY = mv.y;
    } else {
      c.vx = lerp(c.vx, 0, Math.min(1, dt * 8));
      c.vy = lerp(c.vy, 0, Math.min(1, dt * 8));
    }

    // Pass target: always show who a tap of Space would find.
    w.passTarget = w.ball.carrier === c ? bestReceiver(w, c) : null;

    if (input && w.ball.carrier === c) {
      // --- Space: tap = pass, hold = through-ball ---
      const spaceDown = input.keys.has('space');
      w.throughAim = spaceDown && w.spaceHoldT >= CFG.throughHoldSeconds * 0.5;
      if (spaceDown) w.spaceHoldT += dt;
      if (w.spaceWasDown && !spaceDown) {
        if (w.spaceHoldT >= CFG.throughHoldSeconds) throughBall(w, c);
        else passBall(w, c);
        w.spaceHoldT = 0;
        w.throughAim = false;
      }
      w.spaceWasDown = spaceDown;

      // --- X / K: hold to charge the shot, release to shoot ---
      const shootDown = input.keys.has('x') || input.keys.has('k');
      if (shootDown) {
        w.shotCharging = true;
        w.shotCharge = Math.min(1, w.shotCharge + dt / CFG.shootChargeSeconds);
      }
      if (w.shotWasDown && !shootDown && w.shotCharging) {
        shootBall(w, c, undefined, undefined, Math.max(0.15, w.shotCharge));
        w.shotCharge = 0;
        w.shotCharging = false;
      }
      w.shotWasDown = shootDown;

      // --- Mouse click: shoot at the point near a goal, else switch player ---
      if (input.mouse.clicked) {
        const mx = input.mouse.clickX, my = input.mouse.clickY;
        const dGoal = Math.min(dist(mx, my, PITCH.x, PITCH.cy), dist(mx, my, PITCH.x + PITCH.w, PITCH.cy));
        if (dGoal < 240) shootBall(w, c, mx, my, 0.7);
        else switchControl(w, mx, my);
      }
    } else {
      w.spaceWasDown = false;
      w.shotWasDown = false;
      w.spaceHoldT = 0;
      w.shotCharge = 0;
      w.shotCharging = false;
      w.throughAim = false;
      if (input && input.mouse.clicked && w.ball.carrier === null) {
        switchControl(w, input.mouse.clickX, input.mouse.clickY);
      }
    }
  }

  aiThink(w, dt);

  // Integrate players, keep them on the pitch.
  for (const p of w.players) {
    if (p.diveT > 0) p.diveT -= dt;
    const spd = Math.hypot(p.vx, p.vy);
    p.runPhase += dt * (4 + spd / 28); // legs cycle faster when running
    p.x = clamp(p.x + p.vx * dt, PITCH.x - 6, PITCH.x + PITCH.w + 6);
    p.y = clamp(p.y + p.vy * dt, PITCH.y - 6, PITCH.y + PITCH.h + 6);
    // Players cannot run through the goal mouth frame except the keeper.
    if (!p.gk) {
      if (p.x < PITCH.x + 4 && (p.y < GOAL_TOP || p.y > GOAL_BOT)) p.x = PITCH.x + 4;
      if (p.x > PITCH.x + PITCH.w - 4 && (p.y < GOAL_TOP || p.y > GOAL_BOT)) p.x = PITCH.x + PITCH.w - 4;
    }
  }

  // Ball: carried, or free with friction + wind + lift.
  const ball = w.ball;
  if (ball.carrier) {
    const cp = ball.carrier;
    ball.x = cp.x + cp.faceX * CFG.dribbleOffset;
    ball.y = cp.y + cp.faceY * CFG.dribbleOffset;
    ball.z = 0; ball.vz = 0;
    ball.vx = cp.vx; ball.vy = cp.vy;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
  } else {
    const wind = windVector(w);
    ball.vx += wind.x * dt;
    ball.vy += wind.y * dt;
    const damp = Math.exp(-CFG.ballFriction * dt);
    ball.vx *= damp; ball.vy *= damp;
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > CFG.ballMaxSpeed) { ball.vx *= CFG.ballMaxSpeed / sp; ball.vy *= CFG.ballMaxSpeed / sp; }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    // Lift: gravity pulls a rising ball back to the grass.
    ball.vz -= CFG.ballGravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) { ball.z = 0; if (ball.vz < 0) ball.vz = 0; }
    ball.trail.push({ x: ball.x, y: ball.y - ball.z });
    if (ball.trail.length > 16) ball.trail.shift();
    if (sp < 12 && ball.z === 0) ball.trail.length = 0;
  }

  // Ball vs pitch bounds: posts clang, walls bounce, goal mouths let it in.
  const inMouth = ball.y > GOAL_TOP + 4 && ball.y < GOAL_BOT - 4;
  if (ball.x - CFG.ballRadius < PITCH.x) {
    if (inMouth) goalScored(w, 1); // away attacks the left goal
    else {
      ball.x = PITCH.x + CFG.ballRadius; ball.vx = Math.abs(ball.vx) * 0.55;
      if (ball.y > GOAL_TOP - 30 && ball.y < GOAL_BOT + 30) postClang(w); // rattled a post
    }
  }
  if (ball.x + CFG.ballRadius > PITCH.x + PITCH.w) {
    if (inMouth) goalScored(w, 0); // home attacks the right goal
    else {
      ball.x = PITCH.x + PITCH.w - CFG.ballRadius; ball.vx = -Math.abs(ball.vx) * 0.55;
      if (ball.y > GOAL_TOP - 30 && ball.y < GOAL_BOT + 30) postClang(w);
    }
  }
  if (ball.y - CFG.ballRadius < PITCH.y) { ball.y = PITCH.y + CFG.ballRadius; ball.vy = Math.abs(ball.vy) * 0.55; }
  if (ball.y + CFG.ballRadius > PITCH.y + PITCH.h) { ball.y = PITCH.y + PITCH.h - CFG.ballRadius; ball.vy = -Math.abs(ball.vy) * 0.55; }

  // Possession: nearest player inside the radius takes a loose ball.
  // A through-ball's receiver gets priority while the ball is near the run.
  if (!ball.carrier && Math.hypot(ball.vx, ball.vy) < 640 && ball.z < 30) {
    let best = null, bestD = CFG.possessionRadius;
    for (const p of w.players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (w.through && w.through.player && dist(w.through.player.x, w.through.player.y, ball.x, ball.y) < CFG.possessionRadius + 14) {
      best = w.through.player;
    }
    if (best) {
      ball.carrier = best;
      best.hasBall = true;
      ball.vx = 0; ball.vy = 0;
      ball.z = 0; ball.vz = 0;
      w.through = null;
      if (best.team === 0) w.controlled = best;
    }
  }
}

function postClang(w) {
  // A post hit: tiny chance the ball rattles — the renderer reads ball speed;
  // the sound hook lives in main.js via w.postHit.
  w.postHit = (w.postHit || 0) + 1;
}

function goalScored(w, scoringTeam) {
  // scoringTeam 0 = GALE scored in the right-hand goal; 1 = THUN in the left.
  w.score[scoringTeam]++;
  w.stats.goals++;
  w.goalScorer = scoringTeam;
  w.phase = 'goal';
  w.phaseT = 0;
  w.banner = { text: 'GOAL!', sub: `${scoringTeam === 0 ? CFG.teamHome.name : CFG.teamAway.name} score — ${w.score[0]} : ${w.score[1]}`, t: 0 };
  w.crowdExcite = 1;
  w.ball.vx *= 0.25; w.ball.vy *= 0.25;
  if (w.ball.carrier) { w.ball.carrier.hasBall = false; w.ball.carrier = null; }
  w.through = null;
  w.passTarget = null;
  w.shotCharge = 0;
  w.shotCharging = false;
}

// Switch human control to the home teammate nearest the clicked point.
export function switchControl(w, x, y) {
  let best = null, bestD = Infinity;
  for (const p of homePlayers(w)) {
    if (p.gk) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) w.controlled = best;
}

export function resultText(w) {
  if (w.score[0] > w.score[1]) return 'WIN';
  if (w.score[0] < w.score[1]) return 'LOSE';
  return 'DRAW';
}

export function clockText(w) {
  const s = Math.max(0, Math.ceil(w.clock));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function windText(w) {
  const deg = ((w.wind.angle * 180) / Math.PI + 360) % 360;
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const dir = dirs[Math.round(deg / 45) % 8];
  const strength = w.wind.strength < 0.45 ? 'LIGHT' : w.wind.strength < 0.75 ? 'STRONG' : 'GALE';
  return { dir, strength, angle: w.wind.angle };
}
