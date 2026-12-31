# Aetheria — Architecture

This document describes the module graph, engine boundaries, deterministic simulation model, data formats, custom engines and build/release pipeline for Aetheria **v0.1.0**.

Aetheria is a browser-first game (Canvas 2D + Web Audio) wrapped in an Electron shell for Windows, Linux and macOS. The same renderer code runs in both cases. There are **no runtime npm dependencies**; everything gameplay-related is implemented in `src/` and driven by JSON in `data/`.

---

## 1. Module diagram

```mermaid
flowchart TB
  subgraph Shell["Platform shell (optional)"]
    EM[electron/main.mjs<br/>aetheria:// protocol] --> PRE[electron/preload.cjs<br/>quit bridge]
    EM --> WIN[BrowserWindow]
  end

  subgraph Boot["src/main.js + app.js"]
    BOOT[load JSON · save · wire engines] --> APP[App<br/>save/economy/audio/assets]
    BOOT --> ENG[Engine<br/>loop · scenes · transitions]
  end

  subgraph Core["src/core"]
    INPUT[Input<br/>keys/pointer/gamepad]
    SAVE[SaveManager<br/>normalize · migrate]
    ECS[EntitySystem]
    ASSET[AssetPipeline]
    MATH[math · seeded RNG]
  end

  subgraph Physics["src/physics"]
    TERRAIN[Terrain heightfield]
    VEH[VehicleBody<br/>chassis · wheel springs · damage]
    WORLD[World<br/>creatures · crystals · finish]
    TUNE[tuning.js]
  end

  subgraph Gameplay["src/game"]
    LEVEL[levelgen.js]
    BOT[AutoPilot]
    RENDER[WorldRenderer + Backdrop]
    ART[vehicle-art.js]
    PARTS[Particles (ECS)]
    SCENES[Scene classes<br/>menu/levels/garage/play/settings/lab]
    COMMON[ScreenBase + helpers]
  end

  subgraph Economy["src/economy"]
    ECON[Economy]
    SIM[simulateProgression]
  end

  subgraph Vehicles["src/vehicle"]
    SPEC[buildVehicleSpec · costs]
    VDATA[(vehicles.json)]
  end

  subgraph Audio["src/audio"]
    CORE[synth-core.js<br/>pure sequencer theory]
    AUDIO[AudioEngine<br/>mixer · voices · SFX]
  end

  subgraph UI["src/ui"]
    THEME[theme tokens]
    DRAW[draw primitives + icons]
    WIDGETS[UI root + widgets]
    LAYOUT[grid/stack/row/center]
  end

  EDATA[(economy.json)] --> ECON
  LDATA[(levels.json)] --> LEVEL
  VDATA --> SPEC

  BOOT --> Core
  BOOT --> Physics
  BOOT --> AUDIO
  SCENES --> WORLD
  SCENES --> RENDER
  SCENES --> WIDGETS
  SCENES --> AUDIO
  SCENES --> ECON
  SPEC --> ECON
  ECON --> SIM
  SIM --> BOT
  SIM --> WORLD
  LEVEL --> WORLD
  LEVEL --> RENDER
  WORLD --> VEH
  WORLD --> TERRAIN
  VEH --> TUNE
  WIDGETS --> DRAW
  DRAW --> THEME
  AUDIO --> CORE
  RENDER --> ART
  RENDER --> PARTS
  PARTS --> ECS
  SCENES --> INPUT
  SCENES --> SAVE
  BOOT --> ASSET
  SCENES --> ASSET
```

Dependency direction is strictly inward:

- `src/core/math.js` and `src/core/rng.js` depend on nothing.
- `physics/` depends only on `core/math.js` and `physics/tuning.js`.
- `economy/` depends on `vehicle/spec.js`, `core/save.js`, `game/levelgen.js`, `game/bot.js`, `game/simulate.js`. It does **not** touch the DOM.
- `vehicle/spec.js` is pure and only depends on `core/math.js`.
- `audio/audio-engine.js` is the only audio module that touches `window.AudioContext`; `audio/synth-core.js` is pure and unit-tested in Node.
- `ui/widgets.js` and `game/world-render.js` are rendering/browser-only. No Node tests import classes that require a DOM at module load; UI interaction is tested with a fake input object.
- `game/scenes/*` compose all of the above; they are the only modules that read `window`, `document` or `localStorage` at runtime (save storage is injected).
- `electron/main.mjs` serves `src/` and `data/` over a custom protocol. It contains no game logic.

---

## 2. Fixed-timestep core loop

`src/core/engine.js`

