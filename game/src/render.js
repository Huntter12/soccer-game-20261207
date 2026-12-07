// STORMBREAK CUP — renderer: everything drawn on the canvas. Pitch markings,
// goals + nets, players, ball + trail, HUD (scoreboard, clock, wind, stamina),
// crowd, rain, lightning, banners, title / full-time panels.
import { CFG, clamp, lerp } from './config.js';
import { PITCH, clockText, resultText, windText } from './world.js';

const { pitchX, pitchY, pitchW, pitchH } = CFG;
const GOAL_TOP = PITCH.cy - CFG.goalMouth / 2;
const GOAL_BOT = PITCH.cy + CFG.goalMouth / 2;

export function render(ctx, w, now) {
  drawSky(ctx, w, now);
  drawCrowd(ctx, w, now, 'top');
  drawPitch(ctx, w, now);
  drawGoals(ctx, w);
  drawPlayers(ctx, w, now);
  drawBall(ctx, w); // ball on top so it never hides behind its carrier
  drawCrowd(ctx, w, now, 'bottom');
  drawRain(ctx, w, now);
  drawLightning(ctx, w);
  drawHUD(ctx, w, now);
  if (w.phase === 'title') drawTitle(ctx, w, now);
  if (w.phase === 'goal' && w.banner) drawGoalBanner(ctx, w, now);
  if (w.phase === 'fulltime') drawFullTime(ctx, w, now);
}

