// shots.js — scripted scenes for the entry's screenshots. A URL like
// ?shot=action freezes the game into a truthful mid-match moment (real
// players, real ball, the real scoreboard state) that a screenshot tool can
// render. Every scene is built from the game's own state — positions, score,
// clock, scorers — never from a drawn mock-up. Scenes: action (an attack in
// motion), goal (a rising shot beating the keeper), celebrate (the moment
// after it goes in), fulltime (the result screen's state).

import { PITCH } from './config.js';
import { PHASES } from './match.js';

export function readShotRequest() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name) return null;
  return { name, seed: Number(params.get('seed') ?? 1) };
}

export function applyShotScene(match, renderer, name) {
  switch (name) {
    case 'action': sceneAction(match); return true;
    case 'goal': sceneGoal(match); return true;
    case 'celebrate': sceneCelebrate(match, renderer); return true;
    case 'fulltime': sceneFullTime(match); return true;
    default: return false;
  }
}

function put(player, x, y, facing = null) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  if (facing !== null) player.facing = facing;
}

function faceBall(player, ball) {
  player.facing = Math.atan2(ball.y - player.y, ball.x - player.x);
}

// First half, 27:36, Harbour 1–0 up and attacking the right goal again:
// Reyes carries the ball at the edge of the final third, Tanaka runs beyond
// him, two Rovers close in and Vance guards his near post.
function sceneAction(match) {
  match.phase = PHASES.PLAY;
  match.half = 1;
  match.clockGameSeconds = 27 * 60 + 36;
  match.halfElapsed = 49;
  match.score = { home: 1, away: 0 };
  match.scorers = [{ name: 'Tanaka', teamId: 'home', minute: 12 }];
  const [harbour, rovers] = [match.home.players, match.away.players];
  const ball = match.ball;
  ball.placeAt(884, 332);
  put(harbour[0], 130, 358);
  put(harbour[1], 470, 452);
  put(harbour[2], 520, 268);
  put(harbour[3], 706, 428, 0.3);
  put(harbour[4], 848, 348, 0.05);
  put(rovers[0], 1152, 344);
  put(rovers[1], 952, 292);
  put(rovers[2], 996, 438);
  put(rovers[3], 756, 372);
  put(rovers[4], 1012, 356);
  for (const player of match.allPlayers) faceBall(player, ball);
  harbour[4].facing = 0.05;
  match.carrier = harbour[4];
  match.controlled = harbour[4];
  match.lastScorer = null;
}

// 41:12: Reyes lets fly from the edge of the box. The ball is rising over
// Vance's dive, bound for the top corner — the shot the crowd is gasping at.
function sceneGoal(match) {
  match.phase = PHASES.PLAY;
  match.half = 1;
  match.clockGameSeconds = 41 * 60 + 12;
  match.halfElapsed = 74;
  match.score = { home: 1, away: 0 };
  match.scorers = [{ name: 'Tanaka', teamId: 'home', minute: 12 }];
  const [harbour, rovers] = [match.home.players, match.away.players];
  const ball = match.ball;
  ball.placeAt(1086, 322);
  ball.vx = 540;
  ball.vy = -34;
  ball.z = 27;
  ball.vz = 26;
  ball.lastTouch = harbour[4];
  put(harbour[0], 130, 350);
  put(harbour[1], 560, 470);
  put(harbour[2], 610, 240);
  put(harbour[3], 880, 452, 0.2);
  put(harbour[4], 978, 352, 0);
  put(rovers[0], 1156, 396); // Vance, beaten low while the ball goes high
  rovers[0].diveTimer = 0.45;
  put(rovers[1], 1006, 268);
  put(rovers[2], 1030, 452);
  put(rovers[3], 830, 350);
  put(rovers[4], 930, 300);
  for (const player of match.allPlayers) faceBall(player, ball);
  match.shotInFlight = { team: 'home' };
  match.controlled = harbour[4];
}

// Seconds later: 2–0. The ball sits in the net, Reyes wheels away jumping,
// team-mates converge, and the renderer lets the confetti loose.
function sceneCelebrate(match, renderer) {
  match.phase = PHASES.GOAL;
  match.phaseTimer = 3;
  match.half = 1;
  match.clockGameSeconds = 41 * 60 + 58;
  match.halfElapsed = 76;
  match.score = { home: 2, away: 0 };
  match.scorers = [
    { name: 'Tanaka', teamId: 'home', minute: 12 },
    { name: 'Reyes', teamId: 'home', minute: 42 },
  ];
  const [harbour, rovers] = [match.home.players, match.away.players];
  const ball = match.ball;
  ball.placeAt(PITCH.right + 16, PITCH.centreY - 12);
  put(harbour[0], 132, 356);
  put(harbour[1], 700, 470);
  put(harbour[2], 760, 250);
  put(harbour[3], 960, 430, -0.4);
  put(harbour[4], 1052, 330, 2.6);
  put(rovers[0], 1150, 402);
  put(rovers[1], 990, 262);
  put(rovers[2], 1010, 460);
  put(rovers[3], 820, 356);
  put(rovers[4], 905, 300);
  match.celebration = { team: match.home, scorer: harbour[4], atGameSeconds: match.clockGameSeconds };
  match.lastScorer = harbour[4];
  for (const player of match.home.players) player.celebrating = 3;
  renderer.erupt();
}

// The whistle has gone: Harbour Athletic 2, Summit Rovers 1, and the scorers
// list tells the story of the match.
function sceneFullTime(match) {
  match.phase = PHASES.FULL_TIME;
  match.half = 2;
  match.clockGameSeconds = 90 * 60;
  match.score = { home: 2, away: 1 };
  match.scorers = [
    { name: 'Tanaka', teamId: 'home', minute: 12 },
    { name: 'Reyes', teamId: 'home', minute: 42 },
    { name: 'Silva', teamId: 'away', minute: 78 },
  ];
  const ball = match.ball;
  ball.placeAt(PITCH.centreX + 60, PITCH.centreY + 24);
  match.home.players.forEach((player, i) => put(player, 420 + i * 46, 300 + (i % 2) * 90));
  match.away.players.forEach((player, i) => put(player, 800 - i * 40, 320 + (i % 2) * 80));
}