```
requestAnimationFrame
  input.poll()                 // per-frame action edges + pointer edges
  if transition out: freeze, fade, swap scene at midpoint, fade in
  scene.update(realDt)         // UI, camera, audio automation, edge handling
  accumulator += realDt
  while accumulator >= 1/120 and steps < 8:
      scene.fixedUpdate(1/120) // deterministic gameplay step
  scene.draw(ctx, alpha)       // interpolated vehicle + particles + HUD
  input.endFrame()
```

- **Physics is always `1/120 s`**, independent of render rate. `alpha = accumulator / dt` is passed to the renderer, which interpolates the vehicle's `prev → current` transform.
- **Render** is RAF-driven; at 60 Hz the loop typically runs 0 or 1 fixed step per frame with a 2-step catch-up when a frame is late (capped at 8 steps).
- **Scene manager** (`Engine.go(name, params, {duration})`) fades to black, switches/enters a new scene, fades back in. `enter()` receives params (e.g. `levelId`, `returnTo`, `autoplay`).
- **Input edges** are robust to fast taps. Keyboard/pointer DOM events queue pending pressed/released actions; `poll()` combines those with held-state diffs, so a press+release that both land between two frames is still observed by UI widgets or the scene. Gamepad state is sampled in `poll()` each frame (buttons + left stick dead zones).
- **Pause** freezes physics (the scene stops calling `World.step`) but keeps the render loop alive; camera/particle/audio automation pauses as appropriate.
- **Time** is not used for physics decisions. `VehicleBody` increments `time` for event rate-limiting only; it never affects forces.

### Scene responsibilities

| Scene | File | UI | Notes |
|---|---|---|---|
| Main menu | `game/scenes/menu.js` | `UI` buttons, hero vehicle | animated backdrop, shard counter, route progress, desktop QUIT button |
| Route select | `game/scenes/levelselect.js` | back button, 6 `LevelCard`s | lock/completion state, best distance, focus lands on next uncleared route |
| Garage | `game/scenes/garage.js` | paged 6-per-page vehicle grid, details panel, `UpgradeRow`s, buy/equip button | 5 pages; selection changes rebuild the widget list; focus is restored by id |
| Gameplay | `game/scenes/play.js` | HUD drawn directly + pause/results `UI` overlays | fixed-step World, camera, particles, audio, tutorial |
| Settings | `game/scenes/settings.js` | sliders, toggles, two-step reset | persisted immediately; high-contrast theme swap |
| Systems Lab | `game/scenes/lab.js` | demo widgets, vehicle cycler, SFX bench, intensity slider, progression sim | live demonstration of every engine |
| Boot | `src/main.js` | loading screen only | loads JSON, wires services, optionally enters a debug scene via query flags |

---

## 3. Physics and vehicle simulation

### 3.1 Units and state

World coordinates are metres, `+x` right, `+y` up. Gravity is `9.81 m/s²`. The chassis is a rigid body with `x, y, angle, vx, vy, angularVelocity`; inertia is approximated as `mass · (L² + H²) / 12 · 1.35`. Vehicles have 2 or 3 driven axles, each with a radius and local x offset.

A vehicle's `stats` block is transformed into a flat spec by `src/vehicle/spec.js` after upgrade effects are applied:

| Field | Meaning |
|---|---|
| `mass` (kg), `power` (N), `topSpeed` (m/s) | engine/body; aero drag coefficient is derived as `power / topSpeed²` |
| `grip` | traction multiplier; max traction per wheel = `grip × suspension normal force` |
| `durability` | max hull health |
| `suspensionStiffness`, `suspensionDamping`, `restLength` | spring-damper constants shared by all axles |
| `chassis` | `length`, `height`, `mountY` (wheel mount height relative to COM) |
| `axles[]` | `{x, radius, drive}` |
| `charge` | `{max, regen, cost, cooldown}` for the ability |
| `ability` | type-specific parameters (`jumpVelocity`, `duration`, `thrust`, `gravityScale`) |
| `impactResist`, `damageResist`, `abilityPower` | derived from suspension/armor/core upgrades (clamped 0–0.35 / 0–0.55 / 0–0.6) |

### 3.2 One fixed step of `VehicleBody` (`src/physics/vehicle.js`)

1. Save `prev` transform; advance timers/cooldowns; apply an ability press if eligible; regenerate charge.
2. Gravity (with glide scaling while descending).
3. For each axle, sample terrain at the mount x. If above the void:
   - wheel contact if `ground + radius + restLength > mountY`; compression is clamped to `restLength`;
   - spring–damper force along the terrain normal at the mount (`k·compression − c·vNormal`, clamped ≥ 0);
   - wheel spin and landing events are computed from the contact-point velocity;
   - after collecting grounded-driven-wheel count, traction is distributed per driven grounded wheel: throttle × power, rolling resistance, clamped to `±grip × normalForce`. Traction is applied **at COM height** (arcade anti-squat) to keep light vehicles from instantly looping under full throttle; the wheels still spin at the true contact velocity;
   - vertical landing speed beyond `landingImpactThreshold` deals `landingDamageScale × (impact − threshold)` per wheel.
