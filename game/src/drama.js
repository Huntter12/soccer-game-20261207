// STORMBREAK CUP v3 — derby drama. The match story beyond open play:
// golden-goal overtime, the penalty shootout that decides a deadlocked
// derby, the tactics switch that reshapes the team, the star striker, and
// the LAST ATTACK banner. Pure state changes; the painter reads w.shoot,
// w.tactics and w.overtime to draw them.
import { MATCH, clamp } from './config.js';

// --- tactics ---------------------------------------------------------------

// Reshape the home side around a tactics call: ATTACK pushes the outfield
// shape up the pitch, DEFEND drops it back, BALANCED holds the middle.
export function applyTactics(w, name) {
  w.tactics = name;
  const step = name === 'ATTACK' ? MATCH.tacticsShift : name === 'DEFEND' ? -MATCH.tacticsShift : 0;
  for (const p of w.players) {
    if (p.team !== 0 || p.gk) continue;
    p.homeX = clamp(p.baseX + step, 90, 1190);
  }
}

// Cycle ATTACK -> BALANCED -> DEFEND -> ATTACK.
export function cycleTactics(w) {
  const list = MATCH.tacticsList;
  const next = list[(list.indexOf(w.tactics) + 1) % list.length];
  applyTactics(w, next);
  w.announce = { text: `TACTICS: ${next}`, sub: next === 'ATTACK' ? 'Push up — chase the winner' : next === 'DEFEND' ? 'Drop back — protect the lead' : 'Hold the shape', t: 0 };
}

// --- golden goal -----------------------------------------------------------

// Regulation ended level: golden-goal overtime, 60 seconds, next goal
// wins the derby outright.
export function enterOvertime(w) {
  w.overtime = true;
  w.goldenGoal = true;
  w.clock = MATCH.overtimeSeconds;
  w.phase = 'golden';
  w.phaseClock = 0;
  w.announce = { text: 'GOLDEN GOAL', sub: 'Next goal wins the derby — 60 seconds', t: 0 };
  w.crowdRush = 0.8;
}

// --- the shootout ----------------------------------------------------------

// Three target zones across the goal mouth: left, centre, right.
export const SHOOT_ZONES = [0, 1, 2];

function zonePoint(goalX, dir, zone, field) {
  const y = zone === 0 ? field.cy - 58 : zone === 1 ? field.cy : field.cy + 58;
  return { x: goalX - dir * 4, y };
}

// Open the shootout after a goalless golden-goal period. Home kicks first
// each round; the star striker takes GALE's kicks.
export function beginShootout(w, field) {
  const homeStriker = w.players[4];
  const awayStriker = w.players[9];
  w.shoot = {
    round: 0,
    kicker: 0, // 0 = home kicks, 1 = away kicks
    tally: [0, 0],
    taken: [0, 0],
    stage: 'aim', // aim | struck | over
    aimZone: 1,
    keeperZone: 1,
    timer: 0,
    result: null, // 'GOAL' | 'SAVED' after a kick
    taker: homeStriker,
    keeper: w.players[5],
    goalX: field.x + field.w,
    dir: 1,
    winner: null,
  };
  w.phase = 'shootout';
  w.phaseClock = 0;
  w.clock = 0;
  w.crowdRush = 0.9;
  placeShootoutKick(w, field);
}

// Set the taker on the spot and the keeper on his line for the next kick.
export function placeShootoutKick(w, field) {
  const s = w.shoot;
  const homeKicking = s.kicker === 0;
  s.taker = homeKicking ? w.players[4] : w.players[9];
  s.keeper = homeKicking ? w.players[5] : w.players[0];
  s.goalX = homeKicking ? field.x + field.w : field.x;
  s.dir = homeKicking ? 1 : -1;
  const spotX = s.goalX - s.dir * 168;
  s.taker.x = spotX;
  s.taker.y = field.cy + 4;
  s.taker.vx = 0; s.taker.vy = 0;
  s.taker.faceX = s.dir; s.taker.faceY = 0;
  s.taker.hasBall = true;
  s.keeper.x = s.goalX - s.dir * 14;
  s.keeper.y = field.cy;
  s.keeper.vx = 0; s.keeper.vy = 0;
  s.keeper.diveClock = 0;
  const b = w.ball;
  b.carrier = s.taker;
  b.x = spotX + s.dir * 22;
  b.y = field.cy + 4;
  b.vx = 0; b.vy = 0;
  b.lift = 0; b.liftV = 0;
  b.trail = [];
  // Everyone else watches from the halfway line, spread out in two rows.
  let n = 0;
  for (const p of w.players) {
    if (p === s.taker || p === s.keeper) continue;
    p.x = field.cx - 260 + n * 75;
    p.y = field.cy + (n % 2 === 0 ? -170 : 170);
    p.vx = 0; p.vy = 0;
    p.faceX = s.dir; p.faceY = 0;
    n++;
  }
  s.stage = 'aim';
  s.timer = 0;
  s.result = null;
  s.aimZone = 1;
  s.keeperZone = 1;
  if (!homeKicking) s.timer = 0.9; // the away taker thinks, then shoots
  w.controlled = homeKicking ? s.taker : w.players[4];
}

