// Aetheria — gameplay scene.
//
// Fixed-step physics (World) + real-time presentation (camera, particles, HUD,
// audio automation, UI overlays). Rewards are applied exactly once when the
// run ends. The same deterministic World runs headlessly for the balance bot.

import { generateLevel } from '../levelgen.js';
import { World } from '../../physics/world.js';
import { WorldRenderer, CAMERA_ANCHOR_X, CAMERA_ANCHOR_Y } from '../world-render.js';
import { Particles } from '../particles.js';
import { AutoPilot } from '../bot.js';
import { UI, Button, Panel, Label } from '../../ui/widgets.js';
import { theme, VW, VH } from '../../ui/theme.js';
import {
  drawText, panel, bar, icon, drawShards, rgba, keycap, measureText, glowCircle,
} from '../../ui/draw.js';
import { clamp, clamp01, damp, formatInt, mixHex } from '../../core/math.js';

const ABILITY_NAME = { jump: 'AETHER JUMP', boost: 'PHASE BOOST', glide: 'RIFT GLIDE', shield: 'AEGIS SHIELD', ram: 'RAM DRIVE' };
const ABILITY_ICON = { jump: 'jump', boost: 'boost', glide: 'glide', shield: 'shield', ram: 'ram' };
const ABILITY_TINT = { jump: '#7df9ff', boost: '#ffb45e', glide: '#a8a0ff', shield: '#8dfbff', ram: '#ff6b7a' };

export class PlayScene {
  constructor(app, engine) {
    this.app = app;
    this.engine = engine;
    this.input = engine.input;
    this.state = 'playing';
    this.time = 0;
    this.ui = null;
    this.skipUIUntilNextFrame = false;
    this.results = null;
    this.autopilot = null;
    this.abilityPending = false;
    this.dustTimer = 0;
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.showTutorial = false;
    this.runTime = 0;
    this.resultTimer = 0;
    this.levelId = null;
  }

  enter(params = {}) {
    const app = this.app;
    this.levelId = params.levelId || app.levels[0].id;
    const def = app.levelById.get(this.levelId) || app.levels[0];
    this.levelDef = def;
    this.level = generateLevel(def);
    this.spec = app.economy.getEquippedSpec();
    if (!this.spec) {
      // Defensive: no vehicle (corrupt save) — go back to the menu.
      this.engine.go('menu', {}, { instant: true });
      return;
    }
    this.world = new World({ level: this.level, spec: this.spec });
    this.renderer = new WorldRenderer(this.level);
    this.particles = new Particles(this.level.seed);
    this.camera = {
      x: this.world.vehicle.x + 2.7,
      y: 0,
      pxPerM: 42,
      anchorX: CAMERA_ANCHOR_X,
      anchorY: CAMERA_ANCHOR_Y,
    };
    this.state = 'playing';
    this.time = 0;
    this.runTime = 0;
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.abilityPending = false;
    this.dustTimer = 0;
    this.ui = null;
    this.results = null;
    this.resultTimer = 0;
    this.skipUIUntilNextFrame = false;
    this.sfxCooldowns = {};
    this.showTutorial = !app.save.tutorialSeen && app.save.settings.showHints !== false;
    this.autopilot = params.autoplay || app.debug.autoplay ? new AutoPilot(this.level, this.spec) : null;
    this.app.audio.setMode('play');
    this.app.audio.setIntensity(0.25);
  }

  exit() {
    this.app.audio.stopVehicleLoop();
    if (this.ui) this.ui.enabled = false;
  }

