// ai.js — every decision a computer-controlled body makes: who presses the
// carrier, who holds the shape, when the carrier passes or shoots, and how
// the keeper guards his line. It reads the match through a small context
// object and writes intentions back as movement targets and ball strikes;
// players.js turns intentions into motion.

import { PITCH, GOAL, TUNING } from './config.js';
import { attemptTackle } from './players.js';

export function goalCentreFor(attackDirection) {
  return {
    x: attackDirection > 0 ? PITCH.right : PITCH.left,
    y: PITCH.centreY,
  };
}

export function ownGoalCentreFor(attackDirection) {
  return {
    x: attackDirection > 0 ? PITCH.left : PITCH.right,
    y: PITCH.centreY,
  };
}

// How open a passing lane is: distance from the pass line to the nearest
// opponent, minus how far the pass has to travel. Higher is safer.
export function laneOpenness(from, to, opponents) {
  let nearest = Infinity;
  for (const opponent of opponents) {
    const distance = pointToSegmentDistance(opponent.x, opponent.y, from.x, from.y, to.x, to.y);
    if (distance < nearest) nearest = distance;
  }
  const travel = Math.hypot(to.x - from.x, to.y - from.y);
  return nearest - travel * 0.08;
}

export function pointToSegmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lengthSq = abx * abx + aby * aby || 1;
  let t = ((px - ax) * abx + (py - ay) * aby) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

// Pick the team-mate a carrier should pass to: forward progress and an open
// lane count most; the keeper is never a pass target in open play.
export function choosePassTarget(carrier, mates, opponents, attackDirection) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    if (mate === carrier || mate.isKeeper) continue;
    const openness = laneOpenness(carrier, mate, opponents);
    const progress = (mate.x - carrier.x) * attackDirection;
    const distance = carrier.distanceTo(mate);
    if (distance < 30) continue; // too close to be worth a pass
    const score = openness * 1.4 + progress * 0.35 - distance * 0.05;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

// Aim point for a shot: a corner of the mouth, picked away from the keeper,
// with an error scaled by the difficulty table.
export function chooseShotTarget(shooter, keeper, attackDirection, errorPx) {
  const goalX = attackDirection > 0 ? PITCH.right : PITCH.left;
  const topCorner = PITCH.centreY - GOAL.mouthHalf + 12;
  const bottomCorner = PITCH.centreY + GOAL.mouthHalf - 12;
  const farCornerY = keeper && keeper.y < PITCH.centreY ? bottomCorner : topCorner;
  const jitter = (Math.random() * 2 - 1) * errorPx;
  return { x: goalX, y: farCornerY + jitter };
}

// Decide and act for one whole team for this tick.
// ctx: { ball, carrier, difficulty, dt, sound, onShoot }
export function runTeamAI(team, opponents, ctx) {
  const { ball, carrier, dt } = ctx;
  const attackDirection = team.attackDirection;
  const goal = goalCentreFor(attackDirection);
  const ownGoal = ownGoalCentreFor(attackDirection);
  const weHaveBall = carrier !== null && carrier.team === team.def;
  const theyHaveBall = carrier !== null && carrier.team !== team.def;

  const outfield = team.players.filter((p) => !p.isKeeper);
  const sortedByBall = [...outfield].sort((a, b) => a.distanceTo(ball) - b.distanceTo(ball));
  const chaser = sortedByBall[0];
  const second = sortedByBall[1];

  for (const player of team.players) {
    player.think = Math.max(0, (player.think ?? 0) - dt);
    if (player.isKeeper) {
      runKeeperAI(player, team, ctx);
      continue;
    }
    if (player === ctx.humanPlayer) continue; // the human drives this one

    if (carrier === player) {
      runCarrierAI(player, team, opponents, ctx, goal);
    } else if (!carrier && player === chaser) {
      // Loose ball: the nearest man goes and gets it.
      const spot = ball.predictedPosition(0.25);
      player.sprinting = player.distanceTo(ball) > 90;
      player.moveToward(spot.x, spot.y, dt, 1);
    } else if (theyHaveBall) {
      if (player === chaser) {
        // Press the carrier: run at the ball, tackle when close.
        player.sprinting = player.distanceTo(carrier) > 60;
        player.moveToward(carrier.x, carrier.y, dt, ctx.difficulty.aiPress);
        if (player.distanceTo(ball) < TUNING.tackleRange + 6 && player.think <= 0) {
          if (attemptTackle(player, ball, carrier)) player.think = 0.4;
        }
      } else if (player === second) {
        // Contain: stand on the line between carrier and our goal.
        const tx = carrier.x + (ownGoal.x - carrier.x) * 0.22;
        const ty = carrier.y + (ownGoal.y - carrier.y) * 0.22;
        player.sprinting = false;
        player.moveToward(tx, ty, dt, 0.85, true);
      } else {
        moveToShiftedHome(player, ball, dt, 0.8);
      }
    } else if (weHaveBall) {
      // Offer a lane: push beyond the carrier toward the attacked goal,
      // spread wide of him so a pass is actually on.
      const support = supportSpotFor(player, carrier, attackDirection);
      player.sprinting = player.distanceTo(support) > 130;
      player.moveToward(support.x, support.y, dt, 0.9, true);
    } else {
      moveToShiftedHome(player, ball, dt, 0.75);
    }
  }
}