4. Ability forces: boost and ram add forward thrust while their timers run; glide was handled in gravity; shield and ram are read by damage code.
5. Chassis hull contacts: four corners plus a driver-head point above the roof. A penetrating point gets a stiff penalty force (`kHull = 900 × mass`) plus damping and kinetic friction; impacts over per-point thresholds deal damage; the driver head has a lower threshold and a continuous grind rate while touching. Hull contacts also emit `impact` events used for audio, camera shake and particles.
6. Arcade angular stabilizer: a deterministic torque aligns the chassis with local terrain slope while grounded (or toward level while airborne), then aero drag, angular damping and a hard angular-velocity clamp are applied. This keeps the vehicle readable and lets the player fight the terrain rather than the integrator; crashes still damage the driver/hull.
7. Semi-implicit Euler integration. The simulation uses no random numbers and no `Math.random`; the same controls at the same fixed steps produce byte-identical state (asserted by a replay test).

Damage is applied via `takeDamage(amount, source)`: every source multiplies by `1 − damageResist`; `crash`, `driver` and `landing` additionally multiply by `1 − impactResist`; shield sets it to zero; ram multiplies it by 0.25. At health ≤ 0 the body sets `dead = true` and emits a `death` event.

### 3.3 Tuning (`src/physics/tuning.js`)

| Constant | Value | Effect |
|---|---:|---|
| `landingImpactThreshold` / `landingDamageScale` | 6 / 5 | per-wheel landing damage after 6 m/s impact |
| `hullCrashThreshold` / `hullCrashScale` | 7 / 7.5 | corner/roof crash damage |
| `driverThreshold` / `driverScale` | 4.2 / 17 | driver-head impact damage |
| `driverGrindPerSecond` | 13 | continuous damage while the head is on the ground |
| `hullStiffnessPerMass` | 900 | penalty spring stiffness |
| `angularStabilizerGround` / `angularStabilizerAir` | 16 / 2.4 | self-righting assist |
| `angularDampingGround` / `angularDampingAir` | 5.5 / 1.3 | stabilizer damping |
| `maxAngularVelocity` | 7 rad/s | hard spin cap |
| `tractionHeightOffset` | 0.12 m | traction application height above COM |
| `creatureSlowFactor` | 0.35 | max speed loss when plowing through a creature below ram |

These values are deliberately local to one file so the balance simulator can vary them without touching gameplay code. Tests assert the committed tuning through observable behavior (starter fails route 1, one armor level clears it, determinism, etc.).

### 3.4 Abilities

| Type | Press effect | Active effect | Notes |
|---|---|---|---|
| `jump` | add `jumpVelocity × (1 + abilityPower)` to `vy` | — | instant; cost/cooldown from `charge` |
| `boost` | duration `duration × (1 + 0.35·abilityPower)` | forward thrust `power × 0.8 × (1 + 0.5·abilityPower)` along chassis heading | |
| `glide` | duration timer | gravity × 0.32 while descending | |
| `shield` | duration `duration × (1 + 0.6·abilityPower)` | damage × 0 | |
| `ram` | duration timer | forward thrust `power × 0.45 × (1 + 0.5·abilityPower)`; damage × 0.25; kills creatures regardless of speed | |

Base durations/costs/regen scale by tier and are in `data/vehicles.json`; the UI calls them **Aether Jump**, **Phase Boost**, **Rift Glide**, **Aegis Shield**, **Ram Drive**.

### 3.5 World step (`src/physics/world.js`)

`World` wraps a `VehicleBody` and the level's cloned creature/crystal arrays:

- **Creatures** — circle vs the chassis' oriented box. Below `killSpeed` (and not ramming) they damage the car (`5 + 0.06·mass`) and slow it by 14%, with a per-creature cooldown; at/above `killSpeed` or while ramming they die, count as a kill, emit `kill` particles/audio and slow the car by up to 35% (unless ramming).
- **Crystals** — axis-aligned column overlap against the vehicle box. Damage is `speed² × 0.75 + 6` (×2.5 when ramming); enough damage breaks the crystal (counts as a kill and emits a big shard burst). Below the break threshold the crystal blocks/bounces the car, pushes it back to the near side and damages the vehicle.
- **Finish** — when `vehicle.x >= finishX` the world state becomes `finished` and emits a `finish` event. Death or falling below the kill plane (`y < −18`, or below −4 over a void) sets `dead` and emits `fail` with a reason.
- **Events** — vehicle/world events are drained by the scene each step; nothing in the world holds DOM/audio references.

