// STORMBREAK CUP v3 — painter: everything drawn on the canvas. Pitch
// markings, goals + nets, kit-figure players, big ball + trail + lift, the
// visible depth overlays (pass lane, through-ball run arrow, shot power
// meter, pressing markers), the derby layer (DERBY DAY scoreboard, tactics
// chip, LAST ATTACK strip, set-piece aim, golden-goal banner, shootout
// frame), the crowd that erupts on a goal, rain, lightning, banners,
// title/full-time.
//
// Small drawing helpers (card, text, meter) keep the HUD and the big panels
// from repeating the same fill/stroke/font setup a dozen times.
import { MATCH, clamp, lerp, dist } from './config.js';
import { FIELD, finalResult, windLabel } from './world.js';
import { storyClock, lastAttackActive, scorerName } from './drama.js';
import { paintPlayer } from './players.js';

const { pitchX, pitchY, pitchW, pitchH } = MATCH;
const GOAL_TOP = FIELD.cy - MATCH.goalMouth / 2;
const GOAL_BOT = FIELD.cy + MATCH.goalMouth / 2;

// --- tiny drawing helpers ---------------------------------------------------

function roundedPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A filled (and optionally stroked) rounded card.
function card(ctx, x, y, w, h, r, fill, stroke, lineWidth = 2) {
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

// One line of text, centred by default.
function text(ctx, str, x, y, font, color, align = 'center') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// A horizontal meter: dark track with a coloured fill.
function meter(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = '#233';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}

// --- frame ------------------------------------------------------------------

export function paint(ctx, w, now) {
  paintSky(ctx, w, now);
  paintCrowd(ctx, w, now, 'top');
  paintPitch(ctx, w, now);
  paintGoals(ctx, w);
  paintOverlays(ctx, w, now); // pass lane / run arrow / press marks, under players
  paintSquad(ctx, w, now);
  paintBall(ctx, w); // ball on top so it never hides behind its carrier
  if (w.phase === 'goal') paintGoalBurst(ctx, w, now); // starburst + rings at the net
  paintShotMeter(ctx, w, now);
  paintCrowd(ctx, w, now, 'bottom');
  paintRain(ctx, w, now);
  paintFlash(ctx, w);
  paintHUD(ctx, w, now);
  if (w.phase === 'setpiece') paintSetPiece(ctx, w, now);
  if (w.phase === 'shootout') paintShootout(ctx, w, now);
  if (w.phase === 'golden' && w.announce) paintGoldenBanner(ctx, w, now);
  if (w.phase === 'title') paintTitle(ctx, w, now);
  if (w.phase === 'goal' && w.announce) paintGoalBanner(ctx, w, now);
  if (w.phase === 'fulltime') paintFullTime(ctx, w, now);
}

function paintSky(ctx, w, now) {
  const g = ctx.createLinearGradient(0, 0, 0, MATCH.canvasH);
  g.addColorStop(0, '#0b1026');
  g.addColorStop(0.55, '#101a3a');
  g.addColorStop(1, '#0a0e20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, MATCH.canvasW, MATCH.canvasH);
  // Floodlight glow: four soft cones from the corners.
  for (const [fx, fy] of [[90, 26], [1190, 26], [90, 700], [1190, 700]]) {
    const rg = ctx.createRadialGradient(fx, fy, 10, fx, fy, 420);
    rg.addColorStop(0, 'rgba(255,244,200,0.16)');
    rg.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, MATCH.canvasW, MATCH.canvasH);
  }
  // Floodlight towers.
  ctx.fillStyle = '#1c2340';
  for (const fx of [70, 1210]) {
    ctx.fillRect(fx - 4, 8, 8, 52);
    ctx.fillStyle = '#ffe9a8';
    for (let i = 0; i < 3; i++) ctx.fillRect(fx - 16 + i * 12, 2, 9, 7);
    ctx.fillStyle = '#1c2340';
  }
}

// One crowd fan: a head + body. When the crowd is rushing the fan stands
// tall with both arms raised; otherwise they sit and bob gently.
function crowdFan(ctx, x, y, hue, rush, t, i) {
  const standing = rush > 0.15;
  // v4: a goal makes the stands leap — higher jumps, harder when rushing.
  const jump = standing ? Math.abs(Math.sin(t * 9 + i * 1.7)) * (10 + 10 * rush) : 0;
  const bob = standing ? 0 : Math.sin(t * 2 + i) * 1.2;
  const yy = y - jump + bob;
  const bodyH = standing ? 15 : 8;
  ctx.fillStyle = `hsl(${hue}, 65%, ${52 + (i % 3) * 8}%)`;
  ctx.fillRect(x - 4.5, yy - bodyH + 4, 9, bodyH); // body
  ctx.beginPath();
  ctx.arc(x, yy - bodyH, 4.4, 0, Math.PI * 2); // head
  ctx.fill();
  if (standing) {
    ctx.strokeStyle = `hsl(${hue}, 65%, ${52 + (i % 3) * 8}%)`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); // raised arms
    ctx.moveTo(x - 4, yy - bodyH + 6);
    ctx.lineTo(x - 9, yy - bodyH - 4);
    ctx.moveTo(x + 4, yy - bodyH + 6);
    ctx.lineTo(x + 9, yy - bodyH - 4);
    ctx.stroke();
  }
}

