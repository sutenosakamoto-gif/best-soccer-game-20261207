// main.js — boot and wiring: builds the match, the renderer, the input and
// the sound engine; runs the fixed-timestep loop; keeps the DOM HUD
// (scoreboard, clock, stamina and shot-power meters) and the overlay panels
// (title, goal banner, half time, full time, pause) in step with the match
// phase. With ?shot=<name> in the URL it instead poses one scripted scene
// for the screenshot tool and flags when it is ready.

import { TUNING } from './config.js';
import { SoundEngine } from './audio.js';
import { InputState } from './input.js';
import { Match, PHASES } from './match.js';
import { Renderer } from './render.js';
import { readShotRequest, applyShotScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const sound = new SoundEngine();
const input = new InputState(canvas);
const match = new Match(sound);
const renderer = new Renderer(ctx);

// A handle for automated play-tests and debugging in a browser console.
window.__match = match;
window.__renderer = renderer;

const hud = {
  scoreboard: element('scoreboard'),
  scoreHome: element('score-home'),
  scoreAway: element('score-away'),
  clock: element('clock'),
  halfLabel: element('half-label'),
  meters: element('meters'),
  staminaFill: element('stamina-fill'),
  staminaName: element('stamina-name'),
  powerFill: element('power-fill'),
  hint: element('hint'),
  title: element('title-screen'),
  goalBanner: element('goal-banner'),
  goalDetail: element('goal-detail'),
  halfTime: element('halftime-screen'),
  fullTime: element('fulltime-screen'),
  pause: element('pause-screen'),
};

function element(id) {
  return document.getElementById(id);
}

// Audio may only start on a user gesture; any first press unlocks it.
window.addEventListener('pointerdown', () => sound.unlock(), { once: false });
window.addEventListener('keydown', () => sound.unlock(), { once: false });

// ---- menu wiring -----------------------------------------------------------

for (const button of document.querySelectorAll('#difficulty-row button')) {
  button.addEventListener('click', () => {
    for (const other of document.querySelectorAll('#difficulty-row button')) other.classList.remove('selected');
    button.classList.add('selected');
    match.setDifficulty(button.dataset.difficulty);
  });
}
element('start-button').addEventListener('click', () => { sound.unlock(); beginMatch(); });
element('second-half-button').addEventListener('click', () => match.startSecondHalf());
element('again-button').addEventListener('click', () => showTitle());
element('resume-button').addEventListener('click', () => {
  match.phase = match.phaseBeforePause ?? PHASES.PLAY;
  match.phaseBeforePause = null;
});

function beginMatch() {
  match.startMatch();
}

function showTitle() {
  match.phase = PHASES.TITLE;
  match.resetPositions(match.home);
}

// Enter/Space drive the panels when a button is not focused.
function drivePanelsFromKeys() {
  if (!input.takeFlag('wantConfirm')) return;
  if (match.phase === PHASES.TITLE) beginMatch();
  else if (match.phase === PHASES.HALF_TIME) match.startSecondHalf();
  else if (match.phase === PHASES.FULL_TIME) showTitle();
}

// ---- HUD -------------------------------------------------------------------

function scorersText() {
  if (match.scorers.length === 0) return 'No goals yet.';
  return match.scorers
    .map((goal) => `${goal.name} ${goal.minute}' (${goal.teamId === 'home' ? 'HAR' : 'SUM'})`)
    .join(' · ');
}

function refreshHud() {
  const inMatch = match.phase !== PHASES.TITLE;
  hud.scoreboard.classList.toggle('hidden', !inMatch);
  hud.meters.classList.toggle('hidden', !inMatch);
  hud.hint.classList.toggle('hidden', !inMatch);
  hud.scoreHome.textContent = String(match.score.home);
  hud.scoreAway.textContent = String(match.score.away);
  hud.clock.textContent = match.clockText;
  hud.halfLabel.textContent = match.phase === PHASES.FULL_TIME ? 'FULL TIME' : match.half === 1 ? '1ST HALF' : '2ND HALF';

  const controlled = match.controlled;
  if (controlled) {
    hud.staminaFill.style.width = `${Math.round(controlled.stamina)}%`;
    hud.staminaFill.style.background = controlled.stamina < 25 ? '#d9604f' : '#57c96b';
    hud.staminaName.textContent = controlled.name;
  }
  const charge = input.shotChargeFraction(TUNING.shotChargeSeconds);
  hud.powerFill.style.width = `${Math.round(charge * 100)}%`;

  hud.title.classList.toggle('hidden', match.phase !== PHASES.TITLE);
  hud.pause.classList.toggle('hidden', match.phase !== PHASES.PAUSED);

  const showGoal = match.phase === PHASES.GOAL && match.celebration;
  hud.goalBanner.classList.toggle('hidden', !showGoal);
  if (showGoal) {
    hud.goalDetail.textContent = `${match.celebration.scorer.name} ${match.minuteNow}' — ${match.score.home}–${match.score.away}`;
    if (!refreshHud.eruptedFor || refreshHud.eruptedFor !== match.celebration) {
      refreshHud.eruptedFor = match.celebration;
      renderer.erupt();
    }
  }

  const showHalfTime = match.phase === PHASES.HALF_TIME;
  hud.halfTime.classList.toggle('hidden', !showHalfTime);
  if (showHalfTime) {
    document.querySelector('.ht-home').textContent = String(match.score.home);
    document.querySelector('.ht-away').textContent = String(match.score.away);
    element('halftime-scorers').textContent = scorersText();
  }

  const showFullTime = match.phase === PHASES.FULL_TIME;
  hud.fullTime.classList.toggle('hidden', !showFullTime);
  if (showFullTime) {
    document.querySelector('.ft-home').textContent = String(match.score.home);
    document.querySelector('.ft-away').textContent = String(match.score.away);
    element('fulltime-scorers').textContent = scorersText();
    element('fulltime-result').textContent = match.resultText;
  }
}

// ---- the loop ----------------------------------------------------------------

const shotRequest = readShotRequest();
if (shotRequest) {
  // Screenshot mode: pose the scene, hide the menus, animate only the
  // rendering (crowd, confetti) and flag readiness for the capture tool.
  applyShotScene(match, renderer, shotRequest.name);
  refreshHud();
  hud.title.classList.add('hidden');
  let frames = 0;
  const poseFrame = () => {
    renderer.draw(match, input, 1 / 60);
    frames++;
    if (frames === 40) window.__shotReady = true;
    if (frames < 240) requestAnimationFrame(poseFrame);
  };
  requestAnimationFrame(poseFrame);
} else {
  let lastTimestamp = performance.now();
  let accumulator = 0;
  const STEP = 1 / 120;
  const frame = (timestamp) => {
    const frameSeconds = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;
    accumulator += frameSeconds;
    while (accumulator >= STEP) {
      drivePanelsFromKeys();
      match.update(STEP, input);
      accumulator -= STEP;
    }
    renderer.draw(match, input, frameSeconds);
    refreshHud();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