**Particles** are separate visual entities stored in the custom ECS (`core/ecs.js`, `game/particles.js`). They are seeded via an `Rng` but are not part of the physics simulation; the world remains deterministic regardless of particle count.

### 3.6 Deterministic bot / simulator

`game/bot.js` (`AutoPilot`) is a full-throttle driver used by the economy simulator and the Systems Lab:
- finds the nearest gap ahead; uses jump/boost/ram at the takeoff window only when the gap is "big" relative to current speed (`width > vx·0.35`);
- uses glide while descending, shield near hazards/low health, ram near hazards;
- latches one press per episode, recovers when stuck with a hop/thrust and a short reverse wiggle.

`game/simulate.js` runs the exact same `World` headlessly with fixed `1/120` steps. `economy/simulator.js` adds the auto-player shop policy and returns per-route run counts, spends, purchases and final save. No physics code is duplicated for headless runs; this is the same simulation the player drives.

---

## 4. Terrain and level generation

`src/physics/terrain.js` is a sampled heightfield (`dx = 0.5 m`) with optional gap intervals. `heightAt(x)` interpolates linearly between solid samples; if either neighboring sample is void it returns a hard `VOID_HEIGHT` cliff instead of interpolating through the abyss. Slopes/normals come from a central difference.

`game/levelgen.js` expands handcrafted segment lists from `data/levels.json`:

| Segment | Height function |
|---|---|
| `flat(len)` | constant `base` |
| `hills(len, amp, waves)` | `base + amp·sin²(π·waves·t)` — starts/ends at base with zero slope |
| `rough(len, amp)` | `base + amp·window(t)·(0.62·sin(2π·3.1t+φ₁) + 0.38·sin(2π·5.7t+φ₂))`, window `sin²(πt)` |
| `ramp(len, rise)` | `base → base + rise` via smoothstep; updates the running base |
| `gap(len)` | samples are `VOID_HEIGHT`; running base is unchanged |

Every route returns to base 0, ends with a flat run-out, and sets `finishX = length − 30`. Gaps are always bracketed by an up-ramp and a matching down-ramp (takeoff/landing). Gap intervals in the generated level are narrowed by 0.25 m at each edge so wheels at the cliff still touch the last solid sample.

Objects are placed with a seeded `Rng` (seed = `hash(level.id:seed)`):
- **Creatures** — stratified jittered positions in `[52 m, finishX−26 m]`, excluding gaps/steep edges/near-crystals; kinds (`wisp`, `crawler`, `brute`) chosen by the level's `spawn.mix`; deterministic radius, mass, kill speed and phase. Counts equal `spawn.creatureCount` (8/10/12/14/16/18).
- **Crystals** — similarly safe positions, avoiding creatures and each other; width 0.9–1.25 m, height 1.35–2.15 m, HP scaled by `spawn.crystalToughness` and a seeded ±20%; counts 3/4/4/5/6/7.

The terrain is used for both collision and rendering, so what you see is the collision surface. The deterministic generator is tested (same JSON/height samples on repeated runs), as are object counts, non-void placement and gap bracketing.

---

## 5. Economy engine

`src/economy/economy.js` owns all player-facing progression and is pure (mutates the supplied save object, no DOM). It is used by the UI, tests and the simulator.

### 5.1 Rewards

For a route with payout row `{distanceRate, killValue, completionBonus, firstClearBonus}`:

```
distanceReward = floor(distanceMetres × distanceRate)
killReward     = kills × killValue          // creatures + crystals both count
completion     = completed ? completionBonus : 0
firstClear     = completed && first time ? firstClearBonus : 0
total          = sum of the above
```

`applyRunRewards(levelId, {distance, kills, completed})` adds to shards/stats, persists via the `onChange` callback, records best distance, marks the route complete and unlocks the next route exactly once.

### 5.2 Upgrades and costs

Five tracks: `engine`, `grip`, `suspension`, `armor`, `core`. Each definition in `data/economy.json` lists `{stat, mode: 'mult'|'add', perLevel}` effects. For a vehicle with affinity `a`, effective per-level change is `perLevel × a × level`. Caps come from `vehicle.upgradeCaps` (3–10 per track, varied by tier and class). Each vehicle also has `upgradeCostFactor`, so the same track costs differently per machine.

```
nextCost = round(baseCost × costGrowth^currentLevel × vehicle.upgradeCostFactor)
```

