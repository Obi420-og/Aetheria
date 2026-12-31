// Aetheria — retained-mode custom UI framework.
//
// Widgets are plain objects with layout rects, state and virtual draw() methods.
// The UI root performs hit-testing, pointer capture, keyboard/gamepad focus
// navigation, focus rings, hover/press animation and sound hooks. No DOM UI,
// no CSS, no third-party framework: everything is drawn on the game canvas.

import { theme } from './theme.js';
import { panel, panelGradient, drawText, bar, icon, rgba, measureText, glowCircle } from './draw.js';
import { damp, clamp, clamp01, lerp, formatInt } from '../core/math.js';

export class Widget {
  constructor({ x = 0, y = 0, w = 0, h = 0, id = null, visible = true, enabled = true, focusable = false } = {}) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.id = id;
    this.visible = visible;
    this._enabled = enabled;
    this.focusable = focusable;
    this.interactive = focusable;
    this.hover = false;
    this.pressed = false;
    this.capturePointer = false;
    this.activatesOnRelease = false;
    this.hoverT = 0;
    this.pressT = 0;
  }

  get enabled() {
    return this._enabled;
  }
  set enabled(v) {
    this._enabled = !!v;
    this.interactive = !!v && this.focusable;
  }

  contains(px, py) {
    return px >= this.x && px <= this.x + this.w && py >= this.y && py <= this.y + this.h;
  }

  update(dt, ui) {
    const hovered = ui.hover === this;
    this.hoverT = damp(this.hoverT, hovered ? 1 : 0, 16, dt);
    this.pressT = damp(this.pressT, ui.pressed === this ? 1 : 0, 24, dt);
  }

  activate(ui) {
    if (!this.enabled) {
      ui.sound?.('uiDeny');
      return;
    }
    ui.sound?.('uiClick');
    this.onActivate?.(ui);
  }
}

export class Panel extends Widget {
  constructor({ x, y, w, h, opts = {}, id = null } = {}) {
    super({ x, y, w, h, id });
    this.opts = opts;
  }
  draw(ctx) {
    if (!this.visible) return;
    panel(ctx, this.x, this.y, this.w, this.h, this.opts);
  }
}

export class Label extends Widget {
  constructor({
    x, y, text = '', size = 14, color = theme.colors.text, weight = '600', family = 'ui',
    align = 'left', baseline = 'top', alpha = 1, glow = 0, letterSpacing = 0, w = 0, h = 0,
    wrap = 0, lineHeight = 1.35, id = null,
  }) {
    super({ x, y, w, h, id });
    this.text = text;
    this.opts = { size, color, weight, family, align, baseline, alpha, glow, letterSpacing };
    this.align = align;
    this.wrapWidth = wrap;
    this.lineHeight = lineHeight;
  }
  setText(text) {
    this.text = text;
    return this;
  }
  draw(ctx) {
    if (!this.visible) return;
    const opts = { ...this.opts };
    ctx.save();
    ctx.font = `${opts.weight} ${opts.size}px ${theme.fonts[opts.family] || theme.fonts.ui}`;
    if (this.wrapWidth) {
      // Simple greedy word wrap; draws each line from top.
      const words = String(this.text).split(/\s+/);
      let line = '';
      let y = this.y;
      const lineH = opts.size * this.lineHeight;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        ctx.font = `${opts.weight} ${opts.size}px ${theme.fonts[opts.family] || theme.fonts.ui}`;
        if (ctx.measureText(test).width > this.wrapWidth && line) {
          drawText(ctx, line, this.x, y, { ...opts, baseline: 'top' });
          y += lineH;
          line = word;
        } else line = test;
      }
      if (line) drawText(ctx, line, this.x, y, { ...opts, baseline: 'top' });
    } else {
      drawText(ctx, this.text, this.x, this.y, opts);
    }
    ctx.restore();
  }
}

