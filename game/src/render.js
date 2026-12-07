// STORMBREAK CUP v2 — painter: everything drawn on the canvas. Pitch
// markings, goals + nets, kit-figure players, big ball + trail + lift, the
// visible depth overlays (pass lane, through-ball run arrow, shot power
// meter, pressing markers), HUD (scoreboard, clock, wind, stamina), the
// crowd that erupts on a goal, rain, lightning, banners, title/full-time.
import { TUNE, clamp, lerp } from './config.js';
import { FIELD, clockLabel, finalResult, windLabel } from './world.js';
import { paintPlayer } from './players.js';

const { pitchX, pitchY, pitchW, pitchH } = TUNE;
const GOAL_TOP = FIELD.cy - TUNE.goalMouth / 2;
const GOAL_BOT = FIELD.cy + TUNE.goalMouth / 2;

export function paint(ctx, w, now) {
  paintSky(ctx, w, now);
  paintCrowd(ctx, w, now, 'top');
  paintPitch(ctx, w, now);
  paintGoals(ctx, w);
  paintOverlays(ctx, w, now); // pass lane / run arrow / press marks, under players
  paintSquad(ctx, w, now);
  paintBall(ctx, w); // ball on top so it never hides behind its carrier
  paintShotMeter(ctx, w, now);
  paintCrowd(ctx, w, now, 'bottom');
  paintRain(ctx, w, now);
  paintFlash(ctx, w);
  paintHUD(ctx, w, now);
  if (w.phase === 'title') paintTitle(ctx, w, now);
  if (w.phase === 'goal' && w.announce) paintGoalBanner(ctx, w, now);
  if (w.phase === 'fulltime') paintFullTime(ctx, w, now);
}

function paintSky(ctx, w, now) {
  const g = ctx.createLinearGradient(0, 0, 0, TUNE.canvasH);
  g.addColorStop(0, '#0b1026');
  g.addColorStop(0.55, '#101a3a');
  g.addColorStop(1, '#0a0e20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TUNE.canvasW, TUNE.canvasH);
  // Floodlight glow: four soft cones from the corners.
  for (const [fx, fy] of [[90, 26], [1190, 26], [90, 700], [1190, 700]]) {
    const rg = ctx.createRadialGradient(fx, fy, 10, fx, fy, 420);
    rg.addColorStop(0, 'rgba(255,244,200,0.16)');
    rg.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, TUNE.canvasW, TUNE.canvasH);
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
  const jump = standing ? Math.abs(Math.sin(t * 9 + i * 1.7)) * 12 * rush : 0;
  const bob = standing ? 0 : Math.sin(t * 2 + i) * 1.2;
  const yy = y - jump + bob;
  const bodyH = standing ? 15 : 8;
  ctx.fillStyle = `hsl(${hue}, 65%, ${52 + (i % 3) * 8}%)`;
  // Body.
  ctx.fillRect(x - 4.5, yy - bodyH + 4, 9, bodyH);
  // Head.
  ctx.beginPath();
  ctx.arc(x, yy - bodyH, 4.4, 0, Math.PI * 2);
  ctx.fill();
  if (standing) {
    // Raised arms.
    ctx.strokeStyle = `hsl(${hue}, 65%, ${52 + (i % 3) * 8}%)`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 4, yy - bodyH + 6);
    ctx.lineTo(x - 9, yy - bodyH - 4);
    ctx.moveTo(x + 4, yy - bodyH + 6);
    ctx.lineTo(x + 9, yy - bodyH - 4);
    ctx.stroke();
  }
}

function crowdLine(ctx, w, now, y, count, seedOff) {
  const t = now / 1000;
  // The wave: a travelling bump in excitement across the stand.
  const wave = (i) => {
    if (w.crowdRush < 0.4) return 0;
    const ph = (i / count) * Math.PI * 2 - t * 3;
    return Math.max(0, Math.sin(ph)) * 0.6;
  };
  for (let i = 0; i < count; i++) {
    const x = 24 + ((i + 0.5) / count) * (TUNE.canvasW - 48);
    const hue = (i * 137 + seedOff) % 360;
    const rush = clamp(w.crowdRush + wave(i), 0, 1);
    crowdFan(ctx, x, y, hue, rush, t, i);
  }
}

