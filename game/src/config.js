// config.js — every fixed number the game is tuned by: pitch geometry, team
// colours, match timing and the difficulty table. Nothing else in the game
// hard-codes a dimension; render, physics and AI all read from here.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

// The playing surface, in canvas pixels. The apron outside it carries the
// running track and the crowd stands drawn by render.js.
export const PITCH = {
  left: 100,
  top: 84,
  right: 1180,
  bottom: 636,
};
PITCH.width = PITCH.right - PITCH.left;
PITCH.height = PITCH.bottom - PITCH.top;
PITCH.centreX = (PITCH.left + PITCH.right) / 2;
PITCH.centreY = (PITCH.top + PITCH.bottom) / 2;

export const GOAL = {
  mouthHalf: 64, // the opening spans centreY ± mouthHalf
  depth: 30, // how far the net box sticks out beyond the goal line
  postRadius: 5,
};

export const BALL_RADIUS = 7;
export const PLAYER_RADIUS = 13;
export const KEEPER_RADIUS = 14;

// Match shape: two halves. A half lasts HALF_SECONDS of real time while the
// stadium clock shows a full 45 minutes, so the clock runs fast on purpose.
export const HALF_SECONDS = 80;
export const CLOCK_PER_HALF = 45 * 60; // game-seconds shown per half
export const CELEBRATION_SECONDS = 3.2;
export const RESTART_FREEZE_SECONDS = 0.9;

export const HOME_TEAM = {
  id: 'home',
  name: 'Harbour Athletic',
  short: 'HAR',
  shirt: '#0e7c86',
  shirtStripe: '#ffffff',
  shorts: '#ffffff',
  socks: '#0e7c86',
  keeperShirt: '#f2c230',
};

export const AWAY_TEAM = {
  id: 'away',
  name: 'Summit Rovers',
  short: 'SUM',
  shirt: '#e8a020',
  shirtStripe: '#20222a',
  shorts: '#20222a',
  socks: '#e8a020',
  keeperShirt: '#7ac74f',
};

// Player names, invented for this game. Index 0 is the keeper, 1..4 outfield.
export const HOME_NAMES = ['Marsh', 'Okafor', 'Lindqvist', 'Tanaka', 'Reyes'];
export const AWAY_NAMES = ['Vance', 'Kowalski', 'Mensah', 'Petrov', 'Silva'];

// Formation spots as fractions of the pitch, for a team attacking +x.
// [x from own goal line, y across the pitch]. Keeper first.
export const FORMATION = [
  [0.045, 0.50],
  [0.24, 0.26],
  [0.24, 0.74],
  [0.47, 0.50],
  [0.68, 0.50],
];
export const ROLES = ['keeper', 'defender', 'defender', 'midfielder', 'forward'];

// Difficulty scales the away AI and both keepers' reactions. The human always
// plays Harbour Athletic (home).
export const DIFFICULTIES = {
  amateur: { label: 'Amateur', aiSpeed: 0.8, aiPress: 0.55, aiShootDelay: 0.9, keeperSkill: 0.55, aiPassError: 26 },
  pro: { label: 'Pro', aiSpeed: 0.97, aiPress: 0.8, aiShootDelay: 0.55, keeperSkill: 0.78, aiPassError: 14 },
  legend: { label: 'Legend', aiSpeed: 1.12, aiPress: 1.0, aiShootDelay: 0.32, keeperSkill: 0.93, aiPassError: 7 },
};

export const TUNING = {
  playerWalkSpeed: 148,
  playerSprintSpeed: 218,
  playerAcceleration: 620,
  dribbleTouchDistance: 19, // ball sits this far ahead of the carrier
  dribbleTouchCooldown: 0.16,
  passSpeed: 430,
  passLeadSeconds: 0.32, // passes are played this far ahead of the receiver
  shotMinPower: 380,
  shotMaxPower: 860,
  shotChargeSeconds: 0.85, // hold this long for a full-power shot
  shotLiftPerPower: 150, // vertical speed a full-power shot leaves with
  tackleRange: 24,
  tackleCooldown: 0.55,
  staminaDrainPerSecond: 26,
  staminaRegenPerSecond: 15,
  staminaSprintFloor: 12, // below this, sprinting gives no extra pace
  ballFriction: 0.42, // fraction of ground speed kept per second is 1-this*dt-ish (see ball.js)
  ballAirDrag: 0.12,
  ballGravity: 340,
  ballBounceKeep: 0.55,
  keeperReach: 24,
  crowdRows: 7,
};