// Strike the current shootout kick at `zone`. The keeper dives to a random
// zone: same zone and the shot is saved, anywhere else it is a goal.
export function strikeShootoutKick(w, zone, field) {
  const s = w.shoot;
  if (!s || s.stage !== 'aim') return;
  s.aimZone = zone;
  s.keeperZone = Math.floor(w.rng() * 3);
  const target = zonePoint(s.goalX, s.dir, zone, field);
  const dive = zonePoint(s.goalX, s.dir, s.keeperZone, field);
  const b = w.ball;
  b.carrier = null;
  s.taker.hasBall = false;
  b.x = s.taker.x + s.dir * 22;
  b.y = s.taker.y;
  const dx = target.x - b.x;
  const dy = target.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  b.vx = (dx / d) * 900;
  b.vy = (dy / d) * 900;
  b.lift = 0; b.liftV = 0;
  b.trail = [];
  s.keeper.diveClock = 0.6;
  s.keeper.x = dive.x - s.dir * 10;
  s.keeper.y = dive.y;
  s.result = s.aimZone === s.keeperZone ? 'SAVED' : 'GOAL';
  if (s.result === 'GOAL') s.tally[s.kicker]++;
  s.taken[s.kicker]++;
  s.stage = 'struck';
  s.timer = 0;
  w.stats.goals += s.result === 'GOAL' ? 1 : 0;
  if (s.result === 'GOAL') w.crowdRush = 1;
}

// Advance the shootout after a kick settles: next kicker, or a winner.
export function advanceShootout(w, field) {
  const s = w.shoot;
  if (!s) return;
  // Sudden death: once both sides have had their three, the next round is
  // won by whoever leads after the pair.
  const roundsDone = s.taken[0] + s.taken[1];
  const pairDone = s.kicker === 1;
  const minKicks = MATCH.shootoutKicks;
  let decided = false;
  if (pairDone) {
    const remaining = [minKicks - s.taken[0], minKicks - s.taken[1]];
    if (s.round >= minKicks - 1) {
      if (s.tally[0] !== s.tally[1]) decided = true;
    } else if (s.tally[0] > s.tally[1] + remaining[1] || s.tally[1] > s.tally[0] + remaining[0]) {
      decided = true;
    }
    if (decided) {
      s.winner = s.tally[0] > s.tally[1] ? 0 : 1;
      s.stage = 'over';
      w.score = [s.tally[0], s.tally[1]];
      return;
    }
  }
  if (s.kicker === 0) {
    s.kicker = 1;
  } else {
    s.kicker = 0;
    s.round++;
  }
  void roundsDone;
  placeShootoutKick(w, field);
}

// --- story clock + banners -------------------------------------------------

// The story clock: regulation runs 87:00 -> 90:00 across the three minutes,
// so the finale really is the 89th minute at 1-1.
export function storyClock(w) {
  if (w.phase === 'shootout') return 'PENS';
  if (w.overtime) {
    const s = Math.max(0, Math.ceil(w.clock));
    return `GG ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  const elapsed = MATCH.matchSeconds - Math.max(0, w.clock);
  const minutes = MATCH.minuteBase + Math.floor(elapsed / 60);
  const seconds = Math.floor(elapsed % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// True while the derby is in its final minute, in golden-goal overtime, or
// in the shootout: the strip the painter shows under the scoreboard. A set
// piece in the final minute counts too — the corner at 89:00 is the story.
export function lastAttackActive(w) {
  if (w.phase === 'shootout') return true;
  if (w.overtime) return true;
  return (w.phase === 'play' || w.phase === 'setpiece') && w.clock <= MATCH.lastAttackSeconds;
}

// The name the big goal banner shows for a scorer.
export function scorerName(p, team) {
  if (!p) return team === 0 ? 'GALE RUNNERS' : 'THUNDERHEADS';
  if (p.star) return `No. 9 "${MATCH.starName}"`;
  const club = team === 0 ? 'GALE' : 'THUN';
  return `${club} No. ${p.num}`;
}
