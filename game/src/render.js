// render.js — everything the eye sees: the stadium bowl and its crowd, the
// striped pitch with its markings and nets, the players in their kits, and
// the ball with a shadow that betrays its height. The crowd is a field of
// pre-generated dots that bounce harder the more exciting the moment is;
// a goal sets off confetti. HUD panels (scoreboard, stamina, power) are DOM
// in index.html and driven from main.js; this file draws the canvas only.

import { PITCH, GOAL, VIEW_WIDTH, VIEW_HEIGHT } from './config.js';

const SKIN_TONES = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a0663a'];
const CROWD_PALETTE = ['#d94f4f', '#e8e3d8', '#3f6fb5', '#e8c832', '#57a05a', '#e07b39', '#8a6fc9', '#d8d3c8', '#40506b', '#c9ccd4'];

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.crowd = generateCrowd(2100, 20261208);
    this.confetti = [];
    this.excitement = 0; // 0 calm .. 1 eruptions; decays over time
    this.time = 0;
  }

  erupt() {
    this.excitement = 1;
    for (let i = 0; i < 130; i++) {
      this.confetti.push({
        x: PITCH.centreX + (Math.random() - 0.5) * 420,
        y: PITCH.top - 10 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 60,
        vy: 40 + Math.random() * 90,
        size: 3 + Math.random() * 4,
        colour: CROWD_PALETTE[i % CROWD_PALETTE.length],
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 6,
        life: 2.6 + Math.random(),
      });
    }
  }

  draw(match, input, dt) {
    this.time += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    const ctx = this.ctx;
    this.drawStadium(match);
    this.drawPitch();
    this.drawGoals();
    this.drawAimGuide(match, input);
    const everyone = [...match.allPlayers].sort((a, b) => a.y - b.y);
    for (const player of everyone) this.drawPlayer(player, match);
    this.drawBall(match.ball);
    this.drawConfetti(dt);
  }

  // ---- stadium and crowd ---------------------------------------------------

  drawStadium(match) {
    const ctx = this.ctx;
    ctx.fillStyle = '#232733';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    // The apron between stands and pitch: a warm running-track ring.
    ctx.fillStyle = '#9c4a38';
    ctx.fillRect(34, 22, VIEW_WIDTH - 68, VIEW_HEIGHT - 44);
    ctx.fillStyle = '#8a3f30';
    ctx.fillRect(52, 38, VIEW_WIDTH - 104, VIEW_HEIGHT - 76);

    const ballNearGoal = Math.min(
      Math.abs(match.ball.x - PITCH.left),
      Math.abs(match.ball.x - PITCH.right),
    ) < 200;
    const buzz = this.excitement + (ballNearGoal ? 0.25 : 0);
    for (const fan of this.crowd) {
      const bounce = Math.abs(Math.sin(this.time * (2.1 + buzz * 3.4) + fan.phase)) * (1.6 + buzz * 5.5);
      ctx.fillStyle = fan.colour;
      ctx.fillRect(fan.x, fan.y - bounce, 3.4, 3.4);
    }
  }

  // ---- pitch -----------------------------------------------------------------

  drawPitch() {
    const ctx = this.ctx;
    // Mowing stripes along the length of the pitch.
    const stripes = 12;
    const stripeWidth = PITCH.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#3f9e4d' : '#359145';
      ctx.fillRect(PITCH.left + i * stripeWidth, PITCH.top, stripeWidth + 1, PITCH.height);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

    // Halfway line and centre circle.
    line(ctx, PITCH.centreX, PITCH.top, PITCH.centreX, PITCH.bottom);
    ctx.beginPath();
    ctx.arc(PITCH.centreX, PITCH.centreY, 74, 0, Math.PI * 2);
    ctx.stroke();
    dot(ctx, PITCH.centreX, PITCH.centreY, 4);

    this.drawPitchEnd(1); // right end
    this.drawPitchEnd(-1); // left end
  }

  // Penalty box, six-yard box, penalty spot and corner arc for one end.
  // direction +1 draws the right end, -1 the left.
  drawPitchEnd(direction) {
    const ctx = this.ctx;
    const lineX = direction > 0 ? PITCH.right : PITCH.left;
    const inward = -direction;
    const boxDepth = 132;
    const boxHalf = 150;
    const smallDepth = 48;
    const smallHalf = 74;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(
      Math.min(lineX, lineX + inward * boxDepth),
      PITCH.centreY - boxHalf,
      boxDepth,
      boxHalf * 2,
    );
    ctx.strokeRect(
      Math.min(lineX, lineX + inward * smallDepth),
      PITCH.centreY - smallHalf,
      smallDepth,
      smallHalf * 2,
    );
    dot(ctx, lineX + inward * 88, PITCH.centreY, 4);
    // Penalty arc: only the part of the spot's circle that lies outside the
    // box, bulging toward the centre of the pitch.
    const a = Math.acos((boxDepth - 88) / 66);
    ctx.beginPath();
    if (direction > 0) ctx.arc(lineX + inward * 88, PITCH.centreY, 66, Math.PI - a, Math.PI + a);
    else ctx.arc(lineX + inward * 88, PITCH.centreY, 66, -a, a);
    ctx.stroke();
    // Corner arcs: only the quarter that lies inside the pitch.
    for (const cornerY of [PITCH.top, PITCH.bottom]) {
      const start = direction > 0
        ? (cornerY === PITCH.top ? Math.PI / 2 : Math.PI)
        : (cornerY === PITCH.top ? 0 : -Math.PI / 2);
      ctx.beginPath();
      ctx.arc(lineX, cornerY, 12, start, start + Math.PI / 2);
      ctx.stroke();
    }
  }

  drawGoals() {
    const ctx = this.ctx;
    for (const side of [-1, 1]) {
      const lineX = side < 0 ? PITCH.left : PITCH.right;
      const outX = lineX + side * GOAL.depth;
      const top = PITCH.centreY - GOAL.mouthHalf;
      const bottom = PITCH.centreY + GOAL.mouthHalf;
      // Net box.
      ctx.fillStyle = 'rgba(240,244,248,0.28)';
      ctx.fillRect(Math.min(lineX, outX), top, GOAL.depth, bottom - top);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const y = top + ((bottom - top) / 4) * i;
        line(ctx, Math.min(lineX, outX), y, Math.max(lineX, outX), y);
      }
      for (let i = 1; i < 3; i++) {
        const x = Math.min(lineX, outX) + (GOAL.depth / 3) * i;
        line(ctx, x, top, x, bottom);
      }
      // Frame and posts.
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 3;
      ctx.strokeRect(Math.min(lineX, outX), top, GOAL.depth, bottom - top);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lineX, top, GOAL.postRadius, 0, Math.PI * 2);
      ctx.arc(lineX, bottom, GOAL.postRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- actors ------------------------------------------------------------------

  drawAimGuide(match, input) {
    const ctx = this.ctx;
    const player = match.controlled;
    if (!player || match.carrier !== player || !input.mouseInside) return;
    // A dotted guide from the carrier's feet to the cursor.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(input.mouseX, input.mouseY);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(input.mouseX, input.mouseY, 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  drawPlayer(player, match) {
    const ctx = this.ctx;
    const team = player.team;
    const jump = player.celebrating > 0 ? Math.abs(Math.sin(player.celebrating * 9)) * 9 : 0;
    const y = player.y - jump;

    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + player.radius * 0.85, player.radius * 0.95, player.radius * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // The controlled player wears a pulsing ring.
    if (match.controlled === player) {
      ctx.strokeStyle = `rgba(255,235,140,${0.65 + Math.sin(this.time * 6) * 0.25})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Body: shirt with a chest stripe, then the head.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(player.x, y, player.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(player.x, y, player.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = team.shirtStripe;
    const stripeAngle = player.facing;
    ctx.translate(player.x, y);
    ctx.rotate(stripeAngle);
    ctx.fillRect(-player.radius, -3.4, player.radius * 2, 6.8);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(player.x, y, player.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Head.
    ctx.fillStyle = SKIN_TONES[player.id % SKIN_TONES.length];
    ctx.beginPath();
    ctx.arc(player.x, y, 5.6, 0, Math.PI * 2);
    ctx.fill();

    // Number.
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.number), player.x, y + player.radius * 0.52);

    // The carrier's name rides under his boots; the keeper gets gloves.
    if (match.carrier === player) {
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(player.name, player.x, player.y + player.radius + 11);
    }
    if (player.isKeeper) {
      ctx.fillStyle = '#f5f7fa';
      const gx = Math.cos(player.facing) * player.radius;
      const gy = Math.sin(player.facing) * player.radius;
      ctx.beginPath();
      ctx.arc(player.x + gx - gy * 0.5, y + gy + gx * 0.5, 3.4, 0, Math.PI * 2);
      ctx.arc(player.x + gx + gy * 0.5, y + gy - gx * 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBall(ball) {
    const ctx = this.ctx;
    // Shadow stays on the turf and shrinks as the ball climbs: height you
    // can read at a glance.
    const shadowScale = Math.max(0.45, 1 - ball.z / 130);
    ctx.fillStyle = `rgba(0,0,0,${0.3 * shadowScale + 0.06})`;
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 5, 8 * shadowScale + 2, 3.4 * shadowScale + 1, 0, 0, Math.PI * 2);
    ctx.fill();

    const radius = 7 + ball.z * 0.045;
    const topY = ball.y - ball.z;
    ctx.fillStyle = '#f8f9fb';
    ctx.beginPath();
    ctx.arc(ball.x, topY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,24,32,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Pentagon patches, rotating with the ball's travel.
    ctx.fillStyle = '#20222a';
    for (let i = 0; i < 3; i++) {
      const angle = ball.spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(angle) * radius * 0.55, topY + Math.sin(angle) * radius * 0.55, radius * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawConfetti(dt) {
    const ctx = this.ctx;
    this.confetti = this.confetti.filter((piece) => piece.life > 0);
    for (const piece of this.confetti) {
      piece.life -= dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.vy += 130 * dt;
      piece.angle += piece.spin * dt;
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.angle);
      ctx.fillStyle = piece.colour;
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function dot(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// Deterministic crowd: the same stadium every visit. Dots live in the bowl
// ring between the outer wall and the apron, never on the track or pitch.
function generateCrowd(count, seed) {
  const random = mulberry32(seed);
  const fans = [];
  let guard = 0;
  while (fans.length < count && guard < count * 30) {
    guard++;
    const x = 8 + random() * (VIEW_WIDTH - 16);
    const y = 6 + random() * (VIEW_HEIGHT - 12);
    const inBowl = x > 50 && x < VIEW_WIDTH - 50 && y > 36 && y < VIEW_HEIGHT - 36;
    if (inBowl) continue;
    fans.push({ x, y, colour: CROWD_PALETTE[Math.floor(random() * CROWD_PALETTE.length)], phase: random() * Math.PI * 2 });
  }
  return fans;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