function crowdLine(ctx, w, now, y, count, seedOff) {
  const t = now / 1000;
  // The wave: a travelling bump in excitement across the stand. v4: it
  // rolls faster and higher on a goal, so the whole stand visibly surges.
  const waveAt = (i) => {
    if (w.crowdRush < 0.4) return 0;
    const ph = (i / count) * Math.PI * 2 - t * 4.5;
    return Math.max(0, Math.sin(ph)) * 0.85;
  };
  for (let i = 0; i < count; i++) {
    const x = 24 + ((i + 0.5) / count) * (MATCH.canvasW - 48);
    const hue = (i * 137 + seedOff) % 360;
    const rush = clamp(w.crowdRush + waveAt(i), 0, 1);
    crowdFan(ctx, x, y, hue, rush, t, i);
  }
}

function paintCrowd(ctx, w, now, where) {
  if (where === 'top') {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 62, MATCH.canvasW, 34);
    crowdLine(ctx, w, now, 84, 72, 0);
    crowdLine(ctx, w, now, 94, 72, 40);
  } else {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 664, MATCH.canvasW, 56);
    crowdLine(ctx, w, now, 688, 72, 80);
    crowdLine(ctx, w, now, 700, 72, 120);
    // Ad boards under the bottom stand.
    ctx.fillStyle = '#0d2b4d';
    ctx.fillRect(0, 706, MATCH.canvasW, 14);
    text(ctx, 'DERBY DAY  •  GALE RUNNERS vs THUNDERHEADS  •  STORMBREAK CUP', MATCH.canvasW / 2, 716, 'bold 11px sans-serif', '#ffd34d');
  }
}

function paintPitch(ctx, w, now) {
  // Grass with mowing stripes.
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f7a33' : '#1a6b2c';
    ctx.fillRect(pitchX + (i * pitchW) / 12, pitchY, pitchW / 12 + 1, pitchH);
  }
  // Wet sheen.
  const sheen = ctx.createLinearGradient(pitchX, pitchY, pitchX, pitchY + pitchH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(pitchX, pitchY, pitchW, pitchH);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(FIELD.cx, pitchY);
  ctx.lineTo(FIELD.cx, pitchY + pitchH);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(FIELD.cx, FIELD.cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(FIELD.cx, FIELD.cy, 4, 0, Math.PI * 2); ctx.fill();
  // Penalty boxes, six-yard boxes, penalty spots, corner arcs.
  for (const left of [true, false]) {
    const x0 = left ? pitchX : pitchX + pitchW;
    const s = left ? 1 : -1;
    ctx.strokeRect(left ? pitchX : pitchX + pitchW - 168, FIELD.cy - 148, 168, 296);
    ctx.strokeRect(left ? pitchX : pitchX + pitchW - 66, FIELD.cy - 84, 66, 168);
    ctx.beginPath(); ctx.arc(x0 + s * 118, FIELD.cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); // penalty arc
    ctx.arc(x0 + s * 118, FIELD.cy, 62, left ? -0.9 : Math.PI - 0.9, left ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    for (const cy of [pitchY, pitchY + pitchH]) {
      ctx.beginPath(); // corner arcs
      ctx.arc(x0, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Wind streaks on the grass (direction hint).
  const wind = windLabel(w);
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const bx = pitchX + 90 + ((i * 137 + Math.floor(now / 90) * 3) % (pitchW - 180));
    const by = pitchY + 60 + i * 62;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(wind.angle) * 26, by + Math.sin(wind.angle) * 12);
    ctx.stroke();
  }
  ctx.restore();
}

function paintGoals(ctx, w) {
  for (const left of [true, false]) {
    const gx = left ? pitchX - MATCH.goalDepth : pitchX + pitchW;
    // Net: cross-hatch.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(gx, GOAL_TOP, MATCH.goalDepth, MATCH.goalMouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + (i * MATCH.goalDepth) / 6, GOAL_TOP);
      ctx.lineTo(gx + (i * MATCH.goalDepth) / 6, GOAL_BOT);
      ctx.stroke();
    }
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, GOAL_TOP + (i * MATCH.goalMouth) / 10);
      ctx.lineTo(gx + MATCH.goalDepth, GOAL_TOP + (i * MATCH.goalMouth) / 10);
      ctx.stroke();
    }
    // Posts + crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(left ? pitchX : pitchX + pitchW, GOAL_TOP);
    ctx.lineTo(left ? pitchX : pitchX + pitchW, GOAL_BOT);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx, GOAL_TOP);
    ctx.lineTo(left ? pitchX : pitchX + pitchW, GOAL_TOP);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx, GOAL_BOT);
    ctx.lineTo(left ? pitchX : pitchX + pitchW, GOAL_BOT);
    ctx.stroke();
  }
}

