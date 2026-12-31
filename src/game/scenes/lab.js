// Aetheria — Systems Lab: a live demo bench for the custom engines.
// UI widgets, the vehicle viewer, the adaptive audio layers and the economy
// simulator can all be exercised without leaving the game.

import { ScreenBase, drawFooter, drawAudioHint, drawCornerFrame, drawVehiclePreview } from './common.js';
import { Button, Panel, Label, Slider, Toggle, Bar } from '../../ui/widgets.js';
import { theme, VW } from '../../ui/theme.js';
import { drawText, rgba } from '../../ui/draw.js';
import { Backdrop, MENU_ENV } from '../backdrop.js';
import { drawVehicleLocal } from '../vehicle-art.js';
import { simulateProgression } from '../../economy/simulator.js';

export class LabScene extends ScreenBase {
  constructor(app, engine) {
    super(app, engine);
    this.backdrop = new Backdrop(MENU_ENV, 23);
    this.demoValue = 0.68;
    this.demoToggle = true;
    this.intensity = 0.55;
    this.track = 'menu';
    this.vehicleIndex = 0;
    this.vehicleLabel = null;
    this.trackButton = null;
    this.simLabel = null;
    this.simText = 'Runs the real physics bot through all six routes and spends shards with the auto-player.';
    this.simRunning = false;
  }

  audioMode() {
    return 'lab';
  }

  enter(params = {}) {
    super.enter(params);
    this.ui.focus = this.ui.getFocusable()[0] || null;
  }

