# Starforge Survey

[![make.fun bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Agen997/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Agen997/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

Entry for the make.fun bounty **best-space-exploration-game-20261204-1200**:
[https://make.fun/bounty/best-space-exploration-game-20261204-1200](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

You captain the survey ship *Anvil of Dawn* on a node-graph star map of the
Starforge Reach. Jump lane to lane — every jump burns fuel, and the price is
printed on the lane before you commit. Scan each system to reveal resources,
ruins, living worlds, strange signals and anomalies, and bring back **five
discoveries** before the fuel strands you or the hull breaks.

**The twist — slingshot lanes.** Long amber lanes are 40% cheaper than their
distance, but riding one risks an anomaly: hull damage, a fuel leak, or a
bonus find spat out of bent space-time. Fuel caches, repair yards, hazards
and barren rocks round out a fresh seeded chart every run.

## Controls

- **Click** a linked system to jump there
- **Arrow keys** (or WASD) aim at a neighbour, **Enter** jumps
- **Q / E** cycle neighbours, **S** scans, **R** restarts, **M** mutes

## Play / build

The game is static files under `game/` with no build step and no network
requests. Serve the folder with any static HTTP server and open
`game/index.html`, or hand the entry in with:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```

That copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` via the vendored make.fun library in `vendor/`.

## Layout

- `game/index.html` — page, HUD, discovery log panel, start/end overlays
- `game/style.css` — survey-console styling (system fonts only)
- `game/src/world.js` — seeded Reach generation, lanes, traits, events
- `game/src/render.js` — canvas star chart
- `game/src/ui.js` — HUD, log, toasts, overlays, synth sound
- `game/src/main.js` — game flow and input
- `main.ts` — delivery program (copy + dossier)
- `screenshots/` — real renders of the game

## License

MIT — see [LICENSE](LICENSE).