function paintCrowd(ctx, w, now, where) {
  if (where === 'top') {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 62, TUNE.canvasW, 34);
    crowdLine(ctx, w, now, 84, 72, 0);
    crowdLine(ctx, w, now, 94, 72, 40);
  } else {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 664, TUNE.canvasW, 56);
    crowdLine(ctx, w, now, 688, 72, 80);
    crowdLine(ctx, w, now, 700, 72, 120);
    // Ad boards under the bottom stand.
    ctx.fillStyle = '#0d2b4d';
    ctx.fillRect(0, 706, TUNE.canvasW, 14);
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STORMBREAK CUP  •  GALE RUNNERS vs THUNDERHEADS  •  PLAYED THROUGH THE STORM', TUNE.canvasW / 2, 716);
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
    // Penalty arc.
    ctx.beginPath();
    ctx.arc(x0 + s * 118, FIELD.cy, 62, left ? -0.9 : Math.PI - 0.9, left ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    // Corner arcs.
    for (const cy of [pitchY, pitchY + pitchH]) {
      ctx.beginPath();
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
    const gx = left ? pitchX - TUNE.goalDepth : pitchX + pitchW;
    // Net: cross-hatch.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(gx, GOAL_TOP, TUNE.goalDepth, TUNE.goalMouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + (i * TUNE.goalDepth) / 6, GOAL_TOP);
      ctx.lineTo(gx + (i * TUNE.goalDepth) / 6, GOAL_BOT);
      ctx.stroke();
    }
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, GOAL_TOP + (i * TUNE.goalMouth) / 10);
      ctx.lineTo(gx + TUNE.goalDepth, GOAL_TOP + (i * TUNE.goalMouth) / 10);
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
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PRESS', d.x, d.y - 54 + bob);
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
      ctx.arc(pick.x, pick.y, TUNE.playerRadius + 9 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PASS', pick.x, pick.y - 30);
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
    const ax = p.x + (dx / d) * 36, ay = p.y + (dy / d) * 36;
    const bx = p.x + (dx / d) * 78, by = p.y + (dy / d) * 78;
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
    ctx.lineTo(bx - (dx / d) * 16 - (dy / d) * 8, by - (dy / d) * 16 + (dx / d) * 8);
    ctx.lineTo(bx - (dx / d) * 16 + (dy / d) * 8, by - (dy / d) * 16 - (dx / d) * 8);
    ctx.closePath();
    ctx.fill();
    // Label on a dark pill so it reads on the grass.
    const label = w.aimingThrough ? 'THROUGH!' : 'RUN!';
    ctx.font = 'bold 12px sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(6,12,28,0.9)';
    roundedRect(ctx, bx - tw / 2 - 6, by - 26, tw + 12, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx, by - 13);
    ctx.restore();
  }
}

function paintSquad(ctx, w, now) {
  for (const p of w.players) {
    const team = p.team === 0 ? TUNE.teamHome : TUNE.teamAway;
    const isControlled = p === w.controlled && w.phase !== 'title';
    paintPlayer(ctx, p, team, now, isControlled);
  }
}

