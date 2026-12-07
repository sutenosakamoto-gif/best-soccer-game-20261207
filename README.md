# Harbour v Summit — Five-a-Side

[![Competition](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/sutenosakamoto-gif/best-soccer-game-20261207/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/sutenosakamoto-gif/best-soccer-game-20261207/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

An original five-a-side football game for the desktop browser, entered in
[make.fun's best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600).
Harbour Athletic (teal) host Summit Rovers (amber) over two halves in a
striped, floodlit bowl with a crowd that bounces when the ball nears a goal
and erupts when it crosses the line.

## Play it

Serve the `game/` folder with any static file server and open `index.html`
in desktop Chrome — no build step, no network requests:

```
cd game && python3 -m http.server 8080   # then open http://localhost:8080
```

## What is in the game

- A complete match: title screen with three difficulties (Amateur / Pro /
  Legend), kickoff, two 45-minute halves on a fast stadium clock, half time,
  full time with the scorers list, and play-again.
- Mouse-aimed passing that leads the receiver, click passes to the cursor,
  and hold-and-release rising shots whose height you read from the ball's
  shadow.
- Shaping a move is rewarded: team-mates make runs and offer lanes, the
  nearest opponent presses the carrier while a second contains, and sprinting
  drains a stamina meter that slows tired legs.
- Both keepers guard their line on an arc, rush loose balls in the box and
  dive at shots; parries, post pings, throw-ins, corners and goal kicks are
  all in.
- Sound is synthesised live with WebAudio — boot thumps, the referee's
  whistle, woodwork pings and a crowd bed that swells on goals. No audio
  files, no external assets, no copied names or art.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move the highlighted player |
| Shift | Sprint (drains stamina) |
| Mouse | Aim |
| Click | Pass toward the cursor |
| Hold click, release | Charged rising shot |
| Space / J | Pass to the best-placed team-mate |
| X / L | Tackle |
| P / Esc | Pause |
| M | Mute |

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the make.fun dossier library, as the kit ships it.
- `game/` — the game itself: `index.html` plus one module per job under
  `src/` (config, input, audio, ball, players, ai, match, render, shots,
  main).
- `screenshots/` — four renders of the game in a browser: an attack in
  motion, a rising shot beating the keeper, the goal celebration, and the
  full-time screen.

## License

MIT — see `LICENSE`.
