<div align="center">
  <img src="build/icon.png" width="128" alt="Aetheria app icon" />
  <h1>AETHERIA</h1>
  <p><strong>Escape the Rift.</strong> A side-scrolling vehicle survival game set in the shattered world of Etheria.</p>
  <p>
    <a href="https://github.com/Obi420-og/Aetheria/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Obi420-og/Aetheria/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="https://github.com/Obi420-og/Aetheria/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Obi420-og/Aetheria?display_name=tag" /></a>
    <img alt="Platforms" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-67f2ff" />
    <img alt="License" src="https://img.shields.io/badge/license-MIT-b37bff" />
  </p>
</div>

Aetheria is an **Earn to Die-inspired** driving-survival game rebuilt from first principles. Drive a convoy of 30 hand-assembled aether vehicles across six broken routes, smash rift creatures and crystal barricades, earn Aether Shards, and spend them in the garage on upgrade tiers or a new machine before the world folds in behind you.

Every game system is **custom-built in JavaScript, Canvas 2D and Web Audio** — including the fixed-step physics, the vehicle/upgrade engine, the economy simulator, the adaptive music mixer, and the retained-mode UI. The only runtime dependency is Electron, and it is used purely as a desktop shell that serves the browser build and opens a window.

![Aetheria main menu](preview/menu.png)

| | |
|---|---|
| ![Gameplay](preview/play.png) | ![Garage](preview/garage.png) |
| ![Route select](preview/levels.png) | ![Results](preview/results.png) |

## Download

