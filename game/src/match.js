// match.js — the match itself: the state machine that runs title → kickoff →
// play → goals → half time → full time, the stadium clock, the score, every
// restart (kickoff, throw-in, corner, goal kick), the human player's control
// scheme, and the bookkeeping of who scored and when. Rendering is render.js;
// decisions for computer players are ai.js; this file is the referee.

import {
  PITCH, GOAL, HALF_SECONDS, CLOCK_PER_HALF, CELEBRATION_SECONDS,
  RESTART_FREEZE_SECONDS, HOME_TEAM, AWAY_TEAM, HOME_NAMES, AWAY_NAMES,
  DIFFICULTIES, TUNING, BALL_RADIUS,
} from './config.js';
import { Ball } from './ball.js';
import { buildSquad, separatePlayers, dribbleTouch, attemptTackle } from './players.js';
import { runTeamAI, choosePassTarget, chooseShotTarget } from './ai.js';

export const PHASES = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  HALF_TIME: 'half-time',
  FULL_TIME: 'full-time',
  PAUSED: 'paused',
};

export class Match {
  constructor(sound) {
    this.sound = sound;
    this.ball = new Ball();
    this.home = { def: HOME_TEAM, players: buildSquad(HOME_TEAM, HOME_NAMES), attackDirection: 1 };
    this.away = { def: AWAY_TEAM, players: buildSquad(AWAY_TEAM, AWAY_NAMES), attackDirection: -1 };
    this.teams = [this.home, this.away];
    this.allPlayers = [...this.home.players, ...this.away.players];
    this.difficulty = DIFFICULTIES.pro;
    this.difficultyKey = 'pro';

    this.phase = PHASES.TITLE;
    this.phaseBeforePause = null;
    this.half = 1;
    this.clockGameSeconds = 0; // shown on the stadium clock
    this.halfElapsed = 0; // real seconds played in this half
    this.phaseTimer = 0;
    this.score = { home: 0, away: 0 };
    this.scorers = []; // {name, teamId, minute}
    this.lastScorer = null;
    this.carrier = null; // player currently dribbling, or null
    this.controlled = null; // the human's current player (home team)
    this.kickoffTeam = this.home;
    this.celebration = null; // {team, scorer, atGameSeconds}
    this.shotInFlight = null; // {team} while a shot is travelling
    this.resetPositions(this.home);
    this.controlled = this.home.players[4];
  }

  // ---- setup -------------------------------------------------------------

  setDifficulty(key) {
    if (DIFFICULTIES[key]) {
      this.difficultyKey = key;
      this.difficulty = DIFFICULTIES[key];
    }
  }

  startMatch() {
    this.score = { home: 0, away: 0 };
    this.scorers = [];
    this.half = 1;
    this.home.attackDirection = 1;
    this.away.attackDirection = -1;
    this.kickoffTeam = this.home;
    this.beginHalf();
    this.sound.whistle(1);
  }

  beginHalf() {
    this.clockGameSeconds = this.half === 1 ? 0 : CLOCK_PER_HALF;
    this.halfElapsed = 0;
    this.resetPositions(this.kickoffTeam);
    this.phase = PHASES.KICKOFF;
    this.phaseTimer = RESTART_FREEZE_SECONDS + 0.5;
  }

  resetPositions(kickoffTeam) {
    for (const team of this.teams) {
      for (const player of team.players) player.placeInFormation(team.attackDirection);
    }
    this.ball.resetToCentre();
    this.carrier = null;
    // The kickoff side's forward starts on the ball.
    const taker = kickoffTeam.players[4];
    taker.x = PITCH.centreX - kickoffTeam.attackDirection * 16;
    taker.y = PITCH.centreY;
    this.controlled = this.home.players[4];
  }

  // ---- the clock ---------------------------------------------------------

