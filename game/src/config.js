// STORMBREAK CUP v4 — goal-moment tuning. Every number the match runs on
// lives in this one table: pitch shape, club kits, movement, ball flight,
// wind, set pieces, golden goal, the shootout, and the story clock. v4:
// faster attacking tempo (more shots, more goals), keepers a beat slower
// to react, longer goal celebrations — every frame a goal-moment. Retune
// the derby by editing this file alone; the simulation and the painter
// never hard-code a number that belongs here.
export const MATCH = {
  // Canvas and pitch. The HUD sits above the pitch, the stands above/below.
  canvasW: 1280,
  canvasH: 720,
  pitchX: 40,
  pitchY: 96,
  pitchW: 1200,
  pitchH: 568,

  goalMouth: 150, // mouth height, centred on the pitch's middle line
  goalDepth: 26, // net depth sticking out past each goal line

  matchSeconds: 180, // three minutes of regulation
  overtimeSeconds: 60, // golden-goal overtime: next goal wins the derby
  shootoutKicks: 3, // kicks each before sudden death
  lastAttackSeconds: 60, // final minute of regulation: LAST ATTACK
  minuteBase: 87, // the story clock opens at 87:00, so 89:00 is the finale

  // The two derby clubs. Keepers wear yellow on both sides so they read.
  home: { name: 'GALE RUNNERS', short: 'GALE', colour: '#38b6e8', trim: '#eaf7ff', kit: 'sky-blue' },
  away: { name: 'THUNDERHEADS', short: 'THUN', colour: '#2b2f36', trim: '#ff8c1a', kit: 'charcoal + orange' },
  keeperColour: '#ffd34d',

  // Shirt numbers, keeper first. The home striker wears 9: the star.
  homeNumbers: [1, 4, 6, 8, 9],
  awayNumbers: [1, 3, 5, 7, 11],
  starName: 'STORM GALE', // No. 9, home striker
  starChargeBoost: 1.45, // his shot charges this much faster

  // Tactics: ATTACK pushes the shape up, DEFEND drops it back.
  tacticsList: ['ATTACK', 'BALANCED', 'DEFEND'],
  tacticsShift: 95, // px the outfield shape moves per step off BALANCED

  // Players.
  playerRadius: 15,
  playerBaseSpeed: 252, // px/s on the run
  playerSprintSpeed: 352, // px/s while sprinting
  playerAccel: 1400,
  staminaMax: 100,
  staminaDrain: 34, // lost per sprinting second
  staminaRegen: 16, // regained per resting second
  staminaMinSprint: 12, // minimum stamina to start a sprint

  // The ball. Big (13) so it reads at speed on a small screenshot.
  ballRadius: 13,
  ballFriction: 0.55, // exponential damping per second on a free ball
  ballMaxSpeed: 980,
  ballGravity: 520, // px/s^2 pulling a lifted ball back to the grass
  passSpeed: 640,
  throughSpeed: 740, // through-balls are hit harder, into space
  shootMinSpeed: 560, // a tapped shot
  shootMaxSpeed: 1080, // a fully charged shot
  shootChargeSeconds: 0.9, // hold X this long for full power
  throughHoldSeconds: 0.3, // hold Space at least this long for a through-ball
  possessionRadius: 26, // how close a player must be to take a loose ball
  dribbleOffset: 22, // the ball rides this far ahead of its carrier

  // Set pieces.
  cornerSpeed: 720, // a crossed corner travels fast and flat-ish
  cornerLift: 240, // corners arc over the crowd in the box
  freeKickSpeed: 880, // a struck free kick, near full power
  freeKickLift: 200,
  foulChancePerSecond: 0.06, // a sprinting carrier may be fouled when crowded
  foulCrowdRadius: 16, // a defender this close can commit the foul
  setPieceCooldown: 10, // seconds after a set piece before another foul

  // Opponents and weather.
  aiPressRadius: 320, // defenders inside this of the carrier press
  aiReaction: 0.12, // seconds between AI steering decisions
  windChangeSeconds: 8, // a gust holds this long before it shifts
  windMax: 130, // px/s^2 push on a free ball at full strength

  // Match flow timings.
  goalBannerSeconds: 3.4, // GOAL! banner + celebration before kickoff
  goldenBannerSeconds: 4.2, // a golden goal gets a longer celebration
  keeperReactSpeed: 500, // a shot faster than this beats the keeper's dive
  kickoffPauseSeconds: 0.9, // whistle pause after kickoff before play resumes
  shootoutStrikeSeconds: 1.3, // ball flight + keeper dive before the next kick
};

// Deterministic RNG (mulberry32) so staged screenshot states reproduce.
export function seededRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