export class Bar extends Widget {
  constructor({ x, y, w, h = 10, value = 0, color = theme.colors.cyan, segments = 0, glow = 0, label = null, valueText = null, labelOpts = {}, showValue = true, id = null } = {}) {
    super({ x, y, w, h, id });
    this.value = value;
    this.color = color;
    this.segments = segments;
    this.glow = glow;
    this.label = label;
    this.valueText = valueText;
    this.labelOpts = labelOpts;
    this.showValue = showValue;
    this.displayValue = value;
  }
  update(dt, ui) {
    this.displayValue = damp(this.displayValue, this.value, 10, dt);
    if (Math.abs(this.displayValue - this.value) < 0.0005) this.displayValue = this.value;
    super.update(dt, ui);
  }
  draw(ctx) {
    if (!this.visible) return;
    if (this.label) {
      drawText(ctx, this.label, this.x, this.y, { size: 11, color: theme.colors.textDim, weight: '700', letterSpacing: 1.2, ...this.labelOpts });
      if (this.showValue && this.valueText !== null) {
        drawText(ctx, this.valueText, this.x + this.w, this.y, { size: 11, color: theme.colors.text, weight: '700', family: 'mono', align: 'right', ...this.labelOpts });
      }
    }
    const barY = this.label ? this.y + 20 : this.y;
    bar(ctx, this.x, barY, this.w, this.h, this.displayValue, this.color, { segments: this.segments, glow: this.glow });
  }
}

export class Button extends Widget {
  constructor({
    x, y, w, h = 44, label = '', iconName = null, iconSize = 18, variant = 'primary',
    onClick = null, disabled = false, size = 15, hotkey = null, align = 'center', letterSpacing = 1.2,
    sublabel = null, focusable = true, id = null,
  } = {}) {
    super({ x, y, w, h, id, focusable });
    this.label = label;
    this.iconName = iconName;
    this.iconSize = iconSize;
    this.variant = variant;
    this.onClick = onClick;
    this.disabled = disabled;
    this.size = size;
    this.hotkey = hotkey;
    this.align = align;
    this.letterSpacing = letterSpacing;
    this.sublabel = sublabel;
    this.activatesOnRelease = true;
    this.enabled = !disabled;
  }

  onActivate(ui) {
    if (this.disabled) {
      ui.sound?.('uiDeny');
      return;
    }
    this.onClick?.(ui);
  }

  _colors() {
    const c = theme.colors;
    const focused = this.focusT ?? 0;
    switch (this.variant) {
      case 'primary':
        return { fillTop: '#7cf7ff', fillBottom: '#33cddd', stroke: '#d9ffff', text: '#05111a', icon: '#05111a', glow: c.cyan, alpha: 1 };
      case 'gold':
        return { fillTop: '#ffe09a', fillBottom: '#e2a94a', stroke: '#fff3d1', text: '#1a1000', icon: '#1a1000', glow: c.amber, alpha: 1 };
      case 'danger':
        return { fillTop: 'rgba(120,24,46,0.95)', fillBottom: 'rgba(74,12,28,0.95)', stroke: '#ff7b93', text: '#ffdbe2', icon: '#ff8ea2', glow: c.danger, alpha: 1 };
      case 'quiet':
        return { fillTop: 'rgba(14,20,42,0.6)', fillBottom: 'rgba(8,12,26,0.6)', stroke: theme.colors.line, text: theme.colors.textDim, icon: theme.colors.textDim, glow: c.cyan, alpha: 1 };
      case 'selected':
        return { fillTop: 'rgba(26,70,84,0.95)', fillBottom: 'rgba(10,35,46,0.95)', stroke: c.cyan, text: c.cyanSoft, icon: c.cyan, glow: c.cyan, alpha: 1 };
      default:
        return { fillTop: 'rgba(18,26,56,0.96)', fillBottom: 'rgba(9,13,30,0.96)', stroke: theme.colors.lineHi, text: theme.colors.text, icon: c.cyan, glow: c.cyan, alpha: 1 };
    }
  }

