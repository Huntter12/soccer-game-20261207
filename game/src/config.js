// STORMBREAK CUP v2 — match tuning. One table holds every number the game
// runs on: pitch geometry, team kits, movement, ball flight, wind, timings.
// Retune the match by editing this file alone; the simulation and the
// painter never hard-code a number that belongs here.
export const TUNE = {
  // Canvas and pitch. The HUD lives above the pitch, the stands above/below.
  canvasW: 1280,
  canvasH: 720,
  pitchX: 40,
  pitchY: 96,
  pitchW: 1200,
  pitchH: 568,

  goalMouth: 150, // mouth height, centred on the pitch's middle line
  goalDepth: 26, // net depth sticking out past each goal line

  matchSeconds: 180, // three minutes on the clock

  // The two sides. Keepers wear yellow on both teams so they read instantly.
  teamHome: { name: 'GALE RUNNERS', short: 'GALE', colour: '#38b6e8', trim: '#eaf7ff', kit: 'sky-blue' },
  teamAway: { name: 'THUNDERHEADS', short: 'THUN', colour: '#2b2f36', trim: '#ff8c1a', kit: 'charcoal + orange' },
  keeperColour: '#ffd34d',

  // Players.
  playerRadius: 15,
  playerBaseSpeed: 235, // px/s on the run
  playerSprintSpeed: 330, // px/s while sprinting
  playerAccel: 1400,
  staminaMax: 100,
  staminaDrain: 34, // lost per sprinting second
  staminaRegen: 16, // regained per resting second
  staminaMinSprint: 12, // minimum stamina to start a sprint

  // The ball. v2 makes it bigger (13) so it reads at speed on a small shot.
  ballRadius: 13,
  ballFriction: 0.55, // exponential damping per second on a free ball
  ballMaxSpeed: 980,
  ballGravity: 520, // px/s^2 pulling a lifted ball back to the grass
  passSpeed: 560,
  throughSpeed: 640, // through-balls are hit harder, into space
  shootMinSpeed: 520, // a tapped shot
  shootMaxSpeed: 1000, // a fully charged shot
  shootChargeSeconds: 0.9, // hold X this long for full power
  throughHoldSeconds: 0.3, // hold Space at least this long for a through-ball
  possessionRadius: 26, // how close a player must be to take a loose ball
  dribbleOffset: 22, // the ball rides this far ahead of its carrier

  // Opponents and weather.
  aiPressRadius: 320, // defenders inside this of the carrier press
  aiReaction: 0.12, // seconds between AI steering decisions
  windChangeSeconds: 8, // a gust holds this long before it shifts
  windMax: 130, // px/s^2 push on a free ball at full strength

  // Match flow timings.
  goalBannerSeconds: 2.6, // GOAL! banner + celebration before kickoff
  kickoffPauseSeconds: 0.9, // whistle pause after kickoff before play resumes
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