  // ---- input / state ----------------------------------------------------
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.abilityPending = false;
    this.ui = this._makeUI(() => this.resume());
    this.pauseButtons = [];
    const panelX = 420;
    const panelY = 188;
    const widgets = [];
    widgets.push(new Panel({
      x: panelX, y: panelY, w: 440, h: 314,
      opts: { fill: 'rgba(7,11,26,0.96)', stroke: theme.colors.lineHi, cut: 14, glow: 16, glowColor: theme.colors.cyan },
    }));
    widgets.push(new Label({ x: 640, y: panelY + 28, text: 'PAUSED', size: 34, weight: '700', family: 'display', align: 'center', color: theme.colors.text, letterSpacing: 4 }));
    widgets.push(new Label({
      x: 640, y: panelY + 74, text: `${this.level.name.toUpperCase()}  ·  ${formatInt(this.world.distance)} m`,
      size: 11, weight: '600', align: 'center', color: theme.colors.textDim, letterSpacing: 1.4,
    }));
    const resume = new Button({
      x: 470, y: panelY + 108, w: 340, h: 48, label: 'RESUME', iconName: 'play', variant: 'primary', size: 15,
      onClick: () => this.resume(),
    });
    const restart = new Button({
      x: 470, y: panelY + 168, w: 340, h: 44, label: 'RESTART ROUTE', iconName: 'reset', variant: 'ghost', size: 12,
      onClick: () => this.engine.go('play', { levelId: this.levelId }, { duration: 0.12 }),
    });
    const retreat = new Button({
      x: 470, y: panelY + 224, w: 340, h: 44, label: 'RETREAT TO GARAGE', iconName: 'back', variant: 'danger', size: 12,
      onClick: () => this.retreat(),
    });
    widgets.push(resume, restart, retreat);
    this.ui.setWidgets(widgets);
    this.ui.focus = resume;
    this.skipUIUntilNextFrame = true;
    this.app.audio.updateVehicle({ active: true, paused: true, speed: 0, topSpeed: this.spec.topSpeed });
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui = null;
    this.skipUIUntilNextFrame = true;
  }

  retreat() {
    if (this.state !== 'paused') return;
    // Keep the shards earned so far, but no completion bonus.
    this.app.economy.applyRunRewards(this.levelId, {
      distance: this.world.distance,
      kills: this.world.kills,
      completed: false,
    });
    this.app.persistSave();
    this.engine.go('garage', { returnTo: 'menu' });
  }

  _makeUI(onBack) {
    const ui = new UI({
      input: this.input,
      sound: (name, opts) => this.app.audio.play(name, opts),
      economy: this.app.economy,
      onBack,
    });
    ui.economy = this.app.economy;
    return ui;
  }

  _showResults() {
    const app = this.app;
    const world = this.world;
    const completed = world.state === 'finished';
    const levelResult = app.economy.applyRunRewards(this.levelId, {
      distance: world.distance,
      kills: world.kills,
      completed,
    });
    const nextId = app.economy.getNextLevelId(this.levelId);
    const nextLevel = nextId ? app.levelById.get(nextId) : null;
    this.results = {
      completed,
      breakdown: levelResult.breakdown,
      levelResult,
      nextLevelId: completed ? nextId : null,
      nextLevelName: nextLevel?.name || null,
      levelName: this.level.name,
      distance: world.distance,
      kills: world.kills,
      time: world.time,
    };
    this.state = 'results';
    this.showTutorial = false;
    if (!app.save.tutorialSeen) {
      app.save.tutorialSeen = true;
      app.persistSave();
    } else {
      app.persistSave();
    }
    this.app.audio.setMode('results');
    this.app.audio.setIntensity(0.2);
    this.app.audio.stopVehicleLoop();
    this.ui = this._makeUI(() => this.engine.go('levels'));
    this.ui.setWidgets(this._resultWidgets());
    const focusables = this.ui.getFocusable();
    this.ui.focus = this.resultPrimary || focusables.find((w) => w.variant === 'primary') || focusables[0] || null;
    this.skipUIUntilNextFrame = true;
  }

  _resultWidgets() {
    const r = this.results;
    const app = this.app;
    const widgets = [];
    const px = 330;
    const py = 86;
    const pw = 620;
    const ph = 566;
    widgets.push(new Panel({
      x: px, y: py, w: pw, h: ph,
      opts: { fill: 'rgba(7,11,26,0.97)', stroke: r.completed ? theme.colors.good : theme.colors.danger, cut: 16, glow: 18, glowColor: r.completed ? theme.colors.good : theme.colors.danger },
    }));
    widgets.push(new Label({
      x: 640, y: py + 24, text: r.completed ? 'ROUTE CLEARED' : 'WRECKED IN ETHERIA',
      size: 36, weight: '700', family: 'display', align: 'center',
      color: r.completed ? theme.colors.good : theme.colors.danger, letterSpacing: 2.4,
      glow: 14,
    }));
    widgets.push(new Label({
      x: 640, y: py + 78, text: `${r.levelName.toUpperCase()}  ·  ${formatInt(r.distance)} m  ·  ${r.time.toFixed(1)}s`,
      size: 11, weight: '600', align: 'center', color: theme.colors.textDim, letterSpacing: 1.4,
    }));
    let y = py + 124;
    const addRow = (label, value, color = theme.colors.text, valueColor = theme.colors.text) => {
      widgets.push(new Label({ x: px + 46, y, text: label, size: 11, weight: '700', color, letterSpacing: 1.2 }));
      widgets.push(new Label({ x: px + pw - 46, y, text: value, size: 13, weight: '700', family: 'mono', color: valueColor, align: 'right' }));
      y += 30;
    };
    addRow('DISTANCE', `+ ${formatInt(r.breakdown.distance)}`, theme.colors.textDim, theme.colors.shard);
    addRow(`DESTROYED × ${r.kills}`, `+ ${formatInt(r.breakdown.kills)}`, theme.colors.textDim, theme.colors.shard);
    if (r.completed) addRow('ROUTE CLEAR', `+ ${formatInt(r.breakdown.completion)}`, theme.colors.textDim, theme.colors.shard);
    if (r.breakdown.firstClearFlag) addRow('FIRST CLEAR BONUS', `+ ${formatInt(r.breakdown.firstClear)}`, theme.colors.gold, theme.colors.gold);
    y += 6;
    widgets.push(new Label({ x: px + 46, y, text: 'EARNED', size: 14, weight: '700', color: theme.colors.gold, letterSpacing: 2 }));
    widgets.push(new Label({ x: px + pw - 46, y: y - 4, text: `◈ ${formatInt(r.breakdown.total)}`, size: 24, weight: '700', family: 'mono', color: theme.colors.shard, align: 'right' }));
    y += 44;
    if (r.completed && r.nextLevelName) {
      const isNew = r.breakdown.firstClearFlag;
      widgets.push(new Label({
        x: 640, y, text: `${isNew ? 'NEW ROUTE UNLOCKED' : 'NEXT ROUTE'} — ${r.nextLevelName.toUpperCase()}`,
        size: 11, weight: '700', align: 'center', color: isNew ? theme.colors.cyan : theme.colors.textDim, letterSpacing: 1.4,
      }));
    } else if (!r.completed) {
      widgets.push(new Label({
        x: 640, y, text: 'THE GARAGE IS STILL OPEN. UPGRADE AND TRY AGAIN.',
        size: 10, weight: '600', align: 'center', color: theme.colors.textMute, letterSpacing: 1.2,
      }));
    }
    // Buttons along the bottom of the panel.
    const bw = 170;
    const bh = 46;
    const by = py + ph - 70;
    const buttons = [];
    const retry = new Button({
      x: px + 28, y: by, w: bw, h: bh, label: 'RETRY', iconName: 'reset', variant: 'ghost', size: 12,
      onClick: () => this.engine.go('play', { levelId: this.levelId }, { duration: 0.14 }),
    });
    const garage = new Button({
      x: px + pw - 28 - bw, y: by, w: bw, h: bh, label: 'GARAGE', iconName: 'gear', variant: 'ghost', size: 12,
      onClick: () => this.engine.go('garage', { returnTo: 'menu' }),
    });
    buttons.push(retry, garage);
    if (r.completed && r.nextLevelId) {
      const next = new Button({
        x: px + 28 + bw + 18, y: by, w: pw - 2 * (28 + bw) - 2 * 18, h: bh, label: 'NEXT ROUTE', iconName: 'play', variant: 'primary', size: 14,
        onClick: () => this.engine.go('play', { levelId: r.nextLevelId }, { duration: 0.14 }),
      });
      buttons.push(next);
      this.resultPrimary = next;
    } else if (!r.completed) {
      const levels = new Button({
        x: px + 28 + bw + 18, y: by, w: pw - 2 * (28 + bw) - 2 * 18, h: bh, label: 'ROUTE SELECT', iconName: 'next', variant: 'primary', size: 13,
        onClick: () => this.engine.go('levels', {}, { duration: 0.14 }),
      });
      buttons.push(levels);
      this.resultPrimary = levels;
    } else {
      // Final route cleared: make route select the primary action.
      const levels = new Button({
        x: px + 28 + bw + 18, y: by, w: pw - 2 * (28 + bw) - 2 * 18, h: bh, label: 'ROUTE SELECT', iconName: 'next', variant: 'primary', size: 13,
        onClick: () => this.engine.go('levels', {}, { duration: 0.14 }),
      });
      buttons.push(levels);
      this.resultPrimary = levels;
    }
    this.resultButtons = buttons;
    for (const b of buttons) widgets.push(b);
    return widgets;
  }

  // ---- per-step simulation ----------------------------------------------
  fixedUpdate(dt) {
    if (this.state !== 'playing') return;
    const world = this.world;
    let controls;
    if (this.autopilot) {
      controls = this.autopilot.controls(world, dt);
    } else {
      controls = {
        throttle: (this.input.isDown('throttle') ? 1 : 0) - (this.input.isDown('brake') ? 1 : 0),
        ability: this.abilityPending,
      };
    }
    this.abilityPending = false;
    world.step(dt, controls);
    this._consumeEvents();
    this.runTime += dt;
    this._emitDust(dt);
    if (world.state !== 'running' && this.state === 'playing') {
      this.state = 'ending';
      this.resultTimer = 1.05;
    }
  }

  _pan(x) {
    return clamp(((x - this.camera.x) * this.camera.pxPerM) / 620, -1, 1);
  }

  _consumeEvents() {
    const world = this.world;
    if (!world.events.length) return;
    const env = this.level.environment;
    const particleColors = this.renderer.creaturePalette;
    for (const ev of world.events) {
      const pan = this._pan(ev.x ?? world.vehicle.x);
      switch (ev.type) {
        case 'ability': {
          const kind = ev.kind;
          this.app.audio.play(kind, { pan: 0, gain: 0.9 });
          if (kind === 'jump') {
            this.particles.burst(world.vehicle.x, world.vehicle.y - 0.5, { count: 14, kind: 'dust', color: env.accent, speed: [1, 4], gravity: 2, angle: [Math.PI * 0.9, Math.PI * 1.1], size: [0.05, 0.14], life: [0.25, 0.5] });
            this.particles.spawn({ x: world.vehicle.x, y: world.vehicle.y - 0.4, kind: 'ring', color: env.accent, size: 0.3, life: 0.35, vx: 0, vy: 0, gravity: 0, additive: true, grow: 3.5 });
          } else if (kind === 'boost' || kind === 'ram') {
            this.particles.burst(world.vehicle.x - Math.cos(world.vehicle.angle) * 1.4, world.vehicle.y - Math.sin(world.vehicle.angle) * 1.4, { count: 22, kind: 'spark', color: kind === 'ram' ? '#ff8a95' : '#ffc06a', speed: [2, 8], gravity: 0, angle: [Math.PI * 0.85, Math.PI * 1.15], size: [0.04, 0.12], life: [0.2, 0.5] });
          } else if (kind === 'glide') {
            this.particles.spawn({ x: world.vehicle.x, y: world.vehicle.y, kind: 'ring', color: env.accent, size: 0.5, life: 0.5, additive: true, grow: 2.5 });
          } else if (kind === 'shield') {
            this.particles.spawn({ x: world.vehicle.x, y: world.vehicle.y, kind: 'ring', color: '#8dfbff', size: 0.8, life: 0.5, additive: true, grow: 2.2 });
          }
          break;
        }
        case 'abilityDenied':
          this.app.audio.play('abilityDenied', { gain: 0.55 });
          break;
        case 'land':
          if (ev.intensity > 2.6) {
            this.app.audio.play('land', { pan, gain: clamp(ev.intensity / 12, 0.2, 1), pitch: clamp(1.2 - ev.intensity * 0.025, 0.7, 1.2) });
            this.particles.burst(world.vehicle.x, world.vehicle.y - 0.7, { count: 6 + Math.floor(ev.intensity), kind: 'dust', color: '#a9b8d6', speed: [0.5, 3], gravity: 1.5, angle: [Math.PI * 0.8, Math.PI * 1.2], size: [0.06, 0.18], life: [0.25, 0.6] });
            this.shakeMag = Math.max(this.shakeMag, clamp(ev.intensity * 0.28, 0, 6));
          }
          break;
        case 'impact': {
          const g = clamp(ev.intensity / 14, 0.2, 1);
          this.app.audio.play('impact', { pan, gain: g, pitch: clamp(1.2 - ev.intensity * 0.02, 0.7, 1.3) });
          this.particles.burst(ev.x, ev.y, { count: 8 + Math.floor(ev.intensity), kind: 'spark', color: '#ffe0a0', speed: [1, 7], gravity: 10, angle: [Math.PI * 0.2, Math.PI * 1.1], size: [0.04, 0.11], life: [0.2, 0.5] });
          this.shakeMag = Math.max(this.shakeMag, clamp(ev.intensity * 0.42, 0, 11));
          break;
        }
        case 'damage':
          // Damage is surfaced through impacts; add a tiny shake for non-impact sources.
          if (ev.amount > 6) this.shakeMag = Math.max(this.shakeMag, clamp(ev.amount * 0.25, 0, 7));
          break;
        case 'kill': {
          this.app.audio.play('kill', { pan, gain: 0.85, pitch: ev.kind === 'brute' ? 0.75 : ev.kind === 'crawler' ? 0.9 : 1.15 });
          const color = particleColors[ev.kind] || env.accent;
          this.particles.burst(ev.x, ev.y, { count: 18, kind: 'spark', color, speed: [2, 8], gravity: 8, angle: [0, Math.PI * 2], size: [0.05, 0.15], life: [0.3, 0.75] });
          this.particles.burst(ev.x, ev.y, { count: 6, kind: 'shard', color, speed: [1.5, 5], gravity: 10, angle: [0, Math.PI * 2], size: [0.06, 0.16], life: [0.4, 0.9], additive: false });
          this.shakeMag = Math.max(this.shakeMag, 0.6);
          break;
        }
        case 'creatureHit':
          this.app.audio.play('creatureHit', { pan, gain: 0.8 });
          this.particles.burst(ev.x, ev.y, { count: 8, kind: 'dust', color: particleColors[ev.kind] || env.accent, speed: [1, 4], gravity: 3, angle: [0, Math.PI * 2], size: [0.05, 0.14], life: [0.25, 0.55] });
          this.shakeMag = Math.max(this.shakeMag, 0.9);
          break;
        case 'crystalBreak': {
          this.app.audio.play('crystalBreak', { pan, gain: 0.9 });
          this.particles.burst(ev.x, ev.y, { count: 26, kind: 'shard', color: env.accent, speed: [2, 9], gravity: 12, angle: [0, Math.PI * 2], size: [0.05, 0.17], life: [0.35, 0.9], additive: true });
          this.particles.burst(ev.x, ev.y, { count: 8, kind: 'spark', color: '#ffffff', speed: [1, 6], gravity: 6, angle: [0, Math.PI * 2], size: [0.04, 0.1], life: [0.2, 0.5] });
          this.particles.spawn({ x: ev.x, y: ev.y, kind: 'ring', color: env.accent, size: 0.5, life: 0.45, additive: true, grow: 3.2 });
          this.shakeMag = Math.max(this.shakeMag, 2.4);
          break;
        }
        case 'crystalHit':
          this.app.audio.play('crystalHit', { pan, gain: 0.8 });
          this.particles.burst(ev.x, ev.y, { count: 10, kind: 'spark', color: env.accent, speed: [2, 6], gravity: 8, angle: [0, Math.PI * 2], size: [0.04, 0.11], life: [0.2, 0.5] });
          this.shakeMag = Math.max(this.shakeMag, 1.8);
          break;
        case 'finish':
          this.app.audio.play('finish', { gain: 1 });
          this.particles.burst(ev.x, ev.y + 2, { count: 30, kind: 'spark', color: env.accent, speed: [3, 12], gravity: 4, angle: [0, Math.PI * 2], size: [0.05, 0.14], life: [0.4, 1.1] });
          break;
        case 'fail':
          this.app.audio.play('fail', { gain: 1 });
          this.shakeMag = Math.max(this.shakeMag, 5);
          break;
        default:
          break;
      }
    }
    world.events.length = 0;
  }

  _emitDust(dt) {
    const v = this.world.vehicle;
    this.dustTimer -= dt;
    if (this.dustTimer > 0) return;
    if (!v.grounded || v.speed < 4) {
      this.dustTimer = 0.06;
      return;
    }
    this.dustTimer = 0.032;
    for (const w of v.wheels) {
      if (!w.grounded) continue;
      this.particles.spawn({
        x: w.contactX ?? v.x,
        y: (w.contactY ?? (v.y - 0.6)) + 0.05,
        vx: v.vx * 0.18 + (this.particles.rng.next() - 0.5) * 1.6,
        vy: 0.5 + this.particles.rng.next() * 1.5,
        life: 0.35 + this.particles.rng.next() * 0.4,
        size: 0.035 + this.particles.rng.next() * 0.055,
        color: '#a9b8d6',
        kind: 'dust',
        gravity: -0.2,
        drag: 1.4,
        alpha: 0.4,
      });
    }
  }

  // ---- per-frame presentation ------------------------------------------
  update(dt) {
    this.time += dt;
    const input = this.input;
    const app = this.app;

    if (this.state === 'playing') {
      if (this.autopilot == null) {
        if (input.wasPressed('pause')) {
          this.pause();
        } else if (input.wasPressed('restart')) {
          this.engine.go('play', { levelId: this.levelId }, { duration: 0.12 });
          return;
        } else if (input.wasPressed('ability')) {
          this.abilityPending = true;
        }
      } else if (input.wasPressed('pause')) {
        this.pause();
      }
    }

    if (this.ui && !this.skipUIUntilNextFrame) {
      this.ui.economy = app.economy;
      this.ui.update(dt);
    }
    this.skipUIUntilNextFrame = false;

    const world = this.world;
    const v = world.vehicle;

    // Camera smoothing (visual only; physics stays fixed-step deterministic).
    if (this.state === 'playing' || this.state === 'ending') {
      const targetX = v.x + 2.7 + clamp(v.vx * 0.05, 0, 2.2);
      const targetY = Math.max(0, v.y - 1.35);
      this.camera.x = damp(this.camera.x, targetX, 4.5, dt);
      this.camera.y = damp(this.camera.y, targetY, 2.2, dt);
    }
    // Shake decay.
    this.shakeMag *= Math.exp(-6 * dt);
    if (this.shakeMag < 0.03) this.shakeMag = 0;
    this.shakeX = Math.sin(this.time * 93) * this.shakeMag;
    this.shakeY = Math.cos(this.time * 71) * this.shakeMag;

    if (this.state === 'playing') {
      // Tutorial fades away once the player is actually driving.
      if (this.showTutorial && (v.x > 48 || this.runTime > 6.5)) {
        this.showTutorial = false;
        if (!app.save.tutorialSeen) {
          app.save.tutorialSeen = true;
          app.persistSave();
        }
      }
      const throttleHeld = input.isDown('throttle') ? 1 : this.autopilot ? 1 : 0;
      app.audio.updateVehicle({
        active: true,
        paused: false,
        speed: v.speed,
        topSpeed: this.spec.topSpeed,
        throttle: throttleHeld,
        boost: v.boostTimer > 0,
        hover: !!this.spec.visual.hover,
      });
      const speedNorm = clamp01(v.speed / this.spec.topSpeed);
      const hurt = 1 - clamp01(v.health / v.maxHealth);
      const danger = clamp01(0.2 + speedNorm * 0.5 + hurt * 0.34 + (v.boostTimer > 0 ? 0.14 : 0));
      app.audio.setIntensity(danger);
    } else if (this.state === 'paused') {
      app.audio.updateVehicle({ active: true, paused: true, speed: 0, topSpeed: this.spec.topSpeed });
    } else if (this.state === 'ending') {
      app.audio.updateVehicle({ active: true, paused: true, speed: 0, topSpeed: this.spec.topSpeed });
      this.resultTimer -= dt;
      if (this.resultTimer <= 0) this._showResults();
    }

    if (this.state === 'playing' || this.state === 'ending' || this.state === 'results') {
      this.particles.update(dt);
    }
  }

  // ---- rendering --------------------------------------------------------
  draw(ctx, alpha) {
    const world = this.world;
    const cam = this.camera;
    const app = this.app;
    const t = this.time;

    this.renderer.draw(ctx, {
      world,
      camera: cam,
      alpha,
      time: t,
      shake: { x: this.shakeX, y: this.shakeY },
      particles: this.particles,
    });

    // Speed-edge glow while boosting / at high velocity.
    const v = world.vehicle;
    const speedFrac = clamp01(v.speed / this.spec.topSpeed);
    if (speedFrac > 0.72 || v.boostTimer > 0) {
      const side = ctx.createLinearGradient(0, 0, VW, 0);
      side.addColorStop(0, rgba(this.spec.visual.colors.glow, 0.14 * clamp01((speedFrac - 0.65) * 2.4)));
      side.addColorStop(0.16, 'rgba(0,0,0,0)');
      side.addColorStop(0.84, 'rgba(0,0,0,0)');
      side.addColorStop(1, rgba(this.spec.visual.colors.glow, 0.14 * clamp01((speedFrac - 0.65) * 2.4)));
      ctx.fillStyle = side;
      ctx.fillRect(0, 0, VW, VH);
    }

    // HUD is hidden on the results overlay to keep the panel clean.
    if (this.state !== 'results') this._drawHud(ctx);

    if (this.state === 'paused' || this.state === 'results') {
      ctx.fillStyle = rgba('#02030a', this.state === 'paused' ? 0.66 : 0.74);
      ctx.fillRect(0, 0, VW, VH);
    }
    if (this.ui) this.ui.draw(ctx);
  }

  _drawHud(ctx) {
    const v = this.world.vehicle;
    const world = this.world;
    const t = this.time;
    const env = this.level.environment;
    const c = theme.colors;
    const hpFrac = clamp01(v.health / v.maxHealth);
    const hpColor = hpFrac > 0.55 ? c.good : hpFrac > 0.25 ? c.amber : c.danger;

    // Top-left: route / distance.
    panel(ctx, 24, 18, 392, 96, { fill: 'rgba(4,8,18,0.62)', stroke: rgba(c.line, 0.65), cut: 12, lineWidth: 1 });
    drawText(ctx, this.level.name.toUpperCase(), 44, 32, { size: 9, weight: '700', color: env.accent, letterSpacing: 2, glow: 6 });
    drawText(ctx, `${formatInt(world.distance)} m`, 44, 48, { size: 28, weight: '700', family: 'mono', color: c.text, baseline: 'top' });
    drawText(ctx, `/ ${formatInt(world.finishX)} m`, 396, 62, { size: 11, weight: '600', family: 'mono', color: c.textMute, align: 'right', baseline: 'top' });
    bar(ctx, 44, 86, 352, 6, clamp01(world.distance / world.finishX), env.accent, { glow: 8 });
    icon(ctx, 'flag', 374, 82, 12, env.accent, 0.9);

    // Top-centre: speed.
    panel(ctx, 540, 18, 200, 86, { fill: 'rgba(4,8,18,0.55)', stroke: rgba(c.line, 0.55), cut: 12, lineWidth: 1 });
    drawText(ctx, 'VELOCITY', 640, 30, { size: 9, weight: '700', color: c.textMute, align: 'center', letterSpacing: 2 });
    drawText(ctx, String(Math.round(v.speed * 3.6)), 640, 44, { size: 32, weight: '700', family: 'mono', color: c.text, align: 'center', baseline: 'top', glow: v.boostTimer > 0 ? 12 : 0, glowColor: c.cyan });
    drawText(ctx, 'KM/H', 640, 84, { size: 8, weight: '700', color: c.textMute, align: 'center', letterSpacing: 1.5 });

    // Top-right: hull + run earnings.
    panel(ctx, 884, 18, 372, 96, { fill: 'rgba(4,8,18,0.62)', stroke: rgba(c.line, 0.65), cut: 12, lineWidth: 1 });
    drawText(ctx, 'HULL INTEGRITY', 904, 32, { size: 9, weight: '700', color: c.textMute, letterSpacing: 1.8 });
    drawText(ctx, `${Math.ceil(v.health)} / ${Math.round(v.maxHealth)}`, 1236, 32, { size: 11, weight: '700', family: 'mono', color: hpColor, align: 'right' });
    bar(ctx, 904, 49, 332, 9, hpFrac, hpColor, { glow: 10, segments: 10 });
    const runRewards = this.app.economy.calculateRunRewards(this.levelId, { distance: world.distance, kills: world.kills, completed: false });
    drawText(ctx, 'RUN EARNINGS', 904, 66 + 4, { size: 8, weight: '700', color: c.textMute, letterSpacing: 1.6, baseline: 'top' });
    drawShards(ctx, formatInt(runRewards.total), 904, 95, { size: 15 });

    // Bottom-left: ability charge.
    const chargeFrac = clamp01(v.charge / this.spec.charge.max);
    const ready = v.charge >= this.spec.charge.cost && v.abilityCooldown <= 0;
    panel(ctx, 24, 626, 372, 76, { fill: 'rgba(4,8,18,0.62)', stroke: rgba(c.line, 0.6), cut: 12, lineWidth: 1 });
    const tint = ABILITY_TINT[this.spec.ability.type] || c.cyan;
    drawText(ctx, `${ABILITY_NAME[this.spec.ability.type] || 'ABILITY'}  ·  ${ready ? 'READY' : 'CHARGING'}`, 80, 641, {
      size: 10, weight: '700', color: ready ? tint : c.textDim, letterSpacing: 1.2, glow: ready ? 6 : 0, glowColor: tint,
    });
    icon(ctx, ABILITY_ICON[this.spec.ability.type] || 'core', 40, 646, 28, ready ? tint : c.textMute, 1);
    bar(ctx, 80, 670, 180, 8, chargeFrac, ready ? tint : c.violet, { glow: ready ? 12 : 0, segments: 10 });
    drawText(ctx, `${Math.round(v.charge)}`, 264, 668, { size: 10, weight: '700', family: 'mono', color: c.textDim, align: 'right' });
    keycap(ctx, 292, 646, 'SPACE', { size: 9 });
    drawText(ctx, `${Math.round(v.charge)} / ${Math.round(this.spec.charge.max)}`, 64, 692, { size: 8, weight: '600', family: 'mono', color: c.textMute, alpha: 0.001 });

    // Bottom-right: pause/restart hint.
    drawText(ctx, 'ESC PAUSE   ·   R RESTART', 1256, 692, { size: 9, weight: '600', color: c.textMute, align: 'right', letterSpacing: 1.1 });

    // Tutorial card.
    if (this.showTutorial && this.state === 'playing') {
      panel(ctx, 292, 548, 696, 62, { fill: 'rgba(4,8,18,0.72)', stroke: rgba(c.cyan, 0.35), cut: 12, lineWidth: 1, glow: 8, glowColor: c.cyan });
      drawText(ctx, 'HOLD', 320, 568, { size: 10, weight: '700', color: c.textMute, letterSpacing: 1.5 });
      keycap(ctx, 362, 558, '→', { size: 11 });
      drawText(ctx, 'ACCELERATE', 404, 568, { size: 11, weight: '700', color: c.text, letterSpacing: 1.2 });
      keycap(ctx, 524, 558, '←', { size: 11 });
      drawText(ctx, 'BRAKE / REVERSE', 566, 568, { size: 11, weight: '700', color: c.text, letterSpacing: 1.2 });
      keycap(ctx, 722, 558, 'SPACE', { size: 10 });
      drawText(ctx, 'AETHER ABILITY', 780, 568, { size: 11, weight: '700', color: c.text, letterSpacing: 1.2 });
      drawText(ctx, 'Reach the Rift Gate. Smash creatures and crystals for shards. Upgrade in the garage.', 640, 592, {
        size: 9, weight: '500', color: c.textDim, align: 'center', letterSpacing: 0.6,
      });
    }

    // Sound-off note if audio is somehow still locked mid-run.
    if (!this.app.audio.ready && this.state === 'playing') {
      drawText(ctx, 'AUDIO LOCKED — CLICK OR PRESS A KEY', 640, 118, { size: 9, weight: '700', color: rgba(c.amber, 0.8), align: 'center', letterSpacing: 1.6 });
    }
  }
}
