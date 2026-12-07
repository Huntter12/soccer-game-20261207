// STORMBREAK CUP v2 — tuning. Every number the match runs on lives here,
// so the game can be retuned without touching the simulation or the drawing.
export const CFG = {
  canvasW: 1280,
  canvasH: 720,

  // Pitch rectangle on the canvas (HUD sits above it, crowd strips top/bottom).
  pitchX: 40,
  pitchY: 96,
  pitchW: 1200,
  pitchH: 568,

  goalMouth: 150, // height of the goal mouth, centred on the pitch
  goalDepth: 26, // how deep the net sticks out past the goal line

  matchSeconds: 180, // 3:00 on the clock

  teamHome: { name: 'GALE RUNNERS', short: 'GALE', colour: '#38b6e8', trim: '#eaf7ff', kit: 'sky-blue' },
  teamAway: { name: 'THUNDERHEADS', short: 'THUN', colour: '#2b2f36', trim: '#ff8c1a', kit: 'charcoal + orange' },
  keeperColour: '#ffd34d', // goalkeepers wear bright yellow so they read instantly

  playerRadius: 15,
  playerBaseSpeed: 235, // px/s
  playerSprintSpeed: 330,
  playerAccel: 1400,
  staminaMax: 100,
  staminaDrain: 34, // per second of sprinting
  staminaRegen: 16, // per second while not sprinting
  staminaMinSprint: 12, // need this much to start a sprint

  ballRadius: 13, // v2: bigger, so the ball reads at speed on a shrunk screenshot
  ballFriction: 0.55, // exponential damping per second on a free ball
  ballMaxSpeed: 980,
  ballGravity: 520, // px/s^2 pulling a lifted ball back to the grass
  passSpeed: 560,
  throughSpeed: 640, // through-balls are hit harder, into space
  shootMinSpeed: 520, // a tapped shot
  shootMaxSpeed: 1000, // a fully charged shot
  shootChargeSeconds: 0.9, // hold X this long for full power
  throughHoldSeconds: 0.3, // hold Space at least this long for a through-ball
  possessionRadius: 26, // how close a player must be to take the ball
  dribbleOffset: 22, // ball sits this far ahead of its carrier

  aiPressRadius: 320, // opponents inside this of the carrier press
  aiReaction: 0.12, // seconds between AI steering decisions

  windChangeSeconds: 8,
  windMax: 130, // px/s^2 push on a free ball at full strength

  goalBannerSeconds: 2.6, // GOAL! banner + celebration before kickoff
  kickoffPauseSeconds: 0.9, // whistle pause after kickoff before play resumes
};

// Deterministic RNG (mulberry32) so screenshot states are reproducible.
export function makeRng(seed) {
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