`buildVehicleSpec` applies effects to a clone of the vehicle stats (`power`, `topSpeed`, `grip`, `durability`, `suspension*`, `charge.*`, plus derived `impactResist`, `damageResist`, `abilityPower`), clamps derived values and returns the flat physics spec.

### 5.3 Vehicle unlock progression

- Routes unlock by completion: route 1 is available, clearing route N unlocks route N+1.
- Vehicle `unlockLevel = tier − 1` and costs rise monotonically by tier. Tier T becomes purchasable after clearing route T−1.
- Vehicles start with one owned tier-1 machine (Dustfang). Equipping requires ownership.

### 5.4 Auto-player and balance report

`scripts/balance.mjs` (`npm run report`) runs `simulateProgression` with the real physics/AutoPilot and a deterministic shop policy:

> after every run, buy the cheapest unlocked higher-tier vehicle if affordable; otherwise buy the first affordable upgrade in priority **armor → suspension → engine → core → grip**.

It writes [docs/BALANCE.md](BALANCE.md) with per-route runs, vehicles/upgrades at clear, shard flow, purchase sequence, the route 1 gate evidence, and pass/fail checks against the targets in `data/economy.json`. The committed report currently shows **23 total runs**, with route 1 taking 2 runs and route 4 taking 11. `npm test` re-runs the simulation and asserts the targets, determinism and the route 1 gate (stock Dustfang fails; armor 1 clears).

---

## 6. Vehicle engine

- **30 vehicles** in `data/vehicles.json`: 3/4/5/5/6/7 across tiers 1–6, 7 classes, 5 abilities, unique names and visual parameter sets. Costs form a strict tier ladder; every vehicle has 2–3 driven axles, a unique chassis/axle/charge/ability configuration, per-track upgrade caps/affinities and a cost factor.
- **Build-time generator** `scripts/generate-vehicles.mjs` composes tier × class bases, seeded stat/visual variation, palettes (golden-angle hue steps), ability parameters and upgrade paths. It is deterministic and documented as an authoring tool; the runtime only reads JSON.
- **Spec builder** `src/vehicle/spec.js` normalizes levels, computes costs, derives effective stats, and provides `vehicleUnlocked`/`canAffordVehicle` helpers used by the economy and UI.
- **Procedural assembly art** `src/game/vehicle-art.js` takes the `visual` block (`style`, dimensions, `nose`, `cabinX`, `cabinW`, `cabinH`, attachments: spoiler/plow/spikes/antenna/tanks/wings/thrusters/cage/treads/turret/hover, palette) and draws wheels/hover pads/treads, hull panels, superstructure, rider, accessories, boost/ram/shield/glide overlays. The same function renders in-game vehicles and offscreen garage thumbnails (via the asset pipeline).
- **Visual variation** is data-driven and unique for all 30 (tested by comparing full `visual` objects). Vehicles are not re-skins of a single sprite.

Vehicle stats are also surfaced in the garage as bars (kN engine, km/h top speed, grip, hull) computed from the current upgrade levels.

---

## 7. Audio engine

### 7.1 Pure sequencing core (`src/audio/synth-core.js`, Node-tested)

- Note name → MIDI → frequency helpers.
- Two 4-chord progressions: menu `Am–F–C–Em` at 76 BPM, game `Em–C–G–D` at 112 BPM; 16 steps per bar.
- Per-step patterns for pad (once per bar), bass, arp, kick/snare/hat, lead, bell, soft bass; all deterministic `eventsAt(kind, intensity, step)` output with finite note/duration ranges.
- Adaptive mix amounts via `layerActivity(kind, intensity)`: game arp from ~0.24, drums from ~0.4, lead from ~0.68, pad/bass always; menu is pad/bell/soft-bass/sparse-pluck with **no drums**.

### 7.2 Web Audio graph (`src/audio/audio-engine.js`)

```
layer buses (pad, bass, arp, drums, lead, bell) → music bus
        arp/lead/bell sends → delay (0.36 s) → feedback (0.26) → delay / music bus
SFX voices (with optional StereoPanner) → sfx bus
engine loop (saw+square sub → lowpass, noise wind, hover whine) → engine bus
ambient noise bed → ambience bus
all buses → master gain → DynamicsCompressor → destination
```

