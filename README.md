# 🔧 Junkyard Tinker — a physics sandbox game

[![Competition](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/alle890302/physics-sandbox-game/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/alle890302/physics-sandbox-game/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)

**Junkyard Tinker** is a 2D physics sandbox: build structures and vehicles from
scrap parts, then run the simulation and watch them work — or fall apart.

## Play

- **Build** from the toolbar: beams, wheels, ropes, balloons, thrusters,
  weights and springs. Drag on the yard to place; parts snap to each other,
  so a beam end welds to whatever it touches.
- **Run** the simulation with Space. Gravity, wind, collisions, buoyancy and
  breakable beams do the rest. A beam stretched too far **snaps** — rebuild
  it shorter, or brace it.
- **Goals beyond free play**: 3 challenge levels + Free Play.
  1. **Cargo Run** — haul the crate to the green flag (16 parts).
  2. **Tower Topple** — knock 6 of 9 scrap blocks off their tower (16 parts).
  3. **Balloon Raft** — keep the cargo afloat above the pond for 10 s (12 parts).
  4. **Free Play** — the whole yard, no budget, no goal.

## Controls

| Input | Action |
|---|---|
| Mouse drag | Place beam / rope / spring (or click for wheel, balloon, thruster, weight) |
| Right-click a part | Delete it |
| `1`–`7` | Select part |
| `Space` | Run / pause the simulation |
| `R` | Reset the yard |
| `Q` / `E` | Rotate the thruster aim |
| `G` | Toggle grid snap |
| `←` `→` `↑` `↓` | Nudge the last-placed part (Shift = 1 px) |
| `Del` | Delete the part under the mouse |

## How it works

- **Physics** (`game/src/physics.js`): a small deterministic Verlet engine —
  particles + distance constraints (rigid beams, pull-only ropes, soft
  springs, welds), solved 8× per fixed 1/60 s step, with ground-segment,
  static-box and circle collisions. No Euler integrator: stacked beams stay
  calm. Wind, water buoyancy and thruster forces are applied per particle.
- **Parts** (`game/src/parts.js`): one builder per part type, with snap/weld
  placement and a per-part cost for level budgets.
- **Levels** (`game/src/levels.js`): ground profiles, goal objects and win
  checks, one function per level.
- **Rendering** (`game/src/render.js`): procedural textures (wood grain,
  rusted metal, balloon canvas) made once from a seeded RNG, a parallax
  junkyard skyline at sunset, dust / spark / splash effects, stress glow on
  strained beams, force arrows for wind and thrusters.
- **Shots** (`game/src/shots.js`): deterministic `?shot=cover|tower|raft|free`
  scenes — a scripted contraption, a fixed number of sim steps, one frozen
  frame, so every screenshot is reproducible.

## Run it

Serve `game/` with any static server and open `index.html` in desktop
Chrome — no build step, no network requests, everything is a file under
`game/`. Screenshot scenes: `index.html?shot=cover` (and `tower`, `raft`,
`free`). Scripted play-through selftest: `index.html?selftest=1`.

## Hand-in

`main.ts` (Node 22, stdlib only) copies `game/` + `screenshots/` to
`/output` and writes `/output/dossier.json` with the vendored
`vendor/makefun-game.ts`. It never removes the output directory.

## License

MIT — see [LICENSE](LICENSE).