// --- visible depth overlays -------------------------------------------------
// Everything in here is a mechanic the player can see: the pass lane to the
// chosen receiver, the through-ball run arrow, and the pressing defenders.
// Drawn under the players so the figures stay on top of the lines.
function paintOverlays(ctx, w, now) {
  const t = now / 1000;
  if (w.phase !== 'play') return;
  const carrier = w.ball.carrier;

  if (carrier) {
    // Pressing markers: red chevrons above the defenders lunging at the carrier.
    for (const d of w.pressPair) {
      const bob = Math.sin(t * 10) * 2;
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - 40 + bob);
      ctx.lineTo(d.x - 7, d.y - 50 + bob);
      ctx.lineTo(d.x + 7, d.y - 50 + bob);
      ctx.closePath();
      ctx.fill();
      text(ctx, 'PRESS', d.x, d.y - 54 + bob, 'bold 11px sans-serif', '#ff5252');
    }

    // Pass lane: dotted line from the carrier to the chosen receiver, ring on them.
    const pick = w.passPick;
    if (pick && pick !== carrier) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,211,77,0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([2, 9]);
      ctx.lineDashOffset = -t * 30; // marching ants: the lane travels
      ctx.beginPath();
      ctx.moveTo(carrier.x, carrier.y);
      ctx.lineTo(pick.x, pick.y);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pick.x, pick.y, MATCH.playerRadius + 9 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
      text(ctx, 'PASS', pick.x, pick.y - 30, 'bold 11px sans-serif', '#ffd34d');
    }
  }

  // Through-ball: while Space is held, a run arrow shows where the receiver
  // will sprint; once released, the arrow follows the live through-ball.
  // This runs even with no carrier, since the ball is in flight then.
  const pick = w.passPick;
  const runTarget = w.aimingThrough && carrier && pick
    ? { tx: clamp(pick.x + (carrier.team === 0 ? 110 : -110), FIELD.x + 20, FIELD.x + FIELD.w - 20), ty: pick.y, player: pick }
    : w.through;
  if (runTarget && runTarget.player) {
    const p = runTarget.player;
    const dx = runTarget.tx - p.x, dy = runTarget.ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    const ax = p.x + ux * 36, ay = p.y + uy * 36;
    const bx = p.x + ux * 78, by = p.y + uy * 78;
    // Yellow arrow with a dark under-stroke: green vanishes on green grass.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(6,12,28,0.9)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = '#ffd34d';
    ctx.fillStyle = '#ffd34d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - ux * 16 - uy * 8, by - uy * 16 + ux * 8);
    ctx.lineTo(bx - ux * 16 + uy * 8, by - uy * 16 - ux * 8);
    ctx.closePath();
    ctx.fill();
    // Label on a dark pill so it reads on the grass.
    const labelText = w.aimingThrough ? 'THROUGH!' : 'RUN!';
    ctx.font = 'bold 12px sans-serif';
    const tw = ctx.measureText(labelText).width;
    card(ctx, bx - tw / 2 - 6, by - 26, tw + 12, 18, 9, 'rgba(6,12,28,0.9)');
    text(ctx, labelText, bx, by - 13, 'bold 12px sans-serif', '#ffd34d');
    ctx.restore();
  }
}

function paintSquad(ctx, w, now) {
  // During a goal celebration the scorer and his nearest teammates throw
  // their arms up: the celebration reads on the pitch, not just the banner.
  const celebrating = w.phase === 'goal' || w.phase === 'golden';
  for (const p of w.players) {
    const team = p.team === 0 ? MATCH.home : MATCH.away;
    const isControlled = p === w.controlled && w.phase !== 'title';
    let cel = false;
    if (celebrating && w.scorerPlayer && p.team === w.scorer) {
      cel = p === w.scorerPlayer || dist(p.x, p.y, w.scorerPlayer.x, w.scorerPlayer.y) < 280;
    }
    paintPlayer(ctx, p, team, now, isControlled, cel);
  }
}