- **Mixer/channels** — separate gain buses for music, SFX, engine and ambience; master volume; per-sound and per-voice gain; stereo panner for spatialised SFX; oscillator playback rates/pitches for variation; looped noise buffers for wind/ambience.
- **Music scheduler** — a 25 ms interval with 0.24 s look-ahead; schedules `eventsAt` into note voices at `AudioContext` time. `setMode` crossfades music down over ~0.35 s, switches layer kind, then ramps back up; `setIntensity` changes layer gain targets. Menu/garage/level select/settings/results share the ambient arrangement; gameplay uses the driving arrangement.
- **SFX synth** — all from oscillators/filters/noise + ADSR envelopes: jump, boost, glide, shield, ram, land, impact, kill, crystalBreak, crystalHit, creatureHit, finish, fail, plus UI hover/click/deny, buy, equip, unlock, reset. Engine/ability sounds get pitch/gain variation from physics events; SFX are panned from event world x vs camera.
- **Engine loop** — two oscillators through a low-pass, noise wind band-pass, hover whine; `updateVehicle({speed, topSpeed, throttle, boost, hover, active, paused})` is called every frame by PlayScene and smooths frequency/gain with `setTargetAtTime`. Pausing or leaving the route fades it out.
- **Adaptive gameplay intensity** — `PlayScene` maps speed, hull loss and boost into 0..1 and pushes it to `AudioEngine.setIntensity`, which weights the music layers; this is the "adaptive layers based on speed/danger" requirement, with added layer thresholds in `synth-core.js`.
- **Safety** — all audio calls are no-ops before unlock; the engine only creates Web Audio nodes inside the engine. Unlock is triggered by the first key/pointer gesture (`Input.onGesture`). Unit tests exercise the pure sequencer and pre-unlock safety; the Systems Lab/real play sessions exercise live audio.

---

## 8. UI engine

Implemented in `src/ui/` with no DOM/CSS UI.

- **Virtual surface** — 1280×720 design coordinates; the canvas is letterboxed via CSS size and uniformly scaled for the device pixel ratio (capped at 2). Pointer/touch coordinates are mapped into virtual pixels by `Input`.
- **Retained-mode widgets** — `Widget` base + `Panel`, `Label`, `Bar`, `Button`, `IconButton`, `Slider`, `Toggle`, `UpgradeRow`, `VehicleCard`, `LevelCard`. Widgets hold layout rects, enabled/visible/focusable state, hover/press animation values and virtual `draw()` methods.
- **UI root** — `UI` performs topmost hover hit-testing, pointer press/release activation, pointer capture for sliders, geometric keyboard/gamepad focus navigation (`uiUp/Down/Left/Right`, `uiAccept`, `uiBack`), disabled-state handling, focus fallback, cursor affordance and UI sound hooks. Scenes rebuild widget lists on state changes and restore focus by vehicle/upgrade id.
- **Layout** — `src/ui/layout.js` provides deterministic `grid`, `stack`, `row` and `center` helpers on virtual pixels; the garage grid and upgrade rows use them. There is no text measurement dependency for layout: text sizes/fit are controlled by card rects and max widths.
- **Theming** — `src/ui/theme.js` exports token sets (`aetheria` and high-contrast `contrast`) containing colors/fonts/radii/cut sizes; all widgets/draw helpers read the live theme. Settings toggles high contrast; no stylesheet or framework involvement.
- **Drawing primitives** — chamfered panels, gradients, text with letter spacing/glow, bars, glow circles/ellipses, keycaps, shard counters and a vector icon set (shard, engine, grip, suspension, armor, core, lock, check, play, back, gear, flag, heart, speed, ability icons, sound, reset, star, close, crystal).
- **Animations** — hover/press scaling/glow, bar value easing, panel fades, focus ring, pause/results dimmers, scene transitions. The UI is drawn into the same canvas as the world.
- **Screens** — main menu, route select, garage, settings, gameplay HUD, pause overlay, results overlay, Systems Lab. Gameplay HUD is direct canvas drawing for hot-path performance (bars/text/ability/keycap hints/tutorial card).

---

## 9. Save system

`src/core/save.js` defines save schema version `1`:

```json
{
  "version": 1,
  "shards": 0,
  "ownedVehicles": ["dustfang"],
  "equippedVehicle": "dustfang",
  "upgrades": { "dustfang": { "engine": 0, "grip": 0, "suspension": 0, "armor": 0, "core": 0 } },
  "completedLevels": [],
  "unlockedLevels": ["cinder_flats"],
  "stats": { "runs": 0, "totalShardsEarned": 0, "bestDistance": {}, "totalKills": 0 },
  "settings": { "master": 0.85, "music": 0.65, "sfx": 0.85, "screenShake": 1, "showHints": true, "quality": "high", "highContrast": false },
  "tutorialSeen": false
}
```

