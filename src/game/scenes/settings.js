// Aetheria — settings scene: audio mix, UX toggles, accessibility theme and
// progress reset. All values live in the save file and apply immediately.

import { ScreenBase, drawFooter, drawCornerFrame } from './common.js';
import { Button, Panel, Label, Slider, Toggle } from '../../ui/widgets.js';
import { theme, VW, VH } from '../../ui/theme.js';
import { drawText, rgba } from '../../ui/draw.js';
import { Backdrop, MENU_ENV } from '../backdrop.js';

export class SettingsScene extends ScreenBase {
  constructor(app, engine) {
    super(app, engine);
    this.backdrop = new Backdrop(MENU_ENV, 19);
    this.confirmReset = false;
    this.note = '';
    this.noteT = 0;
  }

  audioMode() {
    return 'settings';
  }

  makeWidgets() {
    const app = this.app;
    const s = app.save.settings;
    const widgets = [];
    widgets.push(new Button({
      x: 30, y: 26, w: 114, h: 40, label: 'BACK', iconName: 'back', variant: 'quiet', size: 12,
      onClick: () => this.goBack(),
    }));
    widgets.push(new Panel({
      x: 260, y: 120, w: 760, h: 520,
      opts: { fill: 'rgba(7,11,26,0.9)', stroke: theme.colors.line, cut: 16, glow: 10, glowColor: theme.colors.violet },
    }));
    widgets.push(new Label({ x: 300, y: 146, text: 'AUDIO', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    const slider = (key, label, y) =>
      new Slider({
        x: 310, y, w: 640, h: 58, label,
        value: s[key],
        onChange: (v) => app.applySetting(key, v),
      });
    widgets.push(slider('master', 'MASTER VOLUME', 174));
    widgets.push(slider('music', 'MUSIC', 232));
    widgets.push(slider('sfx', 'SOUND EFFECTS', 290));

    widgets.push(new Label({ x: 300, y: 354, text: 'GAME', size: 11, weight: '700', color: theme.colors.cyan, letterSpacing: 2.4 }));
    widgets.push(new Toggle({
      x: 310, y: 376, w: 640, h: 46, label: 'SCREEN SHAKE', value: s.screenShake > 0.01,
      description: 'Camera shake on hard impacts', onChange: (v) => app.applySetting('screenShake', v ? 1 : 0),
    }));
    widgets.push(new Toggle({
      x: 310, y: 422, w: 640, h: 46, label: 'DRIVING HINTS', value: !!s.showHints,
      description: 'Show the control hints on your first run', onChange: (v) => app.applySetting('showHints', v),
    }));
    widgets.push(new Toggle({
      x: 310, y: 468, w: 640, h: 46, label: 'HIGH CONTRAST UI', value: !!s.highContrast,
      description: 'Bright borders and text for readability', onChange: (v) => app.applySetting('highContrast', v),
    }));
    widgets.push(new Button({
      x: 310, y: 542, w: 300, h: 44, label: this.confirmReset ? 'CONFIRM RESET' : 'RESET PROGRESS',
      iconName: 'reset', variant: 'danger', size: 12, onClick: () => this.resetProgress(),
    }));
    widgets.push(new Button({
      x: 650, y: 542, w: 300, h: 44, label: 'RETURN', iconName: 'back', variant: 'primary', size: 13,
      onClick: () => this.goBack(),
    }));
    return widgets;
  }

  resetProgress() {
    const app = this.app;
    if (!this.confirmReset) {
      this.confirmReset = true;
      app.audio.play('uiClick');
      this.ui.setWidgets(this.makeWidgets());
      // Keep focus on the reset button.
      this.ui.focus = this.ui.getFocusable().find((w) => w.label === 'CONFIRM RESET') || null;
      return;
    }
    app.resetProgress();
    this.confirmReset = false;
    this.note = 'PROGRESS RESET';
    this.noteT = 2.5;
    app.audio.play('reset');
    this.ui.setWidgets(this.makeWidgets());
    this.ui.focus = this.ui.getFocusable().find((w) => w.label === 'RESET PROGRESS') || null;
  }

  goBack() {
    this.engine.go(this.params.returnTo || 'menu');
  }

  onBack() {
    this.goBack();
  }

  updateScene(dt) {
    if (this.noteT > 0) {
      this.noteT -= dt;
      if (this.noteT <= 0) this.note = '';
    }
  }

  draw(ctx) {
    const app = this.app;
    this.backdrop.draw(ctx, { time: this.time, scrollPx: this.time * 7, ground: true });
    drawText(ctx, 'SETTINGS', 164, 44, { size: 34, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 2 });
    drawText(ctx, 'TUNE THE MIX, THE UI AND YOUR PROGRESS', 166, 74, {
      size: 10, weight: '600', color: theme.colors.textMute, letterSpacing: 1.5,
    });
    drawCornerFrame(ctx, 0.65);
    this.ui.draw(ctx);
    if (this.note) {
      drawText(ctx, this.note, 640, 104, { size: 11, weight: '700', color: theme.colors.good, align: 'center', letterSpacing: 2 });
    }
    if (!app.audio.ready) {
      drawText(ctx, 'CLICK OR PRESS A KEY TO ENABLE AUDIO', 640, 672, {
        size: 10, weight: '700', color: rgba(theme.colors.amber, 0.85), align: 'center', letterSpacing: 2,
      });
    }
    drawFooter(ctx, 'ARROWS / D-PAD — ADJUST     ENTER / A — TOGGLE     ESC / B — BACK');
  }
}
