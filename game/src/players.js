// players.js — the twenty legs on the pitch: one Player per shirt, the two
// squads built from the formation table, and everything a body does — run,
// tire, dribble, tackle. Decisions live in ai.js and in the human's input;
// this file only moves bodies and settles who owns the ball.

import { PITCH, FORMATION, ROLES, PLAYER_RADIUS, KEEPER_RADIUS, BALL_RADIUS, TUNING } from './config.js';

let nextPlayerId = 1;

export class Player {
  constructor(team, index, name) {
    this.id = nextPlayerId++;
    this.team = team; // the team definition object (colours, id)
    this.index = index;
    this.name = name;
    this.role = ROLES[index];
    this.isKeeper = index === 0;
    this.radius = this.isKeeper ? KEEPER_RADIUS : PLAYER_RADIUS;
    this.number = index + 1;

    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = team.id === 'home' ? 0 : Math.PI; // radians, 0 = +x
    this.stamina = 100;
    this.sprinting = false;
    this.dribbleCooldown = 0;
    this.tackleCooldown = 0;
    this.kickCooldown = 0;
    this.diveTimer = 0; // >0 while a keeper is mid-dive
    this.celebrating = 0; // >0 while jumping after a goal
    this.homeX = 0; // formation spot, set by placeInFormation
    this.homeY = 0;
  }

  // attackDirection is +1 when this team attacks the right goal, -1 for left.
  placeInFormation(attackDirection) {
    const [fx, fy] = FORMATION[this.index];
    const along = attackDirection > 0 ? fx : 1 - fx;
    this.homeX = PITCH.left + along * PITCH.width;
    this.homeY = PITCH.top + fy * PITCH.height;
    this.x = this.homeX;
    this.y = this.homeY;
    this.vx = 0;
    this.vy = 0;
    this.facing = attackDirection > 0 ? 0 : Math.PI;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  topSpeed() {
    const base = this.sprinting && this.stamina > TUNING.staminaSprintFloor
      ? TUNING.playerSprintSpeed
      : TUNING.playerWalkSpeed;
    // A tired player is a slower player, even at a walk.
    return base * (0.72 + 0.28 * (this.stamina / 100));
  }

  // Steer toward a point at a chosen pace; arrive slows down near the target.
  moveToward(targetX, targetY, dt, pace = 1, arrive = false) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const distance = Math.hypot(dx, dy);
    let wanted = this.topSpeed() * pace;
    if (arrive && distance < 46) wanted *= Math.max(0.15, distance / 46);
    if (distance < 2) {
      this.applyVelocity(0, 0, dt);
      return;
    }
    this.applyVelocity((dx / distance) * wanted, (dy / distance) * wanted, dt);
    this.facing = Math.atan2(dy, dx);
  }

  applyVelocity(wantedX, wantedY, dt) {
    const maxDelta = TUNING.playerAcceleration * dt;
    const dx = wantedX - this.vx;
    const dy = wantedY - this.vy;
    const delta = Math.hypot(dx, dy);
    if (delta > maxDelta) {
      this.vx += (dx / delta) * maxDelta;
      this.vy += (dy / delta) * maxDelta;
    } else {
      this.vx = wantedX;
      this.vy = wantedY;
    }
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Players stay on the pitch (keepers may step into their net a little).
    const margin = this.isKeeper ? -GOAL_DEPTH_ALLOWANCE : this.radius;
    this.x = clamp(this.x, PITCH.left - margin, PITCH.right + margin);
    this.y = clamp(this.y, PITCH.top + this.radius * 0.4, PITCH.bottom - this.radius * 0.4);
    if (this.speed > 8) this.facing = Math.atan2(this.vy, this.vx);

    if (this.sprinting && this.speed > TUNING.playerWalkSpeed * 0.9) {
      this.stamina = Math.max(0, this.stamina - TUNING.staminaDrainPerSecond * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + TUNING.staminaRegenPerSecond * dt);
    }
    this.dribbleCooldown = Math.max(0, this.dribbleCooldown - dt);
    this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    this.kickCooldown = Math.max(0, this.kickCooldown - dt);
    this.diveTimer = Math.max(0, this.diveTimer - dt);
    this.celebrating = Math.max(0, this.celebrating - dt);
  }

  distanceTo(other) {
    return Math.hypot(this.x - other.x, this.y - other.y);
  }
}

const GOAL_DEPTH_ALLOWANCE = 22;

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Build one squad: five Players in formation order for the given team def.
export function buildSquad(teamDef, names) {
  return names.map((name, index) => new Player(teamDef, index, name));
}

// Keep team-mates from standing inside each other: gentle pairwise push-out.
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      const minDistance = a.radius + b.radius - 2;
      if (distance > 0 && distance < minDistance) {
        const push = ((minDistance - distance) / 2) * 0.8;
        const nx = dx / distance;
        const ny = dy / distance;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

// Dribbling: while a player owns a slow ball close to their feet, each touch
// knocks it a short way ahead in their facing/movement direction, and a
// sprinting touch knocks it further — pace is a risk, not a free gift.
export function dribbleTouch(player, ball, dt) {
  if (player.dribbleCooldown > 0) return false;
  const distance = Math.hypot(ball.x - player.x, ball.y - player.y);
  const reach = player.radius + TUNING.dribbleTouchDistance;
  if (distance > reach || ball.z > 16) return false;
  if (ball.speed > 190) return false; // a ball flying past is not a dribble
  const dirX = player.speed > 12 ? player.vx / player.speed : Math.cos(player.facing);
  const dirY = player.speed > 12 ? player.vy / player.speed : Math.sin(player.facing);
  const knock = player.sprinting ? 120 : 64;
  ball.x = player.x + dirX * (player.radius + 10);
  ball.y = player.y + dirY * (player.radius + 10);
  ball.kickWithVelocity(dirX * knock + player.vx * 0.45, dirY * knock + player.vy * 0.45, 0, player);
  player.dribbleCooldown = TUNING.dribbleTouchCooldown;
  return true;
}

// A tackle wins a loose or dribbled ball within range: the ball squirts free
// toward the tackler's facing and the carrier is briefly beaten.
export function attemptTackle(player, ball, carrier) {
  if (player.tackleCooldown > 0) return false;
  if (player.distanceTo(ball) > TUNING.tackleRange + BALL_RADIUS) return false;
  if (ball.z > 18) return false;
  player.tackleCooldown = TUNING.tackleCooldown;
  const angle = Math.atan2(ball.y - player.y, ball.x - player.x);
  ball.kickWithVelocity(Math.cos(angle) * 150, Math.sin(angle) * 150, 0, player);
  if (carrier) carrier.dribbleCooldown = 0.35;
  return true;
}