// The formation breathes with the ball: everyone shifts toward the ball's
// side and compresses toward its half, around their home spot.
export function moveToShiftedHome(player, ball, dt, pace) {
  const ballPullX = (ball.x - PITCH.centreX) * 0.32;
  const ballPullY = (ball.y - PITCH.centreY) * 0.38;
  player.sprinting = false;
  player.moveToward(player.homeX + ballPullX, player.homeY + ballPullY, dt, pace, true);
}

export function supportSpotFor(player, carrier, attackDirection) {
  const ahead = player.homeX + attackDirection * PITCH.width * 0.16;
  const spreadY = player.homeY + (player.homeY - carrier.y) * 0.35;
  return {
    x: clampPitchX(ahead),
    y: Math.max(PITCH.top + 30, Math.min(PITCH.bottom - 30, spreadY)),
  };
}

function clampPitchX(x) {
  return Math.max(PITCH.left + 24, Math.min(PITCH.right - 24, x));
}

// The carrier: dribble at the goal, shoot in range, pass when pressed or
// when a mate is plainly better placed.
function runCarrierAI(player, team, opponents, ctx, goal) {
  const { ball, dt, difficulty, sound } = ctx;
  player.think = Math.max(0, (player.think ?? 0) - dt);
  const distanceToGoal = Math.hypot(goal.x - player.x, goal.y - player.y);
  const nearestOpponent = Math.min(...opponents.players.map((o) => o.distanceTo(player)));

  // Dribble: head for a point short of the goal, veering off the nearest man.
  const dribbleTarget = { x: goal.x - team.attackDirection * 120, y: goal.y + (player.y - goal.y) * 0.4 };
  player.sprinting = nearestOpponent > 90 && distanceToGoal > 220;
  player.moveToward(dribbleTarget.x, dribbleTarget.y, dt, difficulty.aiSpeed);

  if (player.think > 0 || player.kickCooldown > 0) return;

  const opposingKeeper = opponents.players[0];
  if (distanceToGoal < 265) {
    const target = chooseShotTarget(player, opposingKeeper, team.attackDirection, difficulty.aiPassError * 0.7);
    const power = TUNING.shotMinPower + Math.random() * (TUNING.shotMaxPower - TUNING.shotMinPower) * 0.55;
    ball.kickToward(target.x, target.y, power, TUNING.shotLiftPerPower * 0.55, player);
    player.kickCooldown = 0.8;
    player.think = difficulty.aiShootDelay + Math.random() * 0.3;
    if (sound) sound.kick(0.8);
    if (ctx.onShoot) ctx.onShoot(player);
    return;
  }

  const pressed = nearestOpponent < 74;
  const passChance = pressed ? 0.75 : 0.16;
  if (Math.random() < passChance) {
    const mate = choosePassTarget(player, team.players, opponents.players, team.attackDirection);
    if (mate) {
      // Lead the receiver: aim where he will be, not where he is.
      const aimX = mate.x + mate.vx * TUNING.passLeadSeconds;
      const aimY = mate.y + mate.vy * TUNING.passLeadSeconds;
      ball.kickToward(aimX, aimY, TUNING.passSpeed, 0, player);
      player.kickCooldown = 0.5;
      player.think = 0.45 + Math.random() * 0.4;
      if (sound) sound.kick(0.4);
    }
  } else {
    player.think = 0.3;
  }
}

