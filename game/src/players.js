// STORMBREAK CUP v3 — player sprites. Every player on the pitch is drawn
// as a small kit figure (shirt with number, shorts, head, running legs) so
// the game reads as soccer, not a tactics diagram, even shrunk to a contact
// sheet. The star striker (No. 9) wears a gold star above his shirt. One
// job: turn a player state into canvas shapes.
import { MATCH, clamp } from './config.js';

// Draw one player as a kit figure, facing p.faceX / p.faceY.
// `now` drives the leg cycle; `isControlled` adds the ring + marker.
// `celebrating` raises both arms and bounces the figure: the goal moment.
export function paintPlayer(ctx, p, team, now, isControlled, celebrating = false) {
  const t = now / 1000;
  const speed = Math.hypot(p.vx, p.vy);
  const moving = speed > 30;
  // Legs swing with the run cycle; still when standing.
  const swing = moving ? Math.sin(p.stridePhase) * 5 : 0;
  const lean = clamp(speed / 330, 0, 1) * 3; // lean into the run
  const faceAngle = Math.atan2(p.faceY, p.faceX);

  // Drop shadow on the grass.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 15, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Control ring + marker above the player the human drives.
  if (isControlled) {
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, MATCH.playerRadius + 8 + Math.sin(t * 6) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 34);
    ctx.lineTo(p.x - 6, p.y - 44);
    ctx.lineTo(p.x + 6, p.y - 44);
    ctx.closePath();
    ctx.fill();
  }

  // The star striker wears a gold star over his head so he reads instantly.
  if (p.star) {
    const bob = Math.sin(t * 4) * 2;
    ctx.fillStyle = '#ffd34d';
    ctx.strokeStyle = '#7a5b00';
    ctx.lineWidth = 1;
    drawStar(ctx, p.x, p.y - 30 + bob, 7);
  }

  // Goalkeeper dives stretch sideways.
  const stretch = p.diveClock > 0 ? 1.5 : 1;
  const cx = p.x + Math.cos(faceAngle) * lean;
  // A celebrating scorer bounces: the whole figure jumps off the grass.
  const jump = celebrating ? Math.abs(Math.sin(t * 9)) * 7 : 0;
  const cy = p.y - jump;

  // Legs: two socks stepping, offset by the run swing.
  ctx.strokeStyle = '#0d1117';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy + 6);
  ctx.lineTo(cx - 4 + swing, cy + 15);
  ctx.moveTo(cx + 4, cy + 6);
  ctx.lineTo(cx + 4 - swing, cy + 15);
  ctx.stroke();

  // Shorts.
  ctx.fillStyle = p.team === 0 ? '#0b3d5c' : '#1a1d22';
  ctx.fillRect(cx - 8, cy + 2, 16, 7);

  // Shirt: team colour, trimmed, with the number on the chest.
  // Goalkeepers wear bright yellow so they read instantly.
  const shirt = p.gk ? MATCH.keeperColour : team.colour;
  const numberColour = p.gk ? '#1a1d22' : (p.team === 0 ? '#06283a' : '#ffd9a8');
  ctx.save();
  ctx.translate(cx, cy - 4);
  ctx.scale(stretch, 1 / stretch);
  ctx.fillStyle = shirt;
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  // Shirt body with short sleeves.
  ctx.beginPath();
  ctx.moveTo(-11, -8);
  ctx.lineTo(-13, 2);
  ctx.lineTo(-7, 4);
  ctx.lineTo(-7, 10);
  ctx.lineTo(7, 10);
  ctx.lineTo(7, 4);
  ctx.lineTo(13, 2);
  ctx.lineTo(11, -8);
  ctx.quadraticCurveTo(0, -12, -11, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Kit number, big enough to read at a glance.
  ctx.fillStyle = numberColour;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, 1);
  ctx.restore();

  // Head, turned toward the facing direction.
  const hx = cx + Math.cos(faceAngle) * 3;
  const hy = cy - 17;
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  // Hair cap.
  ctx.fillStyle = p.team === 0 ? '#1c2733' : '#3a2a1a';
  ctx.beginPath();
  ctx.arc(hx, hy - 1.5, 6.5, Math.PI, Math.PI * 2);
  ctx.fill();

  // Facing tick: a short boot-direction line so runs read at a glance.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + 12);
  ctx.lineTo(cx + Math.cos(faceAngle) * 10, cy + 12 + Math.sin(faceAngle) * 10);
  ctx.stroke();

  // Celebration: both arms thrown up in a V, in the shirt colour.
  if (celebrating) {
    ctx.strokeStyle = shirt;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 6);
    ctx.lineTo(cx - 17, cy - 24);
    ctx.moveTo(cx + 9, cy - 6);
    ctx.lineTo(cx + 17, cy - 24);
    ctx.stroke();
  }

  // Stamina arc over the controlled player when it runs low.
  if (isControlled && p.stamina < 45) {
    ctx.strokeStyle = p.stamina < 20 ? '#ff5252' : '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, MATCH.playerRadius + 13, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.stamina) / 100);
    ctx.stroke();
  }
}

// A five-point star centred at (x, y) with outer radius r.
function drawStar(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