  draw(ctx, ui) {
    if (!this.visible) return;
    const col = this._colors();
    const hover = this.hoverT;
    const press = this.pressT;
    const focused = ui.focus === this && !this.disabled;
    this.focusT = focused ? 1 : 0;
    const disabledAlpha = this.disabled ? 0.42 : 1;
    const glow = (hover * 14 + (focused ? 10 : 0)) * theme.glow;
    const y = this.y + press * 1.5;
    ctx.save();
    ctx.globalAlpha *= disabledAlpha;
    // soft underglow for primary / focused
    if ((this.variant === 'primary' || focused) && !this.disabled) {
      glowCircle(ctx, this.x + this.w / 2, y + this.h / 2, Math.max(this.w, this.h) * 0.72, col.glow, 0.12 + hover * 0.1 + (focused ? 0.08 : 0));
    }
    const g = ctx.createLinearGradient(0, y, 0, y + this.h);
    g.addColorStop(0, col.fillTop);
    g.addColorStop(1, col.fillBottom);
    panel(ctx, this.x, y, this.w, this.h, {
      fill: g,
      stroke: focused ? '#ffffff' : col.stroke,
      cut: 8,
      lineWidth: focused ? 2.2 : 1.4,
      glow,
      glowColor: col.glow,
    });
    // accent slash at the left for ghost buttons
    if (this.variant === 'ghost' || this.variant === 'quiet' || this.variant === 'danger') {
      ctx.globalAlpha *= 0.85;
      ctx.fillStyle = col.glow;
      ctx.fillRect(this.x + 1, y + 9, 3, this.h - 18);
      ctx.globalAlpha /= 0.85;
    }
    const textColor = this.disabled ? theme.colors.textMute : col.text;
    const iconColor = this.disabled ? theme.colors.textMute : col.icon;
    const textX = this.align === 'center' ? this.x + this.w / 2 : this.x + 18;
    ctx.font = `700 ${this.size}px ${theme.fonts.ui}`;
    ctx.letterSpacing = `${this.letterSpacing}px`;
    const labelWidth = ctx.measureText(this.label).width + (this.iconName ? this.iconSize + 10 : 0);
    if (this.align === 'center') {
      let cursor = this.x + (this.w - labelWidth) / 2;
      if (this.iconName) {
        icon(ctx, this.iconName, cursor, y + (this.h - this.iconSize) / 2, this.iconSize, iconColor);
        cursor += this.iconSize + 10;
      }
      drawText(ctx, this.label, cursor, y + this.h / 2 + 1, { size: this.size, weight: '700', color: textColor, baseline: 'middle', letterSpacing: this.letterSpacing });
    } else {
      let cursor = textX;
      if (this.iconName) {
        icon(ctx, this.iconName, cursor, y + (this.h - this.iconSize) / 2, this.iconSize, iconColor);
        cursor += this.iconSize + 10;
      }
      drawText(ctx, this.label, cursor, y + this.h / 2 + 1, { size: this.size, weight: '700', color: textColor, baseline: 'middle', letterSpacing: this.letterSpacing });
    }
    if (this.hotkey) {
      drawText(ctx, this.hotkey, this.x + this.w - 12, y + this.h / 2 + 1, { size: 10, weight: '700', family: 'mono', color: rgba(textColor, 0.6), align: 'right', baseline: 'middle' });
    }
    ctx.restore();
  }
}

export class IconButton extends Button {
  constructor({ x, y, size = 40, iconName = 'gear', onClick = null, variant = 'ghost', label = '', id = null } = {}) {
    super({ x, y, w: size, h: size, label, iconName, iconSize: size * 0.5, variant, onClick, size: 12, letterSpacing: 0, id });
  }
}

