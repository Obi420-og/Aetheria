// Aetheria — shared scene helpers: base screen class, shard counter, footer
// control hints. UI is drawn by the custom widgets; backdrops by Backdrop.

import { UI } from '../../ui/widgets.js';
import { theme, VW, VH } from '../../ui/theme.js';
import { drawText, icon, panel, rgba, drawShards } from '../../ui/draw.js';

export class ScreenBase {
  constructor(app, engine) {
    this.app = app;
    this.engine = engine;
    this.input = engine.input;
    this.time = 0;
    this.params = {};
    this.ui = null;
  }

  audioMode() {
    return 'menu';
  }

  enter(params = {}) {
    this.params = params || {};
    this.time = 0;
    this.buildUI();
    this.app.audio.setMode(this.audioMode());
  }

  buildUI() {
    this.ui = new UI({
      input: this.input,
      sound: (name, opts) => this.app.audio.play(name, opts),
      economy: this.app.economy,
      onBack: () => this.onBack(),
    });
    this.ui.setWidgets(this.makeWidgets());
  }

  makeWidgets() {
    return [];
  }

  update(dt) {
    this.time += dt;
    if (this.ui) {
      this.ui.economy = this.app.economy;
      this.ui.update(dt);
    }
    this.updateScene(dt);
  }

  updateScene(dt) {}

  fixedUpdate() {}

  onBack() {
    this.engine.go('menu');
  }

  draw(ctx) {}

  exit() {
    if (this.ui) this.ui.enabled = false;
  }
}

export function drawShardCounter(ctx, amount, x, y, { align = 'right', size = 18, alpha = 1 } = {}) {
  const text = String(Math.round(amount));
  const label = 'AETHER SHARDS';
  ctx.save();
  ctx.globalAlpha *= alpha;
  drawText(ctx, label, x, y - size - 6, {
    size: 9, weight: '700', color: theme.colors.textMute, align, letterSpacing: 1.8,
  });
  drawShards(ctx, text, x, y, { size, align });
  ctx.restore();
}

export function drawFooter(ctx, text, { y = VH - 18, align = 'center', x = VW / 2, alpha = 0.75 } = {}) {
  drawText(ctx, text, x, y, {
    size: 10, weight: '600', color: theme.colors.textMute, align, letterSpacing: 1.2, alpha,
  });
}

export function drawBackdropHeader(ctx, title, subtitle = '') {
  drawText(ctx, title, 64, 56, {
    size: 34, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 1.5, glow: 0,
  });
  if (subtitle) {
    drawText(ctx, subtitle, 66, 84, {
      size: 11, weight: '600', color: theme.colors.textMute, letterSpacing: 1.4,
    });
  }
}

export function drawCornerFrame(ctx, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = rgba(theme.colors.cyan, 0.35);
  ctx.lineWidth = 2;
  const m = 18;
  const len = 28;
  ctx.beginPath();
  ctx.moveTo(m, m + len);
  ctx.lineTo(m, m);
  ctx.lineTo(m + len, m);
  ctx.moveTo(VW - m - len, m);
  ctx.lineTo(VW - m, m);
  ctx.lineTo(VW - m, m + len);
  ctx.moveTo(m, VH - m - len);
  ctx.lineTo(m, VH - m);
  ctx.lineTo(m + len, VH - m);
  ctx.moveTo(VW - m - len, VH - m);
  ctx.lineTo(VW - m, VH - m);
  ctx.lineTo(VW - m, VH - m - len);
  ctx.stroke();
  ctx.restore();
}

/** Draw a vehicle preview at a screen position with a chosen width. */
export function drawVehiclePreview(ctx, drawVehicleLocal, spec, cx, cy, targetWidth, opts = {}) {
  if (!spec) return;
  const visual = spec.visual;
  const widthM = visual.length * 1.3;
  const scale = targetWidth / widthM;
  ctx.save();
  if (opts.glow !== false) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy + 34, 0, cx, cy + 34, targetWidth * 0.55);
    g.addColorStop(0, rgba(visual.colors.glow, 0.24));
    g.addColorStop(1, rgba(visual.colors.glow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(cx - targetWidth, cy - 60, targetWidth * 2, targetWidth);
    ctx.restore();
  }
  ctx.translate(cx, cy);
  ctx.scale(scale, -scale);
  drawVehicleLocal(ctx, spec, {
    wheels: opts.wheels,
    time: opts.time || 0,
    shieldTimer: 0,
  });
  ctx.restore();
}

export function drawAudioHint(ctx) {
  drawText(ctx, 'CLICK OR PRESS ANY KEY TO ENABLE AUDIO', VW / 2, VH - 36, {
    size: 9, weight: '700', color: rgba(theme.colors.amber, 0.75), align: 'center', letterSpacing: 2,
  });
}