function paintBall(ctx, w) {
  const b = w.ball;
  // Motion trail: fading white ghosts behind the ball.
  for (let i = 0; i < b.trail.length; i++) {
    const pt = b.trail[i];
    const f = i / b.trail.length;
    ctx.fillStyle = `rgba(255,255,255,${(f * 0.5).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, TUNE.ballRadius * (0.35 + 0.65 * f), 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow stays on the grass while the ball lifts.
  const lift = b.lift || 0;
  const scale = 1 + lift / 220;
  ctx.fillStyle = `rgba(0,0,0,${(0.35 * Math.max(0.4, 1 - lift / 200)).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + TUNE.ballRadius + 3, 11, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ball: white with black pentagon patches so it reads at speed; it grows
  // slightly as it rises, so a shot visibly lifts off the grass.
  const by = b.y - lift;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(b.x, by, TUNE.ballRadius * scale, 0, Math.PI * 2);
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
  ctx.fillStyle = 'rgba(6,12,28,0.85)';
  roundedRect(ctx, bx - 3, by - 3, bw + 6, bh + 6, 5);
  ctx.fill();
  ctx.fillStyle = '#233';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = charge < 0.5 ? '#ffd34d' : charge < 0.85 ? '#ff8c1a' : '#ff5252';
  ctx.fillRect(bx, by, bw * charge, bh);
  ctx.fillStyle = `rgba(255,255,255,${pulse.toFixed(2)})`;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(charge > 0.85 ? 'POWER SHOT!' : 'SHOT', c.x, by - 8);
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
    ctx.fillRect(0, 0, TUNE.canvasW, TUNE.canvasH);
  }
}

function paintHUD(ctx, w, now) {
  // Scoreboard panel, top centre.
  const bw = 560, bh = 52, bx = (TUNE.canvasW - bw) / 2, by = 6;
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 2;
  roundedRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = TUNE.teamHome.colour;
  ctx.fillText(TUNE.teamHome.short, bx + 92, by + bh / 2);
  ctx.fillStyle = TUNE.teamAway.trim; // charcoal kit is unreadable on the dark panel; use its orange trim
  ctx.fillText(TUNE.teamAway.short, bx + bw - 92, by + bh / 2);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${w.score[0]}  –  ${w.score[1]}`, bx + bw / 2, by + bh / 2 + 1);
  // Clock chip.
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  roundedRect(ctx, bx + bw + 12, by, 92, bh, 10);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = w.clock <= 30 && w.phase === 'play' ? '#ff5252' : '#fff';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(clockLabel(w), bx + bw + 12 + 46, by + bh / 2 + 1);
  // Wind chip (left of the scoreboard).
  const wind = windLabel(w);
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  roundedRect(ctx, bx - 172, by, 160, bh, 10);
  ctx.fill();
  ctx.strokeStyle = '#9fd8ff';
  ctx.stroke();
  ctx.fillStyle = '#cfeaff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`WIND ${wind.dir} ${wind.strength}`, bx - 172 + 80, by + 18);
  paintWindArrow(ctx, bx - 172 + 80, by + 38, wind.angle, w.wind.strength);
  // Stamina bar, bottom-left (only while playing).
  if (w.phase === 'play' || w.phase === 'kickoff') {
    const p = w.controlled;
    ctx.fillStyle = 'rgba(6,12,28,0.8)';
    roundedRect(ctx, 48, 668, 220, 40, 8);
    ctx.fill();
    ctx.fillStyle = '#cfeaff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA  (Shift = sprint)', 58, 682);
    ctx.fillStyle = '#233';
    ctx.fillRect(58, 690, 200, 8);
    ctx.fillStyle = p && p.stamina < 20 ? '#ff5252' : '#37d67a';
    ctx.fillRect(58, 690, 200 * clamp((p ? p.stamina : 100) / 100, 0, 1), 8);
    ctx.textAlign = 'center';
  }
  // Controls hint, bottom-right.
  ctx.fillStyle = 'rgba(6,12,28,0.8)';
  roundedRect(ctx, TUNE.canvasW - 468, 668, 420, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#cfeaff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD move  •  Space pass (hold = through-ball)  •  Hold X = power shot', TUNE.canvasW - 258, 692);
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

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintGoalBanner(ctx, w, now) {
  const t = w.announce ? w.announce.t : 0;
  const pop = t < 0.25 ? t / 0.25 : 1;
  const cx = TUNE.canvasW / 2, cy = 300;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(6,12,28,0.85)';
  roundedRect(ctx, -260, -70, 520, 140, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', 0, -8);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(w.announce ? w.announce.sub : '', 0, 44);
  ctx.restore();
  // Confetti burst, falling over the pitch.
  for (let i = 0; i < 140; i++) {
    const seed = i * 97.3;
    const fx = (seed * 7.7) % TUNE.canvasW;
    const fy = ((seed * 3.1 + t * 260) % 420) + 120;
    ctx.fillStyle = `hsl(${Math.floor(seed) % 360}, 80%, 60%)`;
    ctx.fillRect(fx, fy, 6, 4);
  }
}

function paintTitle(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.72)';
  ctx.fillRect(0, 0, TUNE.canvasW, TUNE.canvasH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('STORMBREAK CUP', TUNE.canvasW / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('GALE RUNNERS  vs  THUNDERHEADS', TUNE.canvasW / 2, 262);
  ctx.fillStyle = '#cfeaff';
  ctx.font = '20px sans-serif';
  ctx.fillText('A night match on a floodlit clifftop pitch — played through the storm.', TUNE.canvasW / 2, 302);
  ctx.fillStyle = '#eaf7ff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('WASD / arrows — move      Space — pass (hold for a through-ball)', TUNE.canvasW / 2, 368);
  ctx.fillText('Hold X — charge a power shot      Shift — sprint      Click — shoot / switch', TUNE.canvasW / 2, 400);
  ctx.fillText('Wind gusts bend long shots. Shape the move, then pick your moment.', TUNE.canvasW / 2, 432);
  const pulse = 0.65 + Math.sin(now / 280) * 0.35;
  ctx.fillStyle = `rgba(255,211,77,${pulse.toFixed(2)})`;
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Press ENTER or CLICK to kick off  •  3:00 match', TUNE.canvasW / 2, 510);
}

function paintFullTime(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.66)';
  ctx.fillRect(0, 0, TUNE.canvasW, TUNE.canvasH);
  const cx = TUNE.canvasW / 2, cy = 330;
  ctx.fillStyle = 'rgba(6,12,28,0.94)';
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  roundedRect(ctx, cx - 330, cy - 150, 660, 300, 18);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('FULL TIME', cx, cy - 112);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(`${TUNE.teamHome.short}  ${w.score[0]} – ${w.score[1]}  ${TUNE.teamAway.short}`, cx, cy - 44);
  const result = finalResult(w);
  ctx.fillStyle = result === 'WIN' ? '#37d67a' : result === 'LOSE' ? '#ff5252' : '#ffd34d';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText(result === 'WIN' ? 'YOU WIN!' : result === 'LOSE' ? 'YOU LOSE' : 'DRAW', cx, cy + 34);
  ctx.fillStyle = '#cfeaff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Shots ${w.stats.shots}   •   Passes ${w.stats.passes}   •   Goals ${w.stats.goals}`, cx, cy + 92);
  const pulse = 0.8 + Math.sin(now / 280) * 0.2;
  ctx.fillStyle = `rgba(255,211,77,${pulse.toFixed(2)})`;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Press R to play again', cx, cy + 128);
}