export class Slider extends Widget {
  constructor({ x, y, w, h = 58, label = '', value = 0.5, onChange = null, format = (v) => `${Math.round(v * 100)}%`, id = null } = {}) {
    super({ x, y, w, h, id, focusable: true });
    this.label = label;
    this.value = value;
    this.onChange = onChange;
    this.format = format;
    this.capturePointer = true;
    this.dragging = false;
    this.activatesOnRelease = false;
  }
  _setFromPointer(ui) {
    const p = ui.input.pointer;
    const v = clamp01((p.x - this.x) / this.w);
    if (v !== this.value) {
      this.value = v;
      this.onChange?.(v);
    }
  }
  onPointerDown(ui) {
    this.dragging = true;
    this._setFromPointer(ui);
  }
  onPointerMove(ui) {
    if (this.dragging) this._setFromPointer(ui);
  }
  onPointerUp() {
    this.dragging = false;
  }
  onDirection(ui, dir) {
    const step = dir === 'uiLeft' ? -0.05 : dir === 'uiRight' ? 0.05 : 0;
    if (!step) return false;
    this.value = clamp01(this.value + step);
    this.onChange?.(this.value);
    return true;
  }
  draw(ctx, ui) {
    if (!this.visible) return;
    const focused = ui.focus === this;
    const c = theme.colors;
    drawText(ctx, this.label, this.x, this.y, { size: 12, weight: '700', color: focused ? c.text : c.textDim, letterSpacing: 1.1 });
    drawText(ctx, this.format(this.value), this.x + this.w, this.y, { size: 12, weight: '700', family: 'mono', color: c.cyanSoft, align: 'right' });
    const ty = this.y + this.h - 16;
    bar(ctx, this.x, ty, this.w, 7, this.value, c.cyan, { glow: focused ? 8 : 0 });
    const tx = this.x + this.value * this.w;
    glowCircle(ctx, tx, ty + 3, 20, c.cyan, focused ? 0.28 : 0.14);
    ctx.save();
    ctx.fillStyle = focused ? '#ffffff' : c.cyanSoft;
    ctx.beginPath();
    ctx.arc(tx, ty + 3.5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

export class Toggle extends Widget {
  constructor({ x, y, w = 260, h = 48, label = '', value = false, onChange = null, description = null, id = null } = {}) {
    super({ x, y, w, h, id, focusable: true });
    this.label = label;
    this.value = value;
    this.onChange = onChange;
    this.description = description;
    this.activatesOnRelease = true;
  }
  onActivate(ui) {
    this.value = !this.value;
    this.onChange?.(this.value);
  }
  draw(ctx, ui) {
    if (!this.visible) return;
    const c = theme.colors;
    const focused = ui.focus === this;
    drawText(ctx, this.label, this.x, this.y + 8, { size: 13, weight: '700', color: focused ? c.text : c.textDim, letterSpacing: 1 });
    if (this.description) drawText(ctx, this.description, this.x, this.y + 26, { size: 10, color: c.textMute });
    const sw = 48;
    const sh = 24;
    const sx = this.x + this.w - sw;
    const sy = this.y + 8;
    const on = this.value;
    panel(ctx, sx, sy, sw, sh, {
      fill: on ? 'rgba(34,120,140,0.85)' : 'rgba(18,24,48,0.9)',
      stroke: focused ? '#ffffff' : on ? c.cyan : c.line,
      cut: 0, radius: 12, lineWidth: focused ? 2 : 1.2, glow: on ? 10 : 0, glowColor: c.cyan,
    });
    ctx.save();
    ctx.fillStyle = on ? c.cyanSoft : c.textMute;
    ctx.beginPath();
    ctx.arc(sx + (on ? sw - 13 : 13), sy + sh / 2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export class UpgradeRow extends Widget {
  constructor({
    x, y, w, h = 70, key, name, iconName, level, cap, cost, affordable, owned, maxed,
    description = '', onClick = null, id = null,
  } = {}) {
    super({ x, y, w, h, id, focusable: true });
    this.key = key;
    this.name = name;
    this.iconName = iconName;
    this.level = level;
    this.cap = cap;
    this.cost = cost;
    this.affordable = affordable;
    this.owned = owned;
    this.maxed = maxed;
    this.description = description;
    this.onClick = onClick;
    this.activatesOnRelease = true;
  }
  onActivate(ui) {
    if (!this.owned) {
      ui.sound?.('uiDeny');
      return;
    }
    if (this.maxed) {
      ui.sound?.('uiDeny');
      return;
    }
    if (!this.affordable) {
      ui.sound?.('uiDeny');
      return;
    }
    this.onClick?.(ui);
  }
  draw(ctx, ui) {
    if (!this.visible) return;
    const c = theme.colors;
    const focused = ui.focus === this;
    const hover = this.hoverT;
    const enabled = this.owned && !this.maxed && this.affordable;
    panel(ctx, this.x, this.y, this.w, this.h, {
      fill: focused ? 'rgba(20,34,68,0.95)' : 'rgba(12,18,40,0.85)',
      stroke: focused ? c.cyan : hover && enabled ? c.lineHi : 'rgba(35,50,85,0.8)',
      cut: 7,
      lineWidth: focused ? 1.8 : 1.1,
      glow: focused ? 10 : 0,
      glowColor: c.cyan,
    });
    const iy = this.y + 16;
    icon(ctx, this.iconName, this.x + 14, iy, 20, enabled ? c.cyan : c.textMute, this.owned ? 1 : 0.45);
    drawText(ctx, this.name, this.x + 46, iy + 4, { size: 12, weight: '700', color: this.owned ? c.text : c.textMute, letterSpacing: 0.8 });
    // level pips
    const pips = this.cap;
    const pipW = Math.min(14, (this.w * 0.42) / Math.max(1, pips));
    for (let i = 0; i < pips; i++) {
      const px = this.x + 46 + i * (pipW + 2);
      ctx.save();
      ctx.fillStyle = i < this.level ? c.cyan : 'rgba(255,255,255,0.12)';
      if (i < this.level) {
        ctx.shadowColor = c.cyan;
        ctx.shadowBlur = 6;
      }
      ctx.beginPath();
      ctx.roundRect(px, this.y + 30, pipW, 5, 2);
      ctx.fill();
      ctx.restore();
    }
    let right = '—';
    let rightColor = c.textMute;
    if (!this.owned) {
      right = 'LOCKED';
      rightColor = c.textMute;
    } else if (this.maxed) {
      right = 'MAX';
      rightColor = c.good;
    } else {
      right = `◈ ${formatInt(this.cost)}`;
      rightColor = this.affordable ? c.shard : c.textMute;
    }
    drawText(ctx, right, this.x + this.w - 14, this.y + 28, { size: 13, weight: '700', family: 'mono', color: rightColor, align: 'right', baseline: 'middle' });
    drawText(ctx, this.description || '', this.x + 46, this.y + this.h - 12, { size: 10, color: c.textMute, weight: '500', maxWidth: this.w - 130 });
    if (enabled) {
      drawText(ctx, 'BUY', this.x + this.w - 14, this.y + this.h - 10, { size: 9, weight: '700', color: c.cyan, align: 'right', letterSpacing: 1.2 });
    }
  }
}

export class VehicleCard extends Widget {
  constructor({ x, y, w, h, vehicle, thumb = null, selected = false, owned = false, unlocked = true, onClick = null, id = null } = {}) {
    super({ x, y, w, h, id, focusable: true });
    this.vehicle = vehicle;
    this.thumb = thumb;
    this.selected = selected;
    this.owned = owned;
    this.unlocked = unlocked;
    this.onClick = onClick;
    this.activatesOnRelease = true;
  }
  onActivate(ui) {
    this.onClick?.(ui);
  }
  draw(ctx, ui) {
    if (!this.visible) return;
    const c = theme.colors;
    const focused = ui.focus === this;
    const hover = this.hoverT;
    const selected = this.selected;
    panel(ctx, this.x, this.y, this.w, this.h, {
      fill: selected ? 'rgba(16,36,60,0.96)' : 'rgba(10,15,34,0.88)',
      stroke: selected ? c.cyan : focused ? '#ffffff' : hover > 0.4 ? c.lineHi : 'rgba(35,50,85,0.8)',
      cut: 9,
      lineWidth: selected || focused ? 2 : 1.1,
      glow: selected ? 14 : focused ? 8 : 0,
      glowColor: c.cyan,
    });
    if (this.unlocked) {
      glowCircle(ctx, this.x + this.w / 2, this.y + 88, this.w * 0.52, this.vehicle.visual.colors.glow || c.cyan, selected ? 0.2 : 0.1);
    }
    ctx.save();
    ctx.globalAlpha *= this.unlocked ? 1 : 0.35;
    if (this.thumb) {
      // fit thumbnail (16:7 ratio) into card
      const iw = this.w - 24;
      const ih = iw * (this.thumb.height / this.thumb.width);
      ctx.drawImage(this.thumb, this.x + 12, this.y + 14 + (this.w * 0.36 - ih) / 2, iw, ih);
    }
    ctx.restore();
    const tierColor = [c.textDim, c.cyan, c.good, c.amber, c.violet, c.magenta, c.danger][this.vehicle.tier] || c.cyan;
    drawText(ctx, `T${this.vehicle.tier}`, this.x + 14, this.y + this.h - 54, { size: 11, weight: '700', family: 'mono', color: tierColor, letterSpacing: 0.5 });
    drawText(ctx, this.vehicle.name, this.x + 14, this.y + this.h - 36, { size: 14, weight: '700', color: this.unlocked ? c.text : c.textDim, maxWidth: this.w - 28, letterSpacing: 0.4 });
    drawText(ctx, this.vehicle.class.toUpperCase(), this.x + 14, this.y + this.h - 18, { size: 9, weight: '700', color: c.textMute, letterSpacing: 1.3 });
    if (!this.unlocked) {
      icon(ctx, 'lock', this.x + this.w - 32, this.y + 14, 18, c.textMute, 0.9);
    } else if (this.owned && this.selected) {
      icon(ctx, 'check', this.x + this.w - 32, this.y + 14, 18, c.cyan, 1);
    } else if (!this.owned) {
      drawText(ctx, `◈${formatInt(this.vehicle.cost)}`, this.x + this.w - 14, this.y + this.h - 36, { size: 11, weight: '700', family: 'mono', color: this.vehicle.cost <= (ui.economy?.shards ?? 0) ? c.shard : c.textMute, align: 'right' });
    }
  }
}

export class LevelCard extends Widget {
  constructor({ x, y, w, h, level, index, unlocked, completed, bestDistance = 0, rewardRate = 0, onClick = null, id = null } = {}) {
    super({ x, y, w, h, id, focusable: true });
    this.level = level;
    this.index = index;
    this.unlocked = unlocked;
    this.completed = completed;
    this.bestDistance = bestDistance;
    this.rewardRate = rewardRate;
    this.onClick = onClick;
    this.activatesOnRelease = true;
  }
  onActivate(ui) {
    if (!this.unlocked) {
      ui.sound?.('uiDeny');
      return;
    }
    this.onClick?.(ui);
  }
  draw(ctx, ui) {
    if (!this.visible) return;
    const c = theme.colors;
    const env = this.level.environment;
    const focused = ui.focus === this;
    const hover = this.hoverT;
    panel(ctx, this.x, this.y, this.w, this.h, {
      fill: this.unlocked ? 'rgba(10,15,34,0.9)' : 'rgba(8,11,22,0.82)',
      stroke: focused ? '#ffffff' : this.completed ? c.good : hover > 0.4 ? c.lineHi : 'rgba(35,50,85,0.85)',
      cut: 10,
      lineWidth: focused ? 2 : 1.2,
      glow: focused ? 10 : 0,
      glowColor: env.accent,
    });
    // mini skyline preview
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(this.x + 10, this.y + 10, this.w - 20, 112, 4);
    ctx.clip();
    const g = ctx.createLinearGradient(0, this.y + 10, 0, this.y + 122);
    g.addColorStop(0, env.skyTop);
    g.addColorStop(1, env.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(this.x + 10, this.y + 10, this.w - 20, 112);
    glowCircle(ctx, this.x + this.w * 0.76, this.y + 48, 46, env.accent, 0.35);
    // islands
    ctx.fillStyle = 'rgba(5,8,18,0.72)';
    for (let i = 0; i < 4; i++) {
      const cx = this.x + 20 + ((i * 73 + this.index * 37) % (this.w - 60));
      const cy = this.y + 36 + ((i * 29 + this.index * 13) % 42);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 16 + i * 3, 4 + (i % 2) * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy + 2);
      ctx.lineTo(cx, cy + 16);
      ctx.lineTo(cx + 10, cy + 2);
      ctx.closePath();
      ctx.fill();
    }
    // ground silhouette
    ctx.beginPath();
    ctx.moveTo(this.x + 10, this.y + 122);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const px = this.x + 10 + t * (this.w - 20);
      const py = this.y + 102 + Math.sin(t * 9 + this.index * 1.7) * 7 + Math.sin(t * 23 + this.index) * 3;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(this.x + this.w - 10, this.y + 122);
    ctx.closePath();
    ctx.fillStyle = 'rgba(3,6,14,0.92)';
    ctx.fill();
    ctx.strokeStyle = env.accent;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    if (!this.unlocked) {
      ctx.save();
      ctx.fillStyle = 'rgba(3,5,12,0.62)';
      ctx.beginPath();
      ctx.roundRect(this.x + 10, this.y + 10, this.w - 20, 112, 4);
      ctx.fill();
      ctx.restore();
      icon(ctx, 'lock', this.x + this.w / 2 - 15, this.y + 52, 30, c.textDim, 0.95);
    }
    drawText(ctx, `ROUTE ${String(this.index + 1).padStart(2, '0')}`, this.x + 16, this.y + this.h - 98, { size: 10, weight: '700', color: env.accent, letterSpacing: 1.8 });
    drawText(ctx, this.level.name, this.x + 16, this.y + this.h - 78, { size: 21, weight: '700', family: 'display', color: this.unlocked ? c.text : c.textDim, letterSpacing: 0.6 });
    drawText(ctx, this.level.subtitle, this.x + 16, this.y + this.h - 54, { size: 11, color: c.textMute, weight: '500', maxWidth: this.w - 32 });
    // difficulty pips
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.fillStyle = i < this.level.difficulty ? c.danger : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(this.x + 16 + i * 16, this.y + this.h - 34, 11, 4, 2);
      ctx.fill();
      ctx.restore();
    }
    drawText(ctx, `◈${this.rewardRate.toFixed(2)}/m`, this.x + this.w - 16, this.y + this.h - 30, { size: 11, weight: '700', family: 'mono', color: c.shard, align: 'right' });
    if (this.completed || this.bestDistance > 1) {
      const badge = this.completed ? 'CLEARED' : `BEST ${Math.round(this.bestDistance)} m`;
      const color = this.completed ? c.good : c.textDim;
      const size = 9;
      const tw = measureText(ctx, badge, { size, weight: '700' });
      const bw = tw + 16;
      const bx = this.x + this.w - 14 - bw;
      const by = this.y + 18;
      panel(ctx, bx, by, bw, 20, { fill: 'rgba(4,8,18,0.72)', stroke: rgba(c.line, 0.55), cut: 0, radius: 5, lineWidth: 1 });
      drawText(ctx, badge, bx + bw / 2, by + 14, { size, weight: '700', color, align: 'center' });
    }
  }
}

// ---------------------------------------------------------------------------
// UI root: interaction, focus and routing.
// ---------------------------------------------------------------------------
export class UI {
  constructor({ input, sound = null, onBack = null, economy = null } = {}) {
    this.input = input;
    this.sound = sound;
    this.onBack = onBack;
    this.economy = economy;
    this.widgets = [];
    this.focus = null;
    this.hover = null;
    this.pressed = null;
    this.capture = null;
    this.time = 0;
    this.enabled = true;
  }

  setWidgets(widgets) {
    this.widgets = widgets.filter(Boolean);
    this.hover = null;
    this.pressed = null;
    this.capture = null;
    if (this.focus && !this.widgets.includes(this.focus)) this.focus = null;
    if (!this.focus) this.focus = this.getFocusable()[0] || null;
    this._afterMutation();
  }

  _afterMutation() {
    for (const w of this.widgets) if (w.focusable) w.interactive = w.enabled;
  }

  getFocusable() {
    return this.widgets.filter((w) => w.visible && w.enabled && w.focusable);
  }

  _direction() {
    for (const dir of ['uiUp', 'uiDown', 'uiLeft', 'uiRight']) {
      if (this.input.wasPressed(dir)) return dir;
    }
    return null;
  }

  _findNextFocus(dir) {
    const list = this.getFocusable();
    if (!list.length) return;
    const cur = this.focus;
    if (!cur || !list.includes(cur)) {
      this.focus = list[0];
      return;
    }
    const cx = cur.x + cur.w / 2;
    const cy = cur.y + cur.h / 2;
    let best = null;
    let bestScore = Infinity;
    for (const w of list) {
      if (w === cur) continue;
      const wx = w.x + w.w / 2;
      const wy = w.y + w.h / 2;
      const dx = wx - cx;
      const dy = wy - cy;
      let primary = 0;
      let secondary = 0;
      if (dir === 'uiRight') {
        if (dx <= 4) continue;
        primary = dx;
        secondary = Math.abs(dy);
      } else if (dir === 'uiLeft') {
        if (dx >= -4) continue;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (dir === 'uiDown') {
        if (dy <= 4) continue;
        primary = dy;
        secondary = Math.abs(dx);
      } else {
        if (dy >= -4) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      }
      const score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = w;
      }
    }
    if (best) this.focus = best;
  }

  update(dt) {
    if (!this.enabled) return;
    this.time += dt;
    const input = this.input;
    const p = input.pointer;
    const list = this.widgets;

    // Hover (topmost interactive widget under the pointer).
    let hover = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      if (!w.visible || !w.interactive) continue;
      if (w.contains(p.x, p.y)) {
        hover = w;
        break;
      }
    }
    if (hover !== this.hover) {
      this.hover = hover;
      if (hover) {
        if (input.pointerMoved && hover.focusable && hover.enabled) this.focus = hover;
        if (hover.enabled) this.sound?.('uiHover');
      }
    }

    if (input.wasPointerPressed()) {
      this.pressed = hover;
      if (hover) {
        hover.onPointerDown?.(this);
        if (hover.capturePointer) this.capture = hover;
      }
    }
    if (this.capture && input.pointer.down) this.capture.onPointerMove?.(this);
    let pendingActivation = null;
    if (input.wasPointerReleased()) {
      if (this.pressed) this.pressed.onPointerUp?.(this);
      if (this.pressed && this.hover === this.pressed && this.pressed.activatesOnRelease) pendingActivation = this.pressed;
      if (this.capture) this.capture.onPointerUp?.(this);
      this.pressed = null;
      this.capture = null;
    }

    // Keyboard / gamepad focus navigation.
    const dir = this._direction();
    if (dir) {
      const handled = this.focus?.onDirection?.(this, dir);
      if (!handled) this._findNextFocus(dir);
    }
    if (input.wasPressed('uiAccept') && this.focus) pendingActivation = this.focus;
    if (input.wasPressed('uiBack')) this.onBack?.();

    // Widget animation + state refresh.
    for (const w of list) {
      if (w.focusable) w.interactive = w.enabled;
      w.update?.(dt, this);
    }

    if (pendingActivation) pendingActivation.activate(this);

    // cursor affordance
    if (input.canvas) input.canvas.style.cursor = hover ? 'pointer' : 'default';

    // focus ring validity
    if (this.focus && (!this.focus.visible || !this.focus.enabled)) {
      this.focus = this.getFocusable()[0] || null;
    }
  }

  draw(ctx) {
    for (const w of this.widgets) if (w.visible) w.draw(ctx, this);
  }
}