// The keeper: guard the line between ball and goal centre on a shallow arc,
// rush a slow ball that reaches his box, dive at shots he can reach, and
// distribute when the ball is his.
function runKeeperAI(keeper, team, ctx) {
  const { ball, dt, difficulty } = ctx;
  const ownGoal = ownGoalCentreFor(team.attackDirection);
  const goalX = ownGoal.x;
  const towardField = team.attackDirection; // direction the keeper faces out

  // The ball is at his feet (a goal kick, a smothered shot, a back-pass):
  // gather it and launch it long toward the far flank. Without this a ball
  // that stops in the box with the keeper nearest would sit there forever.
  if (ctx.carrier === keeper) {
    if (keeper.kickCooldown <= 0) {
      const launchY = ball.y < PITCH.centreY ? PITCH.bottom - 70 : PITCH.top + 70;
      const target = { x: goalX + towardField * PITCH.width * 0.62, y: launchY };
      ball.kickToward(target.x, target.y, 560, 130, keeper);
      keeper.kickCooldown = 1.2;
      if (ctx.sound) ctx.sound.kick(0.7);
    }
    return;
  }

  // A loose slow ball inside the box is his to claim and clear.
  const ballInBox = Math.abs(ball.x - goalX) < 120 && Math.abs(ball.y - PITCH.centreY) < 150;
  if (ballInBox && ball.speed < 130 && ball.z < 14) {
    keeper.moveToward(ball.x, ball.y, dt, 1);
    if (keeper.distanceTo(ball) < keeper.radius + 12 && keeper.kickCooldown <= 0) {
      const target = { x: goalX + towardField * PITCH.width * 0.55, y: ball.y < PITCH.centreY ? PITCH.bottom - 60 : PITCH.top + 60 };
      ball.kickToward(target.x, target.y, 520, 120, keeper);
      keeper.kickCooldown = 1;
      if (ctx.sound) ctx.sound.kick(0.7);
    }
    return;
  }

  // Dive: a fast ball heading at this goal gets one committed lunge — but
  // only once it is close enough that reacting is believable, with a capped
  // lateral speed and a misread scaled by his skill. A well-placed shot
  // from the edge of the box should beat him sometimes.
  const headingHere = (goalX - ball.x) * ball.vx > 0 && ball.speed > 240;
  if (headingHere && Math.abs(ball.x - goalX) < 125 && keeper.diveTimer <= 0) {
    const timeToLine = Math.abs((goalX - ball.x) / (ball.vx || 1));
    const misread = (Math.random() * 2 - 1) * (1 - difficulty.keeperSkill) * 64;
    const crossingY = ball.y + ball.vy * timeToLine + misread;
    if (Math.abs(crossingY - PITCH.centreY) < GOAL.mouthHalf + 26) {
      const reach = TUNING.keeperReach * difficulty.keeperSkill + 10;
      const clampedY = Math.max(keeper.y - reach, Math.min(keeper.y + reach, crossingY));
      const diveSpeed = (clampedY - keeper.y) / Math.max(timeToLine, 0.08);
      keeper.vy = Math.max(-300, Math.min(300, diveSpeed));
      keeper.vx = towardField * 30;
      keeper.diveTimer = 0.5;
      return;
    }
  }

  // Default: sit on the arc, tracking the ball's height up the pitch.
  const arcX = goalX + towardField * 26;
  const trackY = PITCH.centreY + (ball.y - PITCH.centreY) * 0.42;
  const clampedTrackY = Math.max(PITCH.centreY - GOAL.mouthHalf - 8, Math.min(PITCH.centreY + GOAL.mouthHalf + 8, trackY));
  keeper.sprinting = false;
  keeper.moveToward(arcX, clampedTrackY, dt, 1.05, true);
}