- `createDefaultSave` builds the initial state from data (first vehicle, start shards, first route).
- `normalizeSave` validates every field: strips unknown vehicles/levels, clamps upgrade levels to caps, forces the starter vehicle to be owned, fixes an invalid equipped vehicle, re-derives `unlockedLevels` from `completedLevels` (so progress can't desync), clamps settings to 0..1 and drops unknown best distances. `migrateSave` funnels older versions through the same validator.
- `SaveManager` loads/parses JSON from an injected storage (localStorage in the browser/renderer, a mock in tests), writes the serialized save, catches corrupt JSON and resets. A corrupt or hand-edited save cannot violate economy rules; the test suite covers this.
- In Electron, localStorage persists under the app's user-data directory. A `?demo=1` query flag uses an in-memory save and never writes the player's save; `?fresh=1` clears progress for development.
- The Settings screen exposes a two-step reset; `App.resetProgress()` rebuilds a default save/economy and persists it.

---

## 10. Asset pipeline

`src/core/assets.js` is a tiny lazy generator cache:
- `register(name, generator, {scope})`; `get(name, ...args)` generates once and caches; `clear(scope)` drops caches/generators.
- The boot script registers `thumb:<vehicleId>` generators for all 30 vehicles; the garage requests thumbnails lazily and reuses the cached canvases. The same pipeline is unit-tested with generic generators.
- The app icon is generated procedurally by `scripts/make-icon.py` (Pillow) into `build/icon.png` (not needed at runtime by the browser build; electron-builder consumes it).
- No external bitmap, audio, font or model files ship with the game. Backdrops, terrain, icons, creatures, crystals and vehicles are synthesized every frame/at load from data + seeded RNG.

---

## 11. Electron shell and security boundaries

- **Custom protocol** — `aetheria` is registered as a standard, secure scheme. `protocol.handle('aetheria', …)` serves only `/src/*` and `/data/*` from the app root, rejecting traversal and other paths. The renderer loads `aetheria://game/src/index.html`; `fetch('/data/...')` in the renderer resolves to the same origin.
- **Window** — 1280×720 default/min 960×540, dark background, hidden until `ready-to-show`, `autoHideMenuBar`, no menu on non-macOS. Linux gets the window icon. Navigation/new-window events are blocked to local URLs.
- **Preload** — context-isolated bridge exposing only `{quit, platform, desktop}`; `quit` sends an IPC message. Node integration is off; the renderer runs with `contextIsolation: true`.
- **CSP** — the HTML carries a restrictive meta Content-Security-Policy (`default-src 'self'`, scripts/styles/images/connect limited to self + data URIs for the favicon); Electron's insecure-CSP warning is gone once packaged.
- **Packaging** — electron-builder config (`electron-builder.yml`) targets NSIS x64 (Windows), AppImage + tar.gz x64 (Linux), and dmg + zip for x64 and arm64 (macOS). `asar: false` keeps the protocol's file reads straightforward; packaged files are limited to `electron/`, `src/`, `data/`, `package.json` and the icon. Builds are unsigned.
- **No runtime npm dependencies** — `node_modules` contains only devDependencies (Electron, electron-builder, playwright-core). The app bundle has no jQuery/Phaser/Howler/React/etc.

---

## 12. Tests, validation and CI

| Suite | Covers |
|---|---|
| `tests/core.test.mjs` | math, RNG determinism, ECS queries/caching, asset pipeline, save defaults/normalization/migration/corruption |
| `tests/data.test.mjs` | 30-vehicle catalogue invariants, tier cost ladder, silhouette uniqueness, economy/level config consistency |
| `tests/levelgen.test.mjs` | heightfield slopes/normals/gap voids, deterministic generation, exact object counts, non-void object placement |
| `tests/physics.test.mjs` | settle, acceleration, replay determinism across 480 steps, all 30 vehicles drive, jump/ability state, landing/armor damage, shield/ram, creature kills, crystal breaks, fall/finish, deterministic bot runs |
| `tests/economy.test.mjs` | upgrade cost formula/caps, vehicle unlock/budget, reward breakdown & first-clear once, auto-spend policy, route 1 gate, full progression within targets & replay determinism, corrupt-save rule safety |
| `tests/audio.test.mjs` | note/frequency helpers, adaptive layer thresholds, deterministic sequencer across 64 steps, menu/game composition, safe pre-unlock API calls |
| `tests/ui.test.mjs` | pointer hover/press/release activation, keyboard/gamepad focus navigation, disabled widgets, back action, slider drag/keyboard, toggle activation, theme swap, layout helpers |

`npm run validate` independently checks cross-file data invariants (counts, IDs, tier ladder, upgrade effect stat names, route segment sums/gap brackets, payout rows, spawn mixes, balance targets).

`npm test` runs all tests with Node's built-in `node:test` runner (cross-platform auto-discovery). `npm run balance` / `npm run report` runs the simulator and returns non-zero if pacing targets fail. `.github/workflows/ci.yml` runs validate, test and report on pushes/PRs; `.github/workflows/release.yml` builds Windows/Linux/macOS installers on `v*` tags and publishes a GitHub release.

The committed tuning is calibrated against the AutoPilot, not against a perfect player. The bot is intentionally simple; the balance report documents its assumptions and caveats. The balance targets live in `data/economy.json` so changing costs, rewards, levels, vehicles or physics can be re-checked by re-running the report and tests.

---

## 13. Design constraints traceability

| Requirement | Where it lives |
|---|---|
| Custom game engine (loop, scenes, entities, physics, camera, save/load, asset pipeline) | `core/engine.js`, `core/ecs.js`, `physics/*`, `core/save.js`, `core/assets.js`, scenes |
| Deterministic physics for vehicle–terrain interaction | `physics/vehicle.js`, `physics/world.js`, `physics/tuning.js`, replay tests |
| Destructible/obstacle terrain + level generator/format | heightfield terrain, crystal barriers, seeded segment generator (`data/levels.json`, `game/levelgen.js`) |
| Custom economy system + simulation | `economy/economy.js`, `economy/simulator.js`, `scripts/balance.mjs`, `data/economy.json`, `docs/BALANCE.md` |
| Custom vehicle engine, 30 vehicles, modular assembly | `vehicle/spec.js`, `data/vehicles.json`, `game/vehicle-art.js`, `scripts/generate-vehicles.mjs` |
| Custom music/sound engine | `audio/synth-core.js`, `audio/audio-engine.js` (Web Audio graph, adaptive layers, mixer, SFX, engine loop) |
| Custom UI engine | `ui/theme.js`, `ui/draw.js`, `ui/widgets.js`, `ui/layout.js`; all scenes; Systems Lab |
| Gameplay loop (drive → earn → upgrade → unlock → repeat) | `game/scenes/play.js`, `garage.js`, `levelselect.js`, `economy/economy.js` |
| Windows / Linux / macOS builds and release | Electron shell + electron-builder targets + `.github/workflows/release.yml` + GitHub Releases |
| No third-party game engine / economy / audio / UI framework | implementation from scratch; only Electron is a shell, devDependencies are tooling |
| 60 FPS target on mid-range hardware | fixed 120 Hz physics with interpolated render, culling, particle cap, retained-widget UI, procedural caches; FPS counter with `?debug=1` |
| Modular, documented, data-driven code | JSON configs + generators, architecture doc, unit tests, Systems Lab |

---

## 14. Known limitations and deliberate trade-offs

- **Balance bot is full-throttle.** It understands gaps/abilities but not elegant braking; routes that it fails are still potentially clearable by a human playing more carefully. The report states this. Some vehicle classes (light boost racers/skimmers) are less forgiving than tanks for the bot; this is visible in the balance run data and is accepted for v0.1.0.
- **Route 1 is a tutorial gate.** It requires one armor level for the bot, but a skilled human might clear it unupgraded by controlling landing speeds. This is intended.
- **No touch driving pedals.** Pointer/touch works for menus and sliders, and the UI supports touch, but the driving controls target keyboard/gamepad (desktop release). The web build does run on touch devices.
- **Unsigned builds.** macOS Gatekeeper and Windows SmartScreen will ask for confirmation; no notarization/signing certificates are configured.
- **No high-score cloud / multiplayer / online services.** Save data is local only.
- **`quality` setting is stored but not yet wired** to a reduced-effects mode; the particle cap and culling already provide predictable performance.
- **Custom physics is an arcade approximation**, not a general rigid-body engine: wheels are ray springs, bodies are single chassis + point hull contacts, terrain is a 1D heightfield. It is deterministic, testable and tuned for game feel rather than real vehicle dynamics.
- **Audio is synthesized and therefore stylised**; it is not intended to replicate orchestral/sample-based soundtracks.

---

## 15. Debug flags

Append to the URL (ignored unless present):

| Flag | Effect |
|---|---|
| `?scene=menu\|levels\|garage\|play\|settings\|lab` | Enter a specific scene |
| `?level=<levelId>` | Route used with `scene=play` |
| `?autoplay=1` | AutoPilot drives the run (with `scene=play`) |
| `?demo=1` | Rich in-memory demo save (never persisted) and no localStorage writes |
| `?fresh=1` | Clear the stored save before boot |
| `?debug=1` | FPS counter overlay |

`window.__aetheria` exposes `{app, engine, input, audio, assets, economy}` for debugging and preview automation. `scripts/preview.mjs` uses these flags to recapture the README screenshots.