  makeWidgets() {
    const app = this.app;
    const widgets = [];
    widgets.push(new Button({
      x: 30, y: 26, w: 114, h: 40, label: 'BACK', iconName: 'back', variant: 'quiet', size: 12,
      onClick: () => this.engine.go('menu'),
    }));

    // ---------------- Left: UI + vehicle engines ---------------------------
    widgets.push(new Panel({ x: 60, y: 112, w: 560, h: 548, opts: { fill: 'rgba(7,11,26,0.88)', stroke: theme.colors.line, cut: 14 } }));
    widgets.push(new Label({ x: 84, y: 132, text: 'UI ENGINE', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    widgets.push(new Button({ x: 84, y: 158, w: 154, h: 38, label: 'PRIMARY', variant: 'primary', size: 12, onClick: () => app.audio.play('buy') }));
    widgets.push(new Button({ x: 250, y: 158, w: 154, h: 38, label: 'GHOST', variant: 'ghost', size: 12, onClick: () => app.audio.play('equip') }));
    widgets.push(new Button({ x: 416, y: 158, w: 154, h: 38, label: 'GOLD', variant: 'gold', size: 12, onClick: () => app.audio.play('unlock') }));
    widgets.push(new Slider({
      x: 84, y: 212, w: 512, h: 58, label: 'LAYOUT SLIDER', value: this.demoValue,
      onChange: (v) => {
        this.demoValue = v;
      },
    }));
    widgets.push(new Toggle({
      x: 84, y: 280, w: 512, h: 46, label: 'FOCUSABLE TOGGLE', value: this.demoToggle,
      description: 'Toggle widgets are keyboard / D-pad focusable too', onChange: (v) => {
        this.demoToggle = v;
      },
    }));
    widgets.push(new Bar({
      x: 84, y: 336, w: 512, h: 8, value: this.demoValue, color: theme.colors.cyan, segments: 16,
      label: 'PROGRESS BAR', valueText: `${Math.round(this.demoValue * 100)}%`,
    }));
    widgets.push(new Label({ x: 84, y: 380, text: 'VEHICLE ENGINE', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    widgets.push(new Button({
      x: 84, y: 404, w: 44, h: 36, iconName: 'back', iconSize: 15, variant: 'quiet',
      onClick: () => this.cycleVehicle(-1),
    }));
    widgets.push(new Button({
      x: 138, y: 404, w: 44, h: 36, iconName: 'next', iconSize: 15, variant: 'quiet',
      onClick: () => this.cycleVehicle(1),
    }));
    this.vehicleLabel = new Label({ x: 300, y: 412, text: '', size: 12, weight: '700', color: theme.colors.text, align: 'center', letterSpacing: 1 });
    widgets.push(this.vehicleLabel);

    // ---------------- Right: audio + economy ------------------------------
    widgets.push(new Panel({ x: 660, y: 112, w: 560, h: 548, opts: { fill: 'rgba(7,11,26,0.88)', stroke: theme.colors.line, cut: 14 } }));
    widgets.push(new Label({ x: 684, y: 132, text: 'AUDIO ENGINE', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    const sfx = [['JUMP', 'jump'], ['BOOST', 'boost'], ['GLIDE', 'glide'], ['IMPACT', 'impact'], ['CRYSTAL', 'crystalBreak'], ['FINISH', 'finish']];
    sfx.forEach(([label, name], i) => {
      widgets.push(new Button({
        x: 684 + (i % 3) * 170, y: 158 + Math.floor(i / 3) * 46, w: 158, h: 36, label, variant: 'ghost', size: 11,
        onClick: () => {
          app.audio.play(name);
        },
      }));
    });
    widgets.push(new Slider({
      x: 684, y: 262, w: 512, h: 58, label: 'ADAPTIVE INTENSITY', value: this.intensity,
      format: (v) => `${Math.round(v * 100)}%`,
      onChange: (v) => {
        this.intensity = v;
        app.audio.setIntensity(v);
      },
    }));
    this.trackButton = new Button({
      x: 684, y: 330, w: 248, h: 38, label: 'TRACK: MENU', variant: 'ghost', size: 11,
      onClick: () => this.toggleTrack(),
    });
    widgets.push(this.trackButton);
    widgets.push(new Label({
      x: 950, y: 338, text: 'Sliders drive original Web Audio graph', size: 10, color: theme.colors.textMute, weight: '500',
    }));
    widgets.push(new Label({ x: 684, y: 392, text: 'ECONOMY + PHYSICS SIM', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    widgets.push(new Button({
      x: 684, y: 418, w: 512, h: 40, label: 'RUN FULL PROGRESSION SIM', iconName: 'core', variant: 'primary', size: 12,
      onClick: () => this.runSim(),
    }));
    this.simLabel = new Label({
      x: 684, y: 472, w: 512, h: 160, text: this.simText, size: 10, weight: '500', color: theme.colors.textDim, wrap: 510, lineHeight: 1.45,
    });
    widgets.push(this.simLabel);
    return widgets;
  }

  cycleVehicle(dir) {
    const n = this.app.vehicles.length;
    this.vehicleIndex = (this.vehicleIndex + dir + n) % n;
    const v = this.app.vehicles[this.vehicleIndex];
    this.vehicleLabel?.setText(`${v.name.toUpperCase()}  ·  T${v.tier} ${v.class.toUpperCase()}`);
  }

  toggleTrack() {
    this.track = this.track === 'menu' ? 'play' : 'menu';
    this.app.audio.setMode(this.track);
    this.app.audio.setIntensity(this.intensity);
    this.trackButton.label = this.track === 'menu' ? 'TRACK: MENU' : 'TRACK: DRIVE';
  }

  runSim() {
    if (this.simRunning) return;
    this.simRunning = true;
    this.simLabel?.setText('SIMULATING…  (running real physics, shopping, repeating)');
    // Let the UI paint the "SIMULATING…" state before the synchronous sim.
    setTimeout(() => {
      try {
        const r = simulateProgression({
          vehicles: this.app.vehicles,
          levels: this.app.levels,
          economyConfig: this.app.economyConfig,
          maxRunsPerLevel: 30,
          maxTotalRuns: 200,
        });
        const line = r.levels.map((l) => `${l.name.split(' ')[0].toUpperCase()}:${l.runs}${l.completed ? '' : 'X'}`).join('  ');
        this.simText =
          `ALL ROUTES ${r.completedAll ? 'CLEARED' : 'STOPPED AT ' + r.stuckAt} IN ${r.totalRuns} RUNS.\n` +
          `${line}\n` +
          `SHARDS EARNED ${r.totalShardsEarned} · SPENT ${r.totalShardsSpent} · BUYS ${r.purchases.length}`;
        this.simLabel?.setText(this.simText);
        this.app.audio.play('finish');
      } catch (err) {
        this.simText = `SIM ERROR: ${err.message}`;
        this.simLabel?.setText(this.simText);
        console.error(err);
      }
      this.simRunning = false;
    }, 60);
  }

  updateScene(dt) {
    // Keep label text synchronized if reset elsewhere.
    const v = this.app.vehicles[this.vehicleIndex];
    if (this.vehicleLabel && this.vehicleLabel.text === '') {
      this.vehicleLabel.setText(`${v.name.toUpperCase()}  ·  T${v.tier} ${v.class.toUpperCase()}`);
    }
  }

  onBack() {
    this.engine.go('menu');
  }

  draw(ctx) {
    const app = this.app;
    this.backdrop.draw(ctx, { time: this.time, scrollPx: this.time * 7, ground: true });
    drawText(ctx, 'SYSTEMS LAB', 164, 44, { size: 34, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 2 });
    drawText(ctx, 'EVERY ENGINE IS CUSTOM-BUILT. POKE THEM.', 166, 74, {
      size: 10, weight: '600', color: theme.colors.textMute, letterSpacing: 1.5,
    });
    drawCornerFrame(ctx, 0.65);
    this.ui.draw(ctx);

    // Vehicle preview on the left panel.
    const vehicle = app.vehicles[this.vehicleIndex];
    const spec = app.economy.getSpec(vehicle.id) || app.economy.getSpec(app.economy.save.equippedVehicle);
    // Note: getSpec works for any vehicle (levels default to 0 if unowned).
    drawVehiclePreview(ctx, drawVehicleLocal, app.economy.getSpec(vehicle.id), 340, 512, 275, { time: this.time });
    drawText(ctx, vehicle.tagline, 340, 630, {
      size: 10, weight: '500', color: theme.colors.textDim, align: 'center', italic: true,
    });
    drawFooter(ctx, 'ARROWS / D-PAD — FOCUS     ENTER / A — ACTIVATE     ESC / B — BACK');
    if (!app.audio.ready) drawAudioHint(ctx);
  }
}
