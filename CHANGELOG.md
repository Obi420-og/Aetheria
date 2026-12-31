# Changelog

All notable changes to Aetheria are documented here.

## [0.1.0] — 2026-12-31

The first public vertical slice and complete data-driven catalogue.

### Added

- **Custom core engine** — fixed 1/120 s simulation loop, scene manager with fades, deterministic 2D vehicle rigid body with ray-spring wheels and hull contacts, camera, ECS entity store, procedural asset pipeline, versioned save/migration, input layer with fast-tap edge detection for keyboard, pointer/touch and gamepad.
- **Game content** — 6 routes (Cinder Flats → The Hollow Crown), 30 vehicles across 6 tiers and 7 classes, 5 upgrade tracks with per-vehicle caps/affinities, five abilities, 5 creature/obstacle types and 4 crystal variants across themes.
- **Economy** — Aether Shards, distance/kill/completion/first-clear rewards, geometric upgrade costs, tiered vehicle unlocks, level gating, full auto-player progression simulator and generated balance report (`docs/BALANCE.md`).
- **Audio** — from-scratch Web Audio mixer (music/SFX/engine/ambience buses, delay feedback, panning, pitch, loops, crossfades), adaptive six-layer music (menu + driving arrangements), ~20 synthesized SFX and a continuous engine/wind/hover loop.
- **UI** — custom retained-mode canvas UI (buttons, sliders, toggles, bars, cards, upgrade rows, focus navigation via keyboard/gamepad), 1280×720 virtual layout helpers, theme tokens with high-contrast mode, main menu, route select, garage, settings, HUD, pause, results and a live Systems Lab.
- **Presentation** — procedural vehicle assembly art for all 30 vehicles, scrolling parallax backdrops, glowing terrain/gaps, creatures, finish gate, particles, screen shake and animated pause/results overlays.
- **Desktop delivery** — Electron shell (custom `aetheria://` protocol, context-isolated preload, no Node integration in renderer), electron-builder targets for Windows NSIS, Linux AppImage + tar.gz and macOS dmg/zip (x64 + arm64), CI and tag-triggered GitHub release workflows.
- **Verification** — 45 `node:test` tests, `npm run validate`, deterministic balance simulation with asserted targets, and an auto-captured screenshot gallery (`scripts/preview.mjs`).

### Notes

- Route 1 requires one armor upgrade for the deterministic starter bot; the stock Dustfang fails at ~621 m.
- The committed balance run clears all six routes in 23 runs with 20 upgrade purchases and 3 vehicle purchases, inside the configured targets.
- Builds are unsigned; expect an OS warning on first launch.
- The `quality` save setting is persisted for future reduced-effects work; the current renderer relies on culling, interpolation and a particle cap.