// The goal explosion: a starburst + expanding rings where the ball hit the
// net, so the goal itself — not just the banner — reads as an explosion.
function paintGoalBurst(ctx, w, now) {
  const b = w.ball;
  const t = Math.min(1, (w.phaseClock || 0) / 1.2);
  const cx = b.x, cy = b.y - (b.lift || 0);
  // Expanding rings, fading as they grow.
  for (let r = 0; r < 2; r++) {
    const rr = (30 + t * 150) * (r === 0 ? 1 : 0.6);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 0.9 - t * 0.9);
    ctx.strokeStyle = r === 0 ? '#ffd34d' : '#ffffff';
    ctx.lineWidth = 5 - r * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Starburst rays around the ball.
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - t);
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + t * 0.6;
    const r0 = 22 + t * 26, r1 = 44 + t * 60;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

function paintBall(ctx, w) {
  const b = w.ball;
  // Motion trail: fading white ghosts behind the ball.
  for (let i = 0; i < b.trail.length; i++) {
    const pt = b.trail[i];
    const f = i / b.trail.length;
    ctx.fillStyle = `rgba(255,255,255,${(f * 0.5).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, MATCH.ballRadius * (0.35 + 0.65 * f), 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow stays on the grass while the ball lifts.
  const lift = b.lift || 0;
  const scale = 1 + lift / 220;
  const shadowAlpha = 0.35 * Math.max(0.4, 1 - lift / 200);
  ctx.fillStyle = `rgba(0,0,0,${shadowAlpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + MATCH.ballRadius + 3, 11, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ball: white with black pentagon patches so it reads at speed; it grows
  // slightly as it rises, so a shot visibly lifts off the grass.
  const by = b.y - lift;
  const r = MATCH.ballRadius * scale;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(b.x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.beginPath(); ctx.arc(b.x, by, 3.6 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x - 5.5 * scale, by - 4.5 * scale, 2.2 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 5.5 * scale, by + 4.5 * scale, 2.2 * scale, 0, Math.PI * 2); ctx.fill();
}

// Shot power meter: a charging bar above the carrier while X is held.
function paintShotMeter(ctx, w, now) {
  if (!w.chargingShot || !w.ball.carrier) return;
  const c = w.ball.carrier;
  const charge = clamp(w.shotPower, 0, 1);
  const bw = 72, bh = 10;
  const bx = c.x - bw / 2, by = c.y - 58;
  const pulse = 0.75 + Math.sin(now / 90) * 0.25;
  card(ctx, bx - 3, by - 3, bw + 6, bh + 6, 5, 'rgba(6,12,28,0.85)');
  const meterColor = charge < 0.5 ? '#ffd34d' : charge < 0.85 ? '#ff8c1a' : '#ff5252';
  meter(ctx, bx, by, bw, bh, charge, meterColor);
  text(ctx, charge > 0.85 ? 'POWER SHOT!' : 'SHOT', c.x, by - 8, 'bold 11px sans-serif', `rgba(255,255,255,${pulse.toFixed(2)})`);
  // Aim line toward the goal the carrier attacks while charging.
  const goalX = c.team === 0 ? FIELD.x + FIELD.w : FIELD.x;
  ctx.save();
  ctx.strokeStyle = `rgba(255,82,82,${(0.35 + charge * 0.4).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(c.x, c.y);
  ctx.lineTo(lerp(c.x, goalX, 0.35), lerp(c.y, FIELD.cy, 0.35));
  ctx.stroke();
  ctx.restore();
}

// --- set pieces -------------------------------------------------------------
// The dead-ball frame: the corner arc or the wall, the aim arrow, and the
// instruction pill. Drawn over the pitch so the setup reads at a glance.
function paintSetPiece(ctx, w, now) {
  const sp = w.setPiece;
  if (!sp) return;
  const b = w.ball;
  const t = now / 1000;
  const corner = sp.kind === 'corner';
  const titleText = corner ? 'CORNER KICK' : 'FREE KICK';
  const hint = corner
    ? 'AIM WITH W/S OR CLICK  •  SPACE TO CROSS IT IN'
    : 'AIM WITH W/S OR CLICK  •  SPACE TO SHOOT';

  // Big kind label, top centre under the scoreboard + LAST ATTACK strip.
  const pulse = 0.8 + Math.sin(t * 5) * 0.2;
  card(ctx, MATCH.canvasW / 2 - 150, 132, 300, 44, 10, 'rgba(6,12,28,0.9)', '#ffd34d', 2);
  text(ctx, titleText, MATCH.canvasW / 2, 154, 'bold 26px sans-serif', `rgba(255,211,77,${pulse.toFixed(2)})`);

  // Aim arrow: ONE clean dashed line from the ball to the aim point, with
  // a single target ring. v4 declutters this: no extra arcs, no extra
  // labels — the set piece reads in one glance.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,211,77,0.95)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * 40;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  if (corner) {
    // A corner arcs: draw the flight as a quadratic curve peaking mid-way.
    const mx = (b.x + sp.aimX) / 2;
    const my = Math.min(b.y, sp.aimY) - 90;
    ctx.quadraticCurveTo(mx, my, sp.aimX, sp.aimY);
  } else {
    ctx.lineTo(sp.aimX, sp.aimY);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(sp.aimX, sp.aimY, 14 + Math.sin(t * 6) * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.arc(sp.aimX, sp.aimY, 4, 0, Math.PI * 2);
  ctx.fill();

  // Hint pill at the bottom of the pitch.
  ctx.font = 'bold 15px sans-serif';
  const tw = ctx.measureText(hint).width;
  card(ctx, MATCH.canvasW / 2 - tw / 2 - 14, 620, tw + 28, 30, 15, 'rgba(6,12,28,0.9)');
  text(ctx, hint, MATCH.canvasW / 2, 636, 'bold 15px sans-serif', '#eaf7ff');
}

// --- shootout ---------------------------------------------------------------
// The penalty frame: three target zones on the goal, the taker on the spot,
// the keeper set, and the tally board.
function paintShootout(ctx, w, now) {
  const s = w.shoot;
  if (!s) return;
  const t = now / 1000;
  // Tally board, top centre (below the LAST ATTACK strip).
  card(ctx, MATCH.canvasW / 2 - 260, 132, 520, 64, 12, 'rgba(6,12,28,0.92)', '#ffd34d', 2);
  text(ctx, 'PENALTY SHOOTOUT', MATCH.canvasW / 2, 152, 'bold 20px sans-serif', '#ffd34d');
  text(ctx, `GALE  ${s.tally[0]}  –  ${s.tally[1]}  THUN`, MATCH.canvasW / 2, 180, 'bold 26px sans-serif', '#fff');
  // Kick dots: one per kick taken.
  for (let team = 0; team < 2; team++) {
    for (let k = 0; k < s.taken[team]; k++) {
      const made = k < s.tally[team];
      const dx = MATCH.canvasW / 2 + (team === 0 ? -190 : 150) + k * 22;
      ctx.fillStyle = made ? '#37d67a' : '#ff5252';
      ctx.beginPath();
      ctx.arc(dx, 180, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The three target zones on the goal the taker is shooting at.
  const zones = [FIELD.cy - 58, FIELD.cy, FIELD.cy + 58];
  for (let z = 0; z < 3; z++) {
    const zx = s.goalX - s.dir * 4;
    const zy = zones[z];
    const chosen = s.stage === 'aim' && s.aimZone === z && s.kicker === 0;
    ctx.strokeStyle = chosen ? '#ffd34d' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = chosen ? 4 : 2;
    ctx.beginPath();
    ctx.arc(zx, zy, chosen ? 20 + Math.sin(t * 6) * 3 : 16, 0, Math.PI * 2);
    ctx.stroke();
    // Labels sit clear of the keeper: outside the ring, away from the goal.
    const lx = zx - s.dir * 30;
    text(ctx, ['LEFT', 'MIDDLE', 'RIGHT'][z], lx, zy, 'bold 12px sans-serif', chosen ? '#ffd34d' : '#fff', s.dir === 1 ? 'right' : 'left');
  }

  // Result flash after the kick.
  if (s.stage === 'struck' && s.result) {
    const flash = s.result === 'GOAL' ? '#37d67a' : '#ff5252';
    card(ctx, MATCH.canvasW / 2 - 110, 212, 220, 48, 10, 'rgba(6,12,28,0.92)', flash, 2);
    text(ctx, s.result === 'GOAL' ? 'SCORED!' : 'SAVED!', MATCH.canvasW / 2, 237, 'bold 28px sans-serif', flash);
  }

  // Instruction pill.
  const hint = s.kicker === 0
    ? (s.stage === 'aim' ? 'PICK A TARGET: A / D OR CLICK  •  SPACE TO SHOOT' : '')
    : 'THUNDERHEADS TO TAKE…';
  if (hint) {
    ctx.font = 'bold 15px sans-serif';
    const tw = ctx.measureText(hint).width;
    card(ctx, MATCH.canvasW / 2 - tw / 2 - 14, 620, tw + 28, 30, 15, 'rgba(6,12,28,0.9)');
    text(ctx, hint, MATCH.canvasW / 2, 636, 'bold 15px sans-serif', '#eaf7ff');
  }
}

function paintRain(ctx, w, now) {
  ctx.save();
  ctx.strokeStyle = 'rgba(180,210,255,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of w.rain) {
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x - 4, r.y + r.len);
  }
  ctx.stroke();
  ctx.restore();
}

function paintFlash(ctx, w) {
  if (w.lightning > 0) {
    ctx.fillStyle = `rgba(220,235,255,${(w.lightning * 1.4).toFixed(2)})`;
    ctx.fillRect(0, 0, MATCH.canvasW, MATCH.canvasH);
  }
}

function paintHUD(ctx, w, now) {
  // Scoreboard card, top centre, with the DERBY DAY tag on top and the
  // scorer-names line underneath: every goal is credited on the board.
  const bw = 700, bh = 84, bx = (MATCH.canvasW - bw) / 2, by = 4;
  const midY = by + 40;
  card(ctx, bx, by, bw, bh, 10, 'rgba(6,12,28,0.88)', '#ffd34d');
  text(ctx, '★ DERBY DAY ★', bx + bw / 2, by + 12, 'bold 10px sans-serif', '#ffd34d');
  text(ctx, MATCH.home.short, bx + 92, midY + 6, 'bold 20px sans-serif', MATCH.home.colour);
  // Charcoal kit is unreadable on the dark card; use its orange trim.
  text(ctx, MATCH.away.short, bx + bw - 92, midY + 6, 'bold 20px sans-serif', MATCH.away.trim);
  text(ctx, `${w.score[0]}  –  ${w.score[1]}`, bx + bw / 2, midY + 7, 'bold 32px sans-serif', '#fff');
  // Scorer names: "⚽ 88' No. 9 STORM GALE" — one credit per goal, in order.
  const scorers = (w.scorers || []).slice(0, 4);
  if (scorers.length) {
    const line = scorers.map((s) => `⚽ ${s.at} ${s.name}`).join('    ');
    text(ctx, line, bx + bw / 2, by + bh - 12, 'bold 12px sans-serif', '#ffd34d');
  }
  // Clock chip: the story clock (87:00 -> 90:00, GG in overtime, PENS).
  // Wide enough for "GG 0:23" in 24px monospace — a narrow chip clips it.
  const clockColor = (w.phase === 'play' && !w.overtime && w.clock <= 30) || w.overtime ? '#ff5252' : '#fff';
  card(ctx, bx + bw + 12, by, 116, bh, 10, 'rgba(6,12,28,0.88)', '#fff');
  text(ctx, storyClock(w), bx + bw + 12 + 58, midY + 1, 'bold 24px monospace', clockColor);
  // Wind chip (left of the scoreboard).
  const wind = windLabel(w);
  card(ctx, bx - 172, by, 160, bh, 10, 'rgba(6,12,28,0.88)', '#9fd8ff');
  text(ctx, `WIND ${wind.dir} ${wind.strength}`, bx - 172 + 80, by + 30, 'bold 15px sans-serif', '#cfeaff');
  paintWindArrow(ctx, bx - 172 + 80, by + 58, wind.angle, w.wind.strength);
  // LAST ATTACK strip: the final minute, golden goal, or the shootout.
  // Not over a golden-goal celebration: the derby is already won then.
  if (lastAttackActive(w) && w.phase !== 'title' && w.phase !== 'fulltime' && !(w.phase === 'goal' && w.goldenWinner !== null)) {
    const flash = 0.75 + Math.sin(now / 160) * 0.25;
    const stripText = w.phase === 'shootout' ? '⚡ PENALTIES — THE DERBY WILL BE DECIDED HERE'
      : w.overtime ? '⚡ GOLDEN GOAL — NEXT GOAL WINS THE DERBY'
      : '⚡ LAST ATTACK — 89TH MINUTE OF THE DERBY';
    ctx.font = 'bold 17px sans-serif';
    const tw = ctx.measureText(stripText).width;
    card(ctx, MATCH.canvasW / 2 - tw / 2 - 16, by + bh + 6, tw + 32, 28, 14, `rgba(120,20,20,${flash.toFixed(2)})`, '#ffd34d', 2);
    text(ctx, stripText, MATCH.canvasW / 2, by + bh + 21, 'bold 17px sans-serif', '#ffd34d');
  }
  // Stamina bar, bottom-left (only while playing).
  if (w.phase === 'play' || w.phase === 'kickoff' || w.phase === 'setpiece') {
    const p = w.controlled;
    card(ctx, 48, 668, 220, 40, 8, 'rgba(6,12,28,0.8)');
    text(ctx, 'STAMINA  (Shift = sprint)', 58, 682, 'bold 12px sans-serif', '#cfeaff', 'left');
    const staminaColor = p && p.stamina < 20 ? '#ff5252' : '#37d67a';
    meter(ctx, 58, 690, 200, 8, (p ? p.stamina : 100) / 100, staminaColor);
    // Tactics chip, next to stamina: the formation the human chose.
    card(ctx, 280, 668, 210, 40, 8, 'rgba(6,12,28,0.8)', '#9fd8ff');
    const tacticColor = w.tactics === 'ATTACK' ? '#ff8c1a' : w.tactics === 'DEFEND' ? '#9fd8ff' : '#eaf7ff';
    text(ctx, `TACTICS: ${w.tactics}  (T)`, 385, 682, 'bold 13px sans-serif', tacticColor, 'center');
    text(ctx, w.tactics === 'ATTACK' ? 'Shape pushed up' : w.tactics === 'DEFEND' ? 'Shape dropped back' : 'Balanced shape', 385, 698, '11px sans-serif', '#cfeaff', 'center');
    // Star striker tag, next to tactics.
    card(ctx, 502, 668, 220, 40, 8, 'rgba(6,12,28,0.8)', '#ffd34d');
    text(ctx, '★ No. 9 STORM GALE — faster shot', 612, 682, 'bold 12px sans-serif', '#ffd34d', 'center');
    text(ctx, 'Hold X to charge — he charges quicker', 612, 698, '11px sans-serif', '#cfeaff', 'center');
  }
  // Controls hint, bottom-right.
  card(ctx, MATCH.canvasW - 468, 668, 420, 40, 8, 'rgba(6,12,28,0.8)');
  text(ctx, 'WASD move  •  Space pass (hold = through-ball)  •  Hold X = power shot', MATCH.canvasW - 258, 692, 'bold 12px sans-serif', '#cfeaff');
}

function paintWindArrow(ctx, x, y, angle, strength) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#ffd34d';
  ctx.fillStyle = '#ffd34d';
  ctx.lineWidth = 3;
  const len = 14 + strength * 26;
  ctx.beginPath();
  ctx.moveTo(-len / 2, 0);
  ctx.lineTo(len / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(len / 2, 0);
  ctx.lineTo(len / 2 - 9, -5);
  ctx.lineTo(len / 2 - 9, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// The cinematic goal moment: a slow-mo close-up frame — big banner, the
// scorer's name, the crowd on its feet, confetti over the whole pitch.
// A golden goal gets the bigger treatment: it wins the derby.
function paintGoalBanner(ctx, w, now) {
  const t = w.announce ? w.announce.t : 0;
  const pop = t < 0.25 ? t / 0.25 : 1;
  const golden = w.goldenWinner !== null;
  const cx = MATCH.canvasW / 2, cy = 300;
  const scorer = scorerName(w.scorerPlayer, w.scorer);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  card(ctx, -280, -78, 560, 156, 16, 'rgba(6,12,28,0.88)', '#ffd34d', 3);
  text(ctx, golden ? 'GOLDEN GOAL!' : 'GOAL!', 0, -22, 'bold 64px sans-serif', '#ffd34d');
  text(ctx, scorer, 0, 28, 'bold 22px sans-serif', '#fff');
  text(ctx, w.announce ? w.announce.sub : '', 0, 56, 'bold 18px sans-serif', '#cfeaff');
  ctx.restore();
  // Confetti burst, falling over the pitch — twice as much for a golden goal.
  const pieces = golden ? 260 : 140;
  for (let i = 0; i < pieces; i++) {
    const seed = i * 97.3;
    const fx = (seed * 7.7) % MATCH.canvasW;
    const fy = ((seed * 3.1 + t * 260) % 420) + 120;
    ctx.fillStyle = `hsl(${Math.floor(seed) % 360}, 80%, 60%)`;
    ctx.fillRect(fx, fy, 6, 4);
  }
}

function paintGoldenBanner(ctx, w, now) {
  const t = w.announce ? w.announce.t : 0;
  const pop = t < 0.25 ? t / 0.25 : 1;
  const cx = MATCH.canvasW / 2, cy = 300;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  card(ctx, -300, -78, 600, 156, 16, 'rgba(6,12,28,0.88)', '#ffd34d', 3);
  text(ctx, 'GOLDEN GOAL', 0, -22, 'bold 64px sans-serif', '#ffd34d');
  text(ctx, 'Next goal wins the derby', 0, 28, 'bold 24px sans-serif', '#fff');
  text(ctx, '60 seconds of sudden death', 0, 56, 'bold 18px sans-serif', '#cfeaff');
  ctx.restore();
}

function paintTitle(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.72)';
  ctx.fillRect(0, 0, MATCH.canvasW, MATCH.canvasH);
  const cx = MATCH.canvasW / 2;
  text(ctx, 'STORMBREAK CUP', cx, 168, 'bold 84px sans-serif', '#ffd34d');
  text(ctx, '★ DERBY DAY ★', cx, 224, 'bold 26px sans-serif', '#ff8c1a');
  text(ctx, 'GALE RUNNERS  vs  THUNDERHEADS', cx, 262, 'bold 26px sans-serif', '#fff');
  text(ctx, 'A night match on a floodlit clifftop pitch — played through the storm.', cx, 300, '20px sans-serif', '#cfeaff');
  text(ctx, 'WASD / arrows — move      Space — pass (hold for a through-ball)', cx, 356, 'bold 20px sans-serif', '#eaf7ff');
  text(ctx, 'Hold X — charge a power shot      Shift — sprint      T — tactics', cx, 388, 'bold 20px sans-serif', '#eaf7ff');
  text(ctx, 'Corners and free kicks when the ball goes dead. Level at 90:00?', cx, 420, 'bold 20px sans-serif', '#eaf7ff');
  text(ctx, 'Golden goal, then penalties. No. 9 STORM GALE charges fastest.', cx, 452, 'bold 20px sans-serif', '#eaf7ff');
  const pulse = 0.65 + Math.sin(now / 280) * 0.35;
  text(ctx, 'Press ENTER or CLICK to kick off  •  3:00 match', cx, 516, 'bold 30px sans-serif', `rgba(255,211,77,${pulse.toFixed(2)})`);
}

function paintFullTime(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.66)';
  ctx.fillRect(0, 0, MATCH.canvasW, MATCH.canvasH);
  const cx = MATCH.canvasW / 2, cy = 330;
  card(ctx, cx - 330, cy - 158, 660, 316, 18, 'rgba(6,12,28,0.94)', '#ffd34d', 3);
  text(ctx, w.goldenWinner !== null ? 'GOLDEN GOAL — FULL TIME' : w.shoot ? 'FULL TIME — PENALTIES' : 'FULL TIME', cx, cy - 120, 'bold 28px sans-serif', '#ffd34d');
  text(ctx, `${MATCH.home.short}  ${w.score[0]} – ${w.score[1]}  ${MATCH.away.short}`, cx, cy - 54, 'bold 64px sans-serif', '#fff');
  const result = finalResult(w);
  const resultColor = result === 'WIN' ? '#37d67a' : result === 'LOSE' ? '#ff5252' : '#ffd34d';
  let resultText = result === 'WIN' ? 'YOU WIN!' : result === 'LOSE' ? 'YOU LOSE' : 'DRAW';
  if (w.shoot && w.shoot.winner !== null) {
    resultText = result === 'WIN' ? 'YOU WIN ON PENALTIES!' : 'YOU LOSE ON PENALTIES';
  } else if (w.goldenWinner !== null) {
    resultText = result === 'WIN' ? 'YOU WIN THE DERBY!' : 'THUNDERHEADS WIN THE DERBY';
  }
  text(ctx, resultText, cx, cy + 22, 'bold 50px sans-serif', resultColor);
  text(ctx, `Shots ${w.stats.shots}   •   Passes ${w.stats.passes}   •   Goals ${w.stats.goals}`, cx, cy + 78, '20px sans-serif', '#cfeaff');
  text(ctx, `Corners ${w.stats.corners}   •   Free kicks ${w.stats.freeKicks}   •   Fouls ${w.stats.fouls}`, cx, cy + 106, '20px sans-serif', '#cfeaff');
  const pulse = 0.8 + Math.sin(now / 280) * 0.2;
  text(ctx, 'Press R to play again', cx, cy + 140, 'bold 24px sans-serif', `rgba(255,211,77,${pulse.toFixed(2)})`);
}
