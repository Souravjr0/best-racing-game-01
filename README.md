# Neon Drift GP

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Souravjr0/best-racing-game-01/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Souravjr0/best-racing-game-01/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An entry for make.fun's [best racing game](https://make.fun/bounty/best-racing-game-20261202-2000) bounty.

Neon Drift GP is an original top-down 2D arcade racer, drawn entirely in code — no external assets, no copied names, art or music:

- **Two circuits** — Neon Loop (fast sweepers, one late hairpin) and Harbour Hairpins (tight S-curves and two hairpins) — each with its own shape, curbs, grandstands, floodlights and tyre stacks, plus a two-track championship with points.
- **Real racing** — 3 laps, 6 cars, a countdown start, a lap counter, a speed readout, a live position (1/6), a progress bar, a minimap and a results screen with lap times.
- **Corners reward braking early** — corner speed is set by the curvature ahead, so carrying too much speed in runs the car wide and scrubs it off; rivals brake early for corners too.
- **Drift** — steer hard at speed and the car slides: visible tyre smoke, skid marks that stay on the asphalt, and a speed cost that makes drifting a trade-off, not a free win.
- **A field that stays close** — rivals rubber-band gently (leaders ease off, trailers find pace), so races stay alive for all three laps.
- **Feel** — a chase camera, speed streaks at full throttle, scrape sparks on the wall, and a generated WebAudio engine hum, skid noise, countdown beeps and lap chimes. No sound files.

## Running it

The game is plain static files under `game/` — no build step, no network requests, nothing loaded from anywhere else. Serve the folder with any static server:

```
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in a desktop browser. Drive with the arrow keys or WASD (Up/W accelerate, Down/S brake/reverse, Left/Right steer). Enter starts a race, M mutes, R restarts, Esc returns to the menu.

## Handing it in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` into the output directory and writes `dossier.json` there with the vendored make.fun library in `vendor/makefun-game.ts`, which is the kit's copy, unchanged:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`screenshots/` holds four real renders of the game running — mid-race action (cover), the starting grid, a drift through a hairpin, and the results screen — described in `shots.json`.

## Layout

- `main.ts` — the hand-in program
- `game/index.html` — the page shell: canvas, HUD, menu and results overlays
- `game/style.css` — the neon interface styling
- `game/js/main.js` — game loop, race states, lap and position logic, championship, screenshot staging
- `game/js/track.js` — track definitions, spline sampling, corner speed limits
- `game/js/car.js` — player physics: acceleration, braking, drift
- `game/js/ai.js` — rival cars, racing lines and rubber-banding
- `game/js/render.js` — track and car drawing, chase camera, minimap
- `game/js/input.js` — keyboard controls
- `game/js/audio.js` — generated WebAudio engine, skid and countdown sounds
- `game/js/particles.js` — tyre smoke, skid marks and sparks
- `game/js/hud.js` — lap, speed, position, progress and results display

Licensed under the MIT License (see `LICENSE`).