  get clockText() {
    const total = Math.min(CLOCK_PER_HALF * 2, Math.floor(this.clockGameSeconds));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  get minuteNow() {
    return Math.max(1, Math.floor(this.clockGameSeconds / 60) + 1);
  }

  // ---- main update ---------------------------------------------------------

  update(dt, input) {
    this.handleGlobalInput(input);
    switch (this.phase) {
      case PHASES.TITLE:
      case PHASES.FULL_TIME:
        this.idlePlayers(dt);
        break;
      case PHASES.PAUSED:
      case PHASES.HALF_TIME:
        break;
      case PHASES.KICKOFF:
        this.phaseTimer -= dt;
        this.idlePlayers(dt);
        if (this.phaseTimer <= 0) this.phase = PHASES.PLAY;
        break;
      case PHASES.GOAL:
        this.phaseTimer -= dt;
        this.updateBodies(dt, input, true);
        if (this.phaseTimer <= 0) {
          const conceded = this.celebration.team === this.home ? this.away : this.home;
          this.resetPositions(conceded);
          this.phase = PHASES.KICKOFF;
          this.phaseTimer = RESTART_FREEZE_SECONDS;
        }
        break;
      case PHASES.PLAY:
        this.updatePlay(dt, input);
        break;
      default:
        break;
    }
  }

  handleGlobalInput(input) {
    if (input.takeFlag('wantMute')) this.sound.setMuted(!this.sound.muted);
    if (input.takeFlag('wantPause')) {
      if (this.phase === PHASES.PAUSED) {
        this.phase = this.phaseBeforePause ?? PHASES.PLAY;
        this.phaseBeforePause = null;
      } else if (this.phase === PHASES.PLAY || this.phase === PHASES.KICKOFF) {
        this.phaseBeforePause = this.phase;
        this.phase = PHASES.PAUSED;
      }
    }
  }

  // On menus and during celebrations the players mill about gently so the
  // scene behind the panels is alive.
  idlePlayers(dt) {
    for (const player of this.allPlayers) {
      if (player.celebrating > 0) {
        player.vy = -Math.abs(Math.sin(player.celebrating * 9)) * 60;
        player.vx *= 0.9;
      } else {
        player.applyVelocity(0, 0, dt);
      }
      player.update(dt);
    }
    this.ball.update(dt, null);
  }

  updatePlay(dt, input) {
    // Clock first: a half ends on time, whatever is happening.
    this.halfElapsed += dt;
    this.clockGameSeconds += dt * (CLOCK_PER_HALF / HALF_SECONDS);
    if (this.halfElapsed >= HALF_SECONDS) {
      this.endHalf();
      return;
    }
    this.updateBodies(dt, input, false);
    this.resolveBallEvents();
  }

  updateBodies(dt, input, celebrating) {
    this.findCarrier();
    if (!celebrating) {
      this.driveHumanPlayer(dt, input);
      const ctx = {
        ball: this.ball,
        carrier: this.carrier,
        difficulty: this.difficulty,
        dt,
        sound: this.sound,
        humanPlayer: this.controlled,
        onShoot: (player) => { this.shotInFlight = { team: player.team.id }; },
      };
      runTeamAI(this.home, this.away, ctx);
      runTeamAI(this.away, this.home, ctx);
    }
    for (const player of this.allPlayers) player.update(dt);
    separatePlayers(this.allPlayers);
    this.applyDribblingAndTouches(dt);
    this.ball.update(dt, this.sound);
    this.checkKeeperSaves();
  }

  // Possession: the carrier is whoever has a slow ball at their feet.
  findCarrier() {
    const ball = this.ball;
    if (ball.z > 20 || ball.speed > 175) {
      this.carrier = null;
      return;
    }
    let nearest = null;
    let nearestDistance = Infinity;
    for (const player of this.allPlayers) {
      const distance = player.distanceTo(ball);
      if (distance < nearestDistance) { nearestDistance = distance; nearest = player; }
    }
    const controlRange = nearest.radius + BALL_RADIUS + 9;
    this.carrier = nearestDistance <= controlRange ? nearest : null;
    // The human always controls the home player nearest the ball.
    if (!this.controlled || this.controlled.team !== HOME_TEAM) this.controlled = this.home.players[4];
    if (this.carrier && this.carrier.team === HOME_TEAM) {
      this.controlled = this.carrier;
    } else {
      let best = null;
      let bestDistance = Infinity;
      for (const player of this.home.players) {
        if (player.isKeeper) continue;
        const distance = player.distanceTo(ball);
        if (distance < bestDistance) { bestDistance = distance; best = player; }
      }
      if (best && best !== this.controlled && this.carrier?.team === AWAY_TEAM) this.controlled = best;
    }
  }

  // First touches: a ball arriving at a player's feet is killed toward their
  // velocity, which is what makes passes receivable instead of bouncy.
  applyDribblingAndTouches(dt) {
    const ball = this.ball;
    for (const player of this.allPlayers) {
      if (ball.z > 22) continue;
      const distance = player.distanceTo(ball);
      const touchRange = player.radius + BALL_RADIUS + 5;
      if (distance > touchRange) continue;
      if (player.isKeeper) continue; // keepers are settled in checkKeeperSaves
      if (ball.speed > 300) {
        // Too hot to trap cleanly: it glances off the boot.
        ball.vx *= 0.55;
        ball.vy *= 0.55;
        continue;
      }
      if (this.carrier === player) {
        dribbleTouch(player, ball, dt);
      } else if (ball.speed < 150) {
        ball.vx += (player.vx - ball.vx) * Math.min(1, dt * 14);
        ball.vy += (player.vy - ball.vy) * Math.min(1, dt * 14);
      }
    }
  }

  // Keepers smother or parry what reaches them on the ground or low.
  checkKeeperSaves() {
    const ball = this.ball;
    for (const team of this.teams) {
      const keeper = team.players[0];
      const distance = keeper.distanceTo(ball);
      const reach = keeper.radius + BALL_RADIUS + (keeper.diveTimer > 0 ? 8 : 5);
      if (distance > reach || ball.z > 26) continue; // a lifted shot beats the smother
      const onTarget = this.shotInFlight !== null;
      if (ball.speed > 250) {
        // Parry: knock it wide of the goal, away from the centre.
        const awayY = ball.y < PITCH.centreY ? -1 : 1;
        ball.kickWithVelocity(ball.vx * -0.18, awayY * 300, 40, keeper);
        this.sound.kick(0.9);
      } else {
        ball.vx *= 0.4;
        ball.vy *= 0.4;
        ball.lastTouch = keeper;
      }
      if (onTarget) this.sound.nearMissGroan();
      this.shotInFlight = null;
    }
  }

  // ---- the human -----------------------------------------------------------

  driveHumanPlayer(dt, input) {
    const player = this.controlled;
    if (!player) return;
    const move = input.moveVector();
    player.sprinting = input.sprintHeld;
    if (move.x !== 0 || move.y !== 0) {
      const speed = player.topSpeed();
      player.applyVelocity(move.x * speed, move.y * speed, dt);
      player.facing = Math.atan2(move.y, move.x);
    } else {
      player.applyVelocity(0, 0, dt);
    }

    const isCarrier = this.carrier === player;

    // A released click is a pass to the cursor; a tap of Space/J is a pass to
    // the best-placed mate; a held click released is a rising shot.
    const passPoint = input.takePassRelease();
    if (passPoint && isCarrier && player.kickCooldown <= 0) {
      this.humanPass(player, passPoint.x, passPoint.y);
    }
    if (input.takeFlag('wantPassToMate') && isCarrier && player.kickCooldown <= 0) {
      const mate = choosePassTarget(player, this.home.players, this.away.players, this.home.attackDirection);
      if (mate) {
        const aimX = mate.x + mate.vx * TUNING.passLeadSeconds;
        const aimY = mate.y + mate.vy * TUNING.passLeadSeconds;
        this.ball.kickToward(aimX, aimY, TUNING.passSpeed, 0, player);
        player.kickCooldown = 0.35;
        this.sound.kick(0.4);
      }
    }
    const shot = input.takeShotRelease();
    if (shot && isCarrier && player.kickCooldown <= 0) {
      const charge = Math.min(1, shot.chargeSeconds / TUNING.shotChargeSeconds);
      const target = chooseShotTarget(player, this.away.players[0], this.home.attackDirection, 4);
      const aimY = player.y + (shot.y - player.y) * 0.25 + (target.y - player.y) * 0.4;
      const goalX = this.home.attackDirection > 0 ? PITCH.right : PITCH.left;
      const power = TUNING.shotMinPower + charge * (TUNING.shotMaxPower - TUNING.shotMinPower);
      const lift = TUNING.shotLiftPerPower * (0.35 + charge * 0.75);
      this.ball.kickToward(goalX, aimY, power, lift, player);
      player.kickCooldown = 0.6;
      this.shotInFlight = { team: 'home' };
      this.sound.kick(0.5 + charge * 0.5);
    }
    if (input.takeFlag('wantTackle') && !isCarrier) {
      if (attemptTackle(player, this.ball, this.carrier)) this.sound.kick(0.3);
    }
  }

  humanPass(player, targetX, targetY) {
    // Pass toward the cursor, leading the team-mate nearest that point so the
    // ball arrives at feet rather than behind them.
    let receiver = null;
    let receiverDistance = 130;
    for (const mate of this.home.players) {
      if (mate === player || mate.isKeeper) continue;
      const distance = Math.hypot(mate.x - targetX, mate.y - targetY);
      if (distance < receiverDistance) { receiverDistance = distance; receiver = mate; }
    }
    let aimX = targetX;
    let aimY = targetY;
    if (receiver) {
      aimX = receiver.x + receiver.vx * TUNING.passLeadSeconds;
      aimY = receiver.y + receiver.vy * TUNING.passLeadSeconds;
    }
    const distance = Math.hypot(aimX - player.x, aimY - player.y);
    const speed = Math.min(560, Math.max(260, distance * 1.9));
    this.ball.kickToward(aimX, aimY, speed, 0, player);
    player.kickCooldown = 0.3;
    this.sound.kick(0.45);
  }

  // ---- goals, restarts, halves ----------------------------------------------

  resolveBallEvents() {
    for (const event of this.ball.events) {
      if (this.phase !== PHASES.PLAY) return;
      if (event === 'goal-left' || event === 'goal-right') {
        this.onGoal(event === 'goal-right' ? this.home : this.away);
        return;
      }
      this.onOutOfBounds(event);
    }
    if (this.ball.speed < 60) this.shotInFlight = null;
  }

  onGoal(scoringTeam) {
    const scorer = this.ball.lastTouch && this.ball.lastTouch.team === scoringTeam.def
      ? this.ball.lastTouch
      : scoringTeam.players[4];
    this.score[scoringTeam.def.id] += 1;
    this.scorers.push({ name: scorer.name, teamId: scoringTeam.def.id, minute: this.minuteNow });
    this.lastScorer = scorer;
    this.celebration = { team: scoringTeam, scorer, atGameSeconds: this.clockGameSeconds };
    this.phase = PHASES.GOAL;
    this.phaseTimer = CELEBRATION_SECONDS;
    this.shotInFlight = null;
    for (const player of scoringTeam.players) player.celebrating = CELEBRATION_SECONDS;
    this.sound.whistle(1);
    this.sound.goalRoar();
  }

  onOutOfBounds(event) {
    const ball = this.ball;
    const lastTeam = ball.lastTouch ? ball.lastTouch.team : HOME_TEAM;
    if (event === 'out-left' || event === 'out-right') {
      const atLeft = event === 'out-left';
      // The side defending this goal line: when home attacks right (+1),
      // home defends the left line and away defends the right one.
      const defendingTeam = atLeft
        ? (this.home.attackDirection > 0 ? this.home : this.away)
        : (this.home.attackDirection > 0 ? this.away : this.home);
      // Goal kick if the attackers touched it last, corner if defenders did.
      const attackersTouchedLast = lastTeam !== defendingTeam.def;
      if (attackersTouchedLast) {
        // Goal kick: keeper's ball, placed in the box.
        const keeper = defendingTeam.players[0];
        ball.placeAt(keeper.x + defendingTeam.attackDirection * 30, PITCH.centreY + (ball.y < PITCH.centreY ? -40 : 40));
        ball.lastTouch = keeper;
      } else {
        // Corner: attacking team restarts from the nearest corner arc.
        const cornerX = atLeft ? PITCH.left + 12 : PITCH.right - 12;
        const cornerY = ball.y < PITCH.centreY ? PITCH.top + 12 : PITCH.bottom - 12;
        ball.placeAt(cornerX, cornerY);
        const attackingTeam = defendingTeam === this.home ? this.away : this.home;
        const taker = nearestOutfield(attackingTeam, ball);
        if (taker) { taker.x = cornerX - attackingTeam.attackDirection * 14; taker.y = cornerY; }
      }
    } else {
      // Throw-in: nearest opponent of the last toucher takes it from the line.
      const lineY = event === 'out-top' ? PITCH.top + 6 : PITCH.bottom - 6;
      ball.placeAt(Math.max(PITCH.left + 10, Math.min(PITCH.right - 10, ball.x)), lineY);
      const throwingTeam = lastTeam === HOME_TEAM ? this.away : this.home;
      const taker = nearestOutfield(throwingTeam, ball);
      if (taker) {
        taker.x = ball.x;
        taker.y = lineY + (event === 'out-top' ? 14 : -14);
        // A simple thrown ball: infield, toward a team-mate.
        const mate = throwingTeam.players[3];
        ball.kickToward(mate.x, mate.y, 300, 30, taker);
      }
    }
    this.phase = PHASES.KICKOFF; // brief freeze, positions hold
    this.phaseTimer = RESTART_FREEZE_SECONDS * 0.6;
  }

  endHalf() {
    this.sound.whistle(3);
    if (this.half === 1) {
      this.phase = PHASES.HALF_TIME;
      this.phaseTimer = 0;
    } else {
      this.phase = PHASES.FULL_TIME;
    }
  }

  // Called from the half-time panel's button / Enter key.
  startSecondHalf() {
    this.half = 2;
    this.home.attackDirection = -1;
    this.away.attackDirection = 1;
    this.kickoffTeam = this.away;
    this.beginHalf();
    this.sound.whistle(1);
  }

  get resultText() {
    if (this.score.home > this.score.away) return `${HOME_TEAM.name} win`;
    if (this.score.away > this.score.home) return `${AWAY_TEAM.name} win`;
    return 'Honours even — a draw';
  }
}

function nearestOutfield(team, point) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of team.players) {
    if (player.isKeeper) continue;
    const distance = Math.hypot(player.x - point.x, player.y - point.y);
    if (distance < bestDistance) { bestDistance = distance; best = player; }
  }
  return best;
}