Cross-platform installers are built by GitHub Actions on every `v*` tag and attached to the [latest GitHub release](https://github.com/Obi420-og/Aetheria/releases/latest).

| Platform | Artifacts |
|---|---|
| Windows 10/11 (x64) | `Aetheria-Setup-<version>-x64.exe` (NSIS installer) |
| Linux (x64) | `Aetheria-<version>-x86_64.AppImage`, `Aetheria-<version>-x64.tar.gz` |
| macOS (x64 + Apple Silicon) | `Aetheria-<version>-mac-x64.dmg`, `Aetheria-<version>-mac-arm64.dmg`, plain `.zip` builds |

The builds are unsigned (this is a hobby project without paid code-signing certificates):
- **Windows:** if SmartScreen appears, choose *More info → Run anyway*.
- **macOS:** right-click the app → *Open* the first time, or remove quarantine (`xattr -dr com.apple.quarantine /Applications/Aetheria.app`). Add the app to Privacy & Security → Open Anyway if Gatekeeper blocks it.
- **Linux:** `chmod +x Aetheria-*.AppImage` before launching.

## Play in the browser

Requires **Node.js 20+**.

```bash
npm install
npm start
# → http://127.0.0.1:8123/src/index.html
```

The same files run in the Electron desktop shell:

```bash
npm run desktop
```

> In sandboxed CI/dev containers Electron needs `--no-sandbox` to start its Chromium child processes; normal desktop sessions do not. The packaged apps do not disable the Chromium sandbox.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate | `→` or `D` | `RT` / `RB` / right trigger |
| Brake / reverse | `←` or `A` | `LT` / `LB` |
| Aether ability | `Space`, `W` or `↑` | `A` / `X` |
| Pause | `Esc` or `P` | `Start` |
| Restart route | `R` | `Y` |
| Menus | Arrow keys + `Enter`, `Esc` | D-pad / left stick + `A`, `B` |

Each vehicle has one of five abilities, shown in the garage and HUD: **Aether Jump** (instant hop), **Phase Boost** (forward thrust), **Rift Glide** (slow descent), **Aegis Shield** (damage immunity window) and **Ram Drive** (thrust + heavy damage resistance). Abilities cost charge that regenerates over time; the **Core Capacitor** upgrade makes it stronger and faster.

## What is in the box

- **Custom core engine** — fixed 1/120 s timestep, scene manager with fades, deterministic 2D rigid-body vehicle physics, camera, adaptive save migration, procedural asset pipeline, ECS particle store, input layer with fast-tap edge detection, keyboard/pointer/touch/gamepad support.
- **30 vehicles across 6 tiers** — rovers, crawlers, skimmers, haulers, tanks, racers and sleds, each with unique stats, silhouettes, palettes, attachments, ability, upgrade caps, cost factor and effect affinities. Everything is defined in `data/vehicles.json`.
- **6 routes** — Cinder Flats, Glassfall Ridge, Sporeweald, Shattered Causeway, Rift Meridian and The Hollow Crown. Handcrafted segment lists are expanded by a seeded heightfield generator into hills, rough ground and ramp-gap-ramp rift jumps, with creatures and breakable crystals placed on solid ground.
- **Economy engine + simulation** — Aether Shards from distance, kills, route clears and first clears; five upgrade tracks with geometric cost scaling; per-vehicle caps and affinities; level/tier gating. `npm run report` runs a real-physics auto-player through the whole game and writes [docs/BALANCE.md](docs/BALANCE.md).
- **Procedural audio** — a from-scratch Web Audio mixer with music/SFX/engine/ambience buses, stereo panning, pitch, feedback delay, a lazy 25 ms look-ahead sequencer, six adaptive music layers and ~20 synthesized SFX. No samples, no audio middleware.
- **Custom UI engine** — retained-mode widgets (buttons, sliders, toggles, cards, upgrade rows, labels, bars, panels), geometric keyboard/gamepad focus navigation, hover/press animations, theme tokens with a high-contrast mode, layout helpers, and a single 1280×720 virtual design surface. Screens: main menu, route select, garage, level select, HUD, pause, results, settings and a live **Systems Lab**.
- **Procedural art** — every vehicle, terrain edge, crystal, creature, island, aurora, glow, icon and the app icon itself is generated by code. No bitmap/sprite/font downloads.

![Systems Lab](preview/lab.png)

## The garage loop

1. Pick a vehicle and a route. Distance travelled, creatures/crystals destroyed and the route bonus pay out **Aether Shards** at the end of the run — even a failed run keeps the shards it earned.
2. Upgrade one of five tracks per vehicle: **Aether Engine**, **Crystal Tires**, **Rift Suspension**, **Aetherweave Armor** and **Core Capacitor**. Costs grow geometrically; every vehicle has its own caps and per-track affinities.
3. New vehicle tiers unlock as you clear routes. A 30-vehicle catalogue means the right chassis for a route matters as much as raw upgrade levels.
4. Route 1 is tuned so the stock Dustfang fails at ~621 m; one armor level is enough for the deterministic bot to clear it. Full calibration and per-route run counts are in [docs/BALANCE.md](docs/BALANCE.md).

## Verify it

```bash
npm run validate   # cross-file data invariants
npm test           # 45 tests: core, physics, economy, audio, UI, data
npm run balance    # print the balance report; exits non-zero if targets fail
npm run report     # regenerate docs/BALANCE.md
npm run preview    # recapture preview/screenshots via local Chrome (playwright-core)
```

Current results on the committed tuning:

- **45 / 45 tests pass** in Node's built-in test runner (no test framework dependency).
- The auto-player clears all six routes in **23 runs**, spending 20 upgrades and buying 3 vehicles, within the configured pacing targets in `data/economy.json`.
- `npm run preview` produced the screenshots in [preview/](preview/) from the running browser build.

## Repository map

```
src/
  core/        engine loop, input, save, ECS, asset pipeline, math/RNG
  physics/     heightfield terrain, vehicle rigid body, world step, tuning
  vehicle/     data→physics spec builder, upgrade costs, validation helpers
  economy/     Economy rules + full progression simulator
  game/        level generator, bot, renderer, vehicle art, particles, scenes
  audio/       pure music/sequencer core + Web Audio engine
  ui/          theme tokens, drawing primitive, widgets/UI root, layout helpers
data/          vehicles.json, levels.json, economy.json
electron/      main process + preload (window + aetheria:// protocol)
scripts/       data generators, validators, balance report, preview, dev server
tests/         node:test suites
docs/          architecture + generated balance report
preview/       screenshots produced by scripts/preview.mjs
```

## Data-driven design

All tunables live in JSON and are validated on every push:

- `data/vehicles.json` — 30 vehicles: tier/class/ability/cost, unlock level, chassis, axles, engine/grip/suspension/durability/charge numbers, upgrade caps & affinities, visual palette/attachment flags.
- `data/economy.json` — start shards, five upgrade tracks with effect paths and cost curves, per-route payout table, unlock rules and balance pacing targets.
- `data/levels.json` — six routes: segments (flat/hills/rough/ramp/gap), seed, environment palette, spawn counts/mix and hints. Generated objects are reproducible from the seed.
- Save file (`aetheria.save.v1`, localStorage) — versioned, validated, migrated and re-derived on load so corrupted or stale data cannot break the economy rules.

Generation scripts (`scripts/generate-vehicles.mjs`, `scripts/generate-levels.mjs`) regenerate the vehicle/level JSON deterministically; the committed JSON is the runtime source of truth. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for schemas, module boundaries and the full engine diagram.

## Building installers

```bash
npm run dist:mac     # dmg + zip, x64 + arm64 (run on macOS)
npm run dist:win     # NSIS installer (run on Windows or with Wine)
npm run dist:linux   # AppImage + tar.gz
```

Release automation lives in `.github/workflows/release.yml`: pushing a tag like `v0.1.0` builds all three platforms in parallel on GitHub-hosted runners, uploads the installers, and publishes a GitHub release with generated notes. CI (`.github/workflows/ci.yml`) runs validation, the full test suite and the balance report on every push/PR.

## Constraints & honesty

- **No third-party game engine, economy library, audio engine or UI framework** is used at runtime. Electron supplies the native window and file protocol; the renderer is the same custom-engine game as the browser build. `electron-builder` and `playwright-core` are dev-only packaging/capture tools; Node's built-in test runner is the test framework.
- **No external art, audio, font or model assets.** Everything is generated procedurally (including the icon via `scripts/make-icon.py`).
- The deterministic balance bot drives full-throttle and understands gaps/abilities, not elegance; a human can brake for hard landings and generally do better. Balance targets are calibrated against that bot, not against a mythical optimal player.
- Builds are **unsigned**. macOS and Windows will show an "unidentified developer" warning.
- The desktop shell currently targets desktop input; there are no on-screen touch pedals, although the pointer/touch UI works and the web build runs on touch devices.
- The UI has a high-contrast theme token set; the renderer uses Canvas 2D, so browser zoom/screen readers are not a substitute for the game's own scaling.

## License

MIT © 2026 Obi420-og. See [LICENSE](LICENSE).
