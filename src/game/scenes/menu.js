// Aetheria — main menu scene.

import { ScreenBase, drawShardCounter, drawFooter, drawAudioHint, drawVehiclePreview, drawCornerFrame } from './common.js';
import { Button } from '../../ui/widgets.js';
import { theme, VW, VH } from '../../ui/theme.js';
import { drawText, glowEllipse, rgba, fontString } from '../../ui/draw.js';
import { Backdrop, MENU_ENV } from '../backdrop.js';
import { drawVehicleLocal } from '../vehicle-art.js';

export class MenuScene extends ScreenBase {
  constructor(app, engine) {
    super(app, engine);
    this.backdrop = new Backdrop(MENU_ENV, 7);
    this.playBtn = null;
  }

  audioMode() {
    return 'menu';
  }

  makeWidgets() {
    const app = this.app;
    const x = 806;
    const w = 360;
    const make = (label, iconName, variant, y, h, onClick) =>
      new Button({ x, y, w, h, label, iconName, variant, size: label === 'PLAY' ? 22 : 14, onClick });
    this.playBtn = make('PLAY', 'play', 'primary', 306, 68, () => this.engine.go('levels'));
    const widgets = [
      this.playBtn,
      make('GARAGE', 'engine', 'ghost', 388, 52, () => this.engine.go('garage', { returnTo: 'menu' })),
      make('SETTINGS', 'gear', 'ghost', 452, 52, () => this.engine.go('settings', { returnTo: 'menu' })),
      make('SYSTEMS LAB', 'core', 'quiet', 516, 52, () => this.engine.go('lab')),
    ];
    if (typeof window !== 'undefined' && window.aetheria?.quit) {
      widgets.push(make('QUIT', 'close', 'quiet', 580, 46, () => window.aetheria.quit()));
    }
    return widgets;
  }

  enter(params = {}) {
    super.enter(params);
    this.ui.onBack = () => {};
    this.ui.focus = this.playBtn;
  }

  draw(ctx) {
    const app = this.app;
    const t = this.time;
    this.backdrop.draw(ctx, { time: t, scrollPx: t * 10, ground: true });

    // Soft dark cap for title legibility.
    const cap = ctx.createLinearGradient(0, 0, 0, 260);
    cap.addColorStop(0, 'rgba(3,5,13,0.75)');
    cap.addColorStop(1, 'rgba(3,5,13,0)');
    ctx.fillStyle = cap;
    ctx.fillRect(0, 0, VW, 260);

    // Title.
    ctx.save();
    ctx.font = fontString(92, '800', 'display');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '13px';
    const grad = ctx.createLinearGradient(300, 0, 980, 0);
    grad.addColorStop(0, '#f3feff');
    grad.addColorStop(0.42, theme.colors.cyan);
    grad.addColorStop(0.75, theme.colors.violet);
    grad.addColorStop(1, theme.colors.magenta);
    ctx.fillStyle = grad;
    ctx.shadowColor = theme.colors.cyan;
    ctx.shadowBlur = 36;
    ctx.fillText('AETHERIA', VW / 2, 138);
    ctx.restore();
    ctx.save();
    ctx.font = fontString(92, '800', 'display');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '13px';
    ctx.strokeStyle = rgba('#ffffff', 0.14);
    ctx.lineWidth = 1.2;
    ctx.strokeText('AETHERIA', VW / 2, 138);
    ctx.restore();
    drawText(ctx, 'ESCAPE THE RIFT', VW / 2, 196, {
      size: 13, weight: '700', color: theme.colors.textDim, align: 'center', letterSpacing: 6.5,
    });
    // Decorative rule.
    ctx.save();
    ctx.strokeStyle = rgba(theme.colors.cyan, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(VW / 2 - 170, 214);
    ctx.lineTo(VW / 2 - 18, 214);
    ctx.moveTo(VW / 2 + 18, 214);
    ctx.lineTo(VW / 2 + 170, 214);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(VW / 2, 214);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = theme.colors.cyan;
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();

    // Current vehicle showcase.
    const vehicle = app.economy.equippedVehicle;
    const spec = app.economy.getEquippedSpec();
    if (spec) {
      const vx = 386;
      const vy = 430;
      glowEllipse(ctx, vx, 548, 240, 24, spec.visual.colors.glow, 0.24);
      ctx.save();
      ctx.strokeStyle = rgba(spec.visual.colors.glow, 0.35);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(vx, 548, 220, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawVehiclePreview(ctx, drawVehicleLocal, spec, vx, vy, 430, { time: t });
      drawText(ctx, 'CURRENT VEHICLE', vx, 572, {
        size: 9, weight: '700', color: theme.colors.textMute, align: 'center', letterSpacing: 2.6,
      });
      drawText(ctx, vehicle.name.toUpperCase(), vx, 602, {
        size: 26, weight: '700', family: 'display', color: theme.colors.text, align: 'center', letterSpacing: 1,
      });
      const abilityName = { jump: 'AETHER JUMP', boost: 'PHASE BOOST', glide: 'RIFT GLIDE', shield: 'AEGIS SHIELD', ram: 'RAM DRIVE' }[spec.ability.type] || spec.ability.type;
      drawText(ctx, `TIER ${vehicle.tier}  ·  ${vehicle.class.toUpperCase()}  ·  ${abilityName}`, vx, 624, {
        size: 10, weight: '700', color: theme.colors.cyanSoft, align: 'center', letterSpacing: 1.2,
      });
      drawText(ctx, vehicle.tagline, vx, 648, {
        size: 11, weight: '500', color: theme.colors.textDim, align: 'center', italic: true,
      });
    }

    // Progress / shards.
    drawShardCounter(ctx, app.economy.shards, VW - 56, 58);
    const cleared = app.economy.save.completedLevels.length;
    drawText(ctx, `ROUTES CLEARED ${cleared}/${app.levels.length}`, VW - 56, 88, {
      size: 9, weight: '700', color: theme.colors.textMute, align: 'right', letterSpacing: 1.6,
    });

    drawCornerFrame(ctx, 0.8);

    // Side decoration above buttons.
    drawText(ctx, 'THE LAST ROAD OUT OF ETHERIA', 806, 270, {
      size: 9, weight: '700', color: theme.colors.textMute, letterSpacing: 2.2,
    });
    ctx.save();
    ctx.strokeStyle = rgba(theme.colors.cyan, 0.25);
    ctx.beginPath();
    ctx.moveTo(806, 280);
    ctx.lineTo(1166, 280);
    ctx.stroke();
    ctx.restore();

    this.ui.draw(ctx);

    drawFooter(ctx, 'ARROWS / D-PAD — NAVIGATE     ENTER / A — SELECT     ESC / B — BACK');
    if (!app.audio.ready) drawAudioHint(ctx);
    drawText(ctx, 'v0.1.0', 30, VH - 18, { size: 9, weight: '600', family: 'mono', color: theme.colors.textMute, alpha: 0.6 });
  }
}
