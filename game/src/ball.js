// ball.js — the ball: position, ground velocity, height above the turf and
// the physics that move it. Ground balls roll with friction; struck balls
// rise, hang and bounce. The ball knows the pitch and the goal posts, and
// reports goals and out-of-bounds crossings to the match as events.

import { PITCH, GOAL, BALL_RADIUS, TUNING } from './config.js';

export class Ball {
  constructor() {
    this.resetToCentre();
    this.lastTouch = null; // player who last played the ball
    this.events = []; // 'goal-left' | 'goal-right' | 'out-left' | ... filled by update
  }

  resetToCentre() {
    this.x = PITCH.centreX;
    this.y = PITCH.centreY;
    this.vx = 0;
    this.vy = 0;
    this.z = 0; // height above the turf, px
    this.vz = 0;
    this.spin = 0;
  }

  placeAt(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.z = 0;
    this.vz = 0;
  }

  // Strike the ball toward a point. lift 0 is a ground ball; a shot lifts.
  kickToward(targetX, targetY, speed, lift = 0, byPlayer = null) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const length = Math.hypot(dx, dy) || 1;
    this.vx = (dx / length) * speed;
    this.vy = (dy / length) * speed;
    this.vz = lift;
    if (byPlayer) this.lastTouch = byPlayer;
  }

  kickWithVelocity(vx, vy, lift = 0, byPlayer = null) {
    this.vx = vx;
    this.vy = vy;
    this.vz = lift;
    if (byPlayer) this.lastTouch = byPlayer;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get isLoose() {
    return this.speed > 26;
  }

  // Advance one step. Returns nothing; crossing events land in this.events.
  update(dt, sound) {
    this.events.length = 0;

    // Height: gravity pulls a risen ball back; the turf bounces it deadened.
    if (this.z > 0 || this.vz > 0) {
      this.vz -= TUNING.ballGravity * dt;
      this.z += this.vz * dt;
      const drag = Math.exp(-TUNING.ballAirDrag * dt);
      this.vx *= drag;
      this.vy *= drag;
      if (this.z <= 0) {
        this.z = 0;
        if (Math.abs(this.vz) > 60) {
          this.vz = -this.vz * TUNING.ballBounceKeep;
          if (sound) sound.bounce();
        } else {
          this.vz = 0;
        }
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.spin += this.speed * dt * 0.06;

    // Ground friction, exponential so the ball always truly stops.
    if (this.z === 0) {
      const keep = Math.exp(-TUNING.ballFriction * 2.4 * dt);
      this.vx *= keep;
      this.vy *= keep;
      if (this.speed < 4) { this.vx = 0; this.vy = 0; }
    }

    this.collideWithPosts(sound);
    this.checkCrossings();
  }

  postPositions() {
    const top = PITCH.centreY - GOAL.mouthHalf;
    const bottom = PITCH.centreY + GOAL.mouthHalf;
    return [
      { x: PITCH.left, y: top }, { x: PITCH.left, y: bottom },
      { x: PITCH.right, y: top }, { x: PITCH.right, y: bottom },
    ];
  }

  collideWithPosts(sound) {
    for (const post of this.postPositions()) {
      const dx = this.x - post.x;
      const dy = this.y - post.y;
      const distance = Math.hypot(dx, dy);
      const minDistance = BALL_RADIUS + GOAL.postRadius;
      if (distance > 0 && distance < minDistance) {
        const nx = dx / distance;
        const ny = dy / distance;
        this.x = post.x + nx * minDistance;
        this.y = post.y + ny * minDistance;
        const dot = this.vx * nx + this.vy * ny;
        if (dot < 0) {
          this.vx -= 2 * dot * nx;
          this.vy -= 2 * dot * ny;
          this.vx *= 0.72;
          this.vy *= 0.72;
          if (sound && Math.abs(dot) > 90) sound.postPing();
          if (sound && Math.abs(dot) > 260) sound.nearMissGroan();
        }
      }
    }
  }

  checkCrossings() {
    const inMouth = this.y > PITCH.centreY - GOAL.mouthHalf && this.y < PITCH.centreY + GOAL.mouthHalf;
    // Crossbar height: a ball too high over the mouth is over, not in.
    const underBar = this.z < 44;
    if (this.x < PITCH.left - BALL_RADIUS) {
      this.events.push(inMouth && underBar ? 'goal-left' : 'out-left');
      this.x = PITCH.left - BALL_RADIUS;
      this.vx = 0; this.vy = 0;
    } else if (this.x > PITCH.right + BALL_RADIUS) {
      this.events.push(inMouth && underBar ? 'goal-right' : 'out-right');
      this.x = PITCH.right + BALL_RADIUS;
      this.vx = 0; this.vy = 0;
    } else if (this.y < PITCH.top - BALL_RADIUS) {
      this.events.push('out-top');
      this.y = PITCH.top - BALL_RADIUS;
      this.vy = 0;
    } else if (this.y > PITCH.bottom + BALL_RADIUS) {
      this.events.push('out-bottom');
      this.y = PITCH.bottom + BALL_RADIUS;
      this.vy = 0;
    }
  }

  // Where the ball will be in `seconds`, ignoring further touches. AI and
  // pass-leading both aim at this.
  predictedPosition(seconds) {
    const keep = Math.exp(-TUNING.ballFriction * 2.4 * seconds);
    const travel = (1 - keep) / (TUNING.ballFriction * 2.4);
    return {
      x: this.x + this.vx * travel,
      y: this.y + this.vy * travel,
    };
  }
}