function drawSky(ctx, w, now) {
  const g = ctx.createLinearGradient(0, 0, 0, CFG.canvasH);
  g.addColorStop(0, '#0b1026');
  g.addColorStop(0.55, '#101a3a');
  g.addColorStop(1, '#0a0e20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
  // Floodlight glow: four soft cones from the corners.
  for (const [fx, fy] of [[90, 26], [1190, 26], [90, 700], [1190, 700]]) {
    const rg = ctx.createRadialGradient(fx, fy, 10, fx, fy, 420);
    rg.addColorStop(0, 'rgba(255,244,200,0.16)');
    rg.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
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

function crowdRow(ctx, w, now, y, count, seedOff) {
  const t = now / 1000;
  for (let i = 0; i < count; i++) {
    const x = 24 + ((i + 0.5) / count) * (CFG.canvasW - 48);
    const hue = (i * 137 + seedOff) % 360;
    const jump = w.crowdExcite > 0.15 ? Math.abs(Math.sin(t * 9 + i * 1.7)) * 10 * w.crowdExcite : 0;
    const bob = Math.sin(t * 2 + i) * 1.2;
    ctx.fillStyle = `hsl(${hue}, 65%, ${52 + (i % 3) * 8}%)`;
    ctx.beginPath();
    ctx.arc(x, y - jump + bob, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x - 4.2, y + 2 - jump + bob, 8.4, 5);
  }
}

function drawCrowd(ctx, w, now, where) {
  if (where === 'top') {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 62, CFG.canvasW, 34);
    crowdRow(ctx, w, now, 82, 72, 0);
    crowdRow(ctx, w, now, 92, 72, 40);
  } else {
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 664, CFG.canvasW, 56);
    crowdRow(ctx, w, now, 686, 72, 80);
    crowdRow(ctx, w, now, 698, 72, 120);
    // Ad boards under the bottom stand.
    ctx.fillStyle = '#0d2b4d';
    ctx.fillRect(0, 706, CFG.canvasW, 14);
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STORMBREAK CUP  •  GALE RUNNERS vs THUNDERHEADS  •  PLAYED THROUGH THE STORM', CFG.canvasW / 2, 716);
  }
}

function drawPitch(ctx, w, now) {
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
  ctx.moveTo(PITCH.cx, pitchY);
  ctx.lineTo(PITCH.cx, pitchY + pitchH);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(PITCH.cx, PITCH.cy, 4, 0, Math.PI * 2); ctx.fill();
  // Penalty boxes, six-yard boxes, penalty spots, corner arcs.
  for (const left of [true, false]) {
    const x0 = left ? pitchX : pitchX + pitchW;
    const s = left ? 1 : -1;
    ctx.strokeRect(left ? pitchX : pitchX + pitchW - 168, PITCH.cy - 148, 168, 296);
    ctx.strokeRect(left ? pitchX : pitchX + pitchW - 66, PITCH.cy - 84, 66, 168);
    ctx.beginPath(); ctx.arc(x0 + s * 118, PITCH.cy, 4, 0, Math.PI * 2); ctx.fill();
    // Penalty arc.
    ctx.beginPath();
    ctx.arc(x0 + s * 118, PITCH.cy, 62, left ? -0.9 : Math.PI - 0.9, left ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    // Corner arcs.
    for (const cy of [pitchY, pitchY + pitchH]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Wind streaks on the grass (direction hint).
  const wind = windText(w);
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

function drawGoals(ctx, w) {
  for (const left of [true, false]) {
    const gx = left ? pitchX - CFG.goalDepth : pitchX + pitchW;
    // Net: cross-hatch.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(gx, GOAL_TOP, CFG.goalDepth, CFG.goalMouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + (i * CFG.goalDepth) / 6, GOAL_TOP);
      ctx.lineTo(gx + (i * CFG.goalDepth) / 6, GOAL_BOT);
      ctx.stroke();
    }
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, GOAL_TOP + (i * CFG.goalMouth) / 10);
      ctx.lineTo(gx + CFG.goalDepth, GOAL_TOP + (i * CFG.goalMouth) / 10);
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

function drawPlayers(ctx, w, now) {
  const t = now / 1000;
  for (const p of w.players) {
    const team = p.team === 0 ? CFG.teamHome : CFG.teamAway;
    const isControlled = p === w.controlled && w.phase !== 'title';
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + CFG.playerRadius * 0.9, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Control ring + facing tick.
    if (isControlled) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CFG.playerRadius + 7 + Math.sin(t * 6) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - CFG.playerRadius - 16);
      ctx.lineTo(p.x - 6, p.y - CFG.playerRadius - 26);
      ctx.lineTo(p.x + 6, p.y - CFG.playerRadius - 26);
      ctx.closePath();
      ctx.fill();
    }
    // Dive: goalkeeper stretches sideways.
    const stretch = p.diveT > 0 ? 1.5 : 1;
    // Body.
    ctx.fillStyle = team.colour;
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, CFG.playerRadius * stretch, CFG.playerRadius / stretch, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Kit number.
    ctx.fillStyle = p.team === 0 ? '#06283a' : '#ffd9a8';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.idx + 1), p.x, p.y + 0.5);
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.faceX * (CFG.playerRadius + 5), p.y + p.faceY * (CFG.playerRadius + 5));
    ctx.stroke();
    // Stamina arc over the controlled player when sprinting low.
    if (isControlled && p.stamina < 45) {
      ctx.strokeStyle = p.stamina < 20 ? '#ff5252' : '#ffd34d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CFG.playerRadius + 12, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.stamina) / 100);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, w) {
  const b = w.ball;
  // Motion trail.
  for (let i = 0; i < b.trail.length; i++) {
    const pt = b.trail[i];
    const a = (i / b.trail.length) * 0.45;
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, CFG.ballRadius * (0.4 + 0.6 * (i / b.trail.length)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + CFG.ballRadius + 3, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ball: white with black pentagon patches so it reads at speed.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(b.x, b.y, CFG.ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.beginPath(); ctx.arc(b.x, b.y, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x - 5, b.y - 4, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 5, b.y + 4, 2, 0, Math.PI * 2); ctx.fill();
}

function drawRain(ctx, w, now) {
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

function drawLightning(ctx, w) {
  if (w.lightning > 0) {
    ctx.fillStyle = `rgba(220,235,255,${(w.lightning * 1.4).toFixed(2)})`;
    ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
  }
}

function drawHUD(ctx, w, now) {
  // Scoreboard panel, top centre.
  const bw = 560, bh = 52, bx = (CFG.canvasW - bw) / 2, by = 6;
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = CFG.teamHome.colour;
  ctx.fillText(CFG.teamHome.short, bx + 92, by + bh / 2);
  ctx.fillStyle = CFG.teamAway.trim; // charcoal kit is unreadable on the dark panel; use its orange trim
  ctx.fillText(CFG.teamAway.short, bx + bw - 92, by + bh / 2);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${w.score[0]}  –  ${w.score[1]}`, bx + bw / 2, by + bh / 2 + 1);
  // Clock chip.
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  roundRect(ctx, bx + bw + 12, by, 92, bh, 10);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = w.clock <= 30 && w.phase === 'play' ? '#ff5252' : '#fff';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(clockText(w), bx + bw + 12 + 46, by + bh / 2 + 1);
  // Wind chip (left of the scoreboard).
  const wind = windText(w);
  ctx.fillStyle = 'rgba(6,12,28,0.88)';
  roundRect(ctx, bx - 172, by, 160, bh, 10);
  ctx.fill();
  ctx.strokeStyle = '#9fd8ff';
  ctx.stroke();
  ctx.fillStyle = '#cfeaff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`WIND ${wind.dir} ${wind.strength}`, bx - 172 + 80, by + 18);
  drawWindArrow(ctx, bx - 172 + 80, by + 38, wind.angle, w.wind.strength);
  // Stamina bar, bottom-left (only while playing).
  if (w.phase === 'play' || w.phase === 'kickoff') {
    const p = w.controlled;
    ctx.fillStyle = 'rgba(6,12,28,0.8)';
    roundRect(ctx, 48, 668, 220, 40, 8);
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
  roundRect(ctx, CFG.canvasW - 468, 668, 420, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#cfeaff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD move  •  Space pass  •  X shoot  •  Click: shoot / switch player', CFG.canvasW - 258, 692);
}

function drawWindArrow(ctx, x, y, angle, strength) {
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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGoalBanner(ctx, w, now) {
  const t = w.banner ? w.banner.t : 0;
  const pop = t < 0.25 ? t / 0.25 : 1;
  const cx = CFG.canvasW / 2, cy = 300;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(6,12,28,0.85)';
  roundRect(ctx, -260, -70, 520, 140, 16);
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
  ctx.fillText(w.banner ? w.banner.sub : '', 0, 44);
  ctx.restore();
  // Confetti.
  for (let i = 0; i < 90; i++) {
    const seed = i * 97.3;
    const fx = (seed * 7.7) % CFG.canvasW;
    const fy = ((seed * 3.1 + t * 260) % 420) + 120;
    ctx.fillStyle = `hsl(${Math.floor(seed) % 360}, 80%, 60%)`;
    ctx.fillRect(fx, fy, 6, 4);
  }
}

function drawTitle(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.72)';
  ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('STORMBREAK CUP', CFG.canvasW / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('GALE RUNNERS  vs  THUNDERHEADS', CFG.canvasW / 2, 262);
  ctx.fillStyle = '#cfeaff';
  ctx.font = '20px sans-serif';
  ctx.fillText('A night match on a floodlit clifftop pitch — played through the storm.', CFG.canvasW / 2, 302);
  ctx.fillStyle = '#eaf7ff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('WASD / arrows — move      Space — pass      X — shoot      Shift — sprint', CFG.canvasW / 2, 368);
  ctx.fillText('Mouse click — shoot at the point, or switch to the nearest teammate', CFG.canvasW / 2, 400);
  ctx.fillText('Wind gusts bend long shots. First to the final whistle wins.', CFG.canvasW / 2, 432);
  const pulse = 0.65 + Math.sin(now / 280) * 0.35;
  ctx.fillStyle = `rgba(255,211,77,${pulse.toFixed(2)})`;
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Press ENTER or CLICK to kick off  •  3:00 match', CFG.canvasW / 2, 510);
}

function drawFullTime(ctx, w, now) {
  ctx.fillStyle = 'rgba(4,8,20,0.66)';
  ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
  const cx = CFG.canvasW / 2, cy = 330;
  ctx.fillStyle = 'rgba(6,12,28,0.94)';
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  roundRect(ctx, cx - 330, cy - 150, 660, 300, 18);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('FULL TIME', cx, cy - 112);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(`${CFG.teamHome.short}  ${w.score[0]} – ${w.score[1]}  ${CFG.teamAway.short}`, cx, cy - 44);
  const result = resultText(w);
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
