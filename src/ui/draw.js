// Aetheria — low-level canvas drawing helpers used by the custom UI engine.
// No framework, no DOM helper libraries: just Path2D-free canvas primitives.

import { theme } from './theme.js';

export function fontString(size, weight = '600', family = 'ui', italic = false) {
  const f = theme.fonts[family] || theme.fonts.ui;
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${f}`;
}

export function chamferPath(ctx, x, y, w, h, cut = theme.cut, corners = [1, 1, 1, 1]) {
  // corners: [topLeft, topRight, bottomRight, bottomLeft]
  const tl = corners[0] ? cut : 0;
  const tr = corners[1] ? cut : 0;
  const br = corners[2] ? cut : 0;
  const bl = corners[3] ? cut : 0;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr) ctx.lineTo(x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br) ctx.lineTo(x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl) ctx.lineTo(x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl) ctx.lineTo(x + tl, y);
  ctx.closePath();
}

export function panel(ctx, x, y, w, h, opts = {}) {
  const {
    fill = theme.colors.panel,
    stroke = theme.colors.line,
    cut = theme.cut,
    corners = [1, 1, 1, 1],
    lineWidth = 1.5,
    alpha = 1,
    glow = 0,
    glowColor = theme.colors.cyan,
    radius = 0,
  } = opts;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (glow > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glow;
  }
  if (radius > 0 && cut === 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  } else {
    chamferPath(ctx, x, y, w, h, cut, corners);
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (stroke && lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function panelGradient(ctx, x, y, w, h, opts = {}) {
  const { top = theme.colors.panelHi, bottom = theme.colors.panel } = opts;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  panel(ctx, x, y, w, h, { ...opts, fill: g });
}

export function drawText(ctx, text, x, y, opts = {}) {
  const {
    size = 16,
    color = theme.colors.text,
    weight = '600',
    family = 'ui',
    align = 'left',
    baseline = 'alphabetic',
    glow = 0,
    glowColor = null,
    alpha = 1,
    letterSpacing = 0,
    italic = false,
    maxWidth = undefined,
  } = opts;
  if (text === undefined || text === null) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = fontString(size, weight, family, italic);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillStyle = color;
  if (letterSpacing) ctx.letterSpacing = `${letterSpacing}px`;
  if (glow > 0) {
    ctx.shadowColor = glowColor || color;
    ctx.shadowBlur = glow;
  } else {
    ctx.shadowBlur = 0;
  }
  if (maxWidth) ctx.fillText(String(text), x, y, maxWidth);
  else ctx.fillText(String(text), x, y);
  ctx.restore();
}

export function measureText(ctx, text, opts = {}) {
  const { size = 16, weight = '600', family = 'ui', italic = false, letterSpacing = 0 } = opts;
  ctx.save();
  ctx.font = fontString(size, weight, family, italic);
  if (letterSpacing) ctx.letterSpacing = `${letterSpacing}px`;
  const w = ctx.measureText(String(text)).width;
  ctx.restore();
  return w;
}

/** Word-wrap text into lines that fit maxWidth. */
export function wrapText(ctx, text, opts, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (measureText(ctx, test, opts) <= maxWidth || !line) line = test;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function bar(ctx, x, y, w, h, frac, color, opts = {}) {
  const { bg = 'rgba(255,255,255,0.08)', glow = 0, segments = 0, alpha = 1 } = opts;
  const f = Math.max(0, Math.min(1, frac));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(h / 2, 4));
  ctx.fill();
  if (f > 0) {
    if (glow > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, color);
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(h * 0.5, w * f), h, Math.min(h / 2, 4));
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (segments > 1) {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < segments; i++) {
      const sx = x + (w * i) / segments;
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx, y + h);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function glowCircle(ctx, x, y, radius, color, alpha = 1) {
  if (radius <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  const c = color;
  g.addColorStop(0, rgba(c, 0.85 * alpha));
  g.addColorStop(0.35, rgba(c, 0.35 * alpha));
  g.addColorStop(1, rgba(c, 0));
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

/** Draw a glowing elliptical halo (for craft hover pads, gates, rifts). */
export function glowEllipse(ctx, x, y, rx, ry, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(color, 0.9 * alpha));
  g.addColorStop(0.45, rgba(color, 0.34 * alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function rgba(hex, a = 1) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (!Number.isFinite(n)) return `rgba(255,255,255,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function keycap(ctx, x, y, text, opts = {}) {
  const { size = 12, color = theme.colors.text, alpha = 0.9 } = opts;
  const w = Math.max(26, measureText(ctx, text, { size, weight: '700', family: 'mono' }) + 14);
  ctx.save();
  ctx.globalAlpha *= alpha;
  panel(ctx, x, y, w, 24, { fill: 'rgba(10,15,32,0.85)', stroke: theme.colors.line, cut: 0, radius: 5, lineWidth: 1 });
  drawText(ctx, text, x + w / 2, y + 16, { size, weight: '700', family: 'mono', color, align: 'center' });
  ctx.restore();
  return w;
}

// ---------------------------------------------------------------------------
// Icons: each icon is drawn into a size×size box with simple vector shapes.
// ---------------------------------------------------------------------------
export function icon(ctx, name, x, y, size, color = theme.colors.cyan, alpha = 1, lw = 2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw / size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const P = (px, py) => {
    ctx.beginPath();
    ctx.moveTo(px, py);
  };
  switch (name) {
    case 'shard': {
      ctx.beginPath();
      ctx.moveTo(0.5, 0.04);
      ctx.lineTo(0.9, 0.34);
      ctx.lineTo(0.78, 0.9);
      ctx.lineTo(0.22, 0.9);
      ctx.lineTo(0.1, 0.34);
      ctx.closePath();
      ctx.globalAlpha *= 0.28;
      ctx.fill();
      ctx.globalAlpha /= 0.28;
      ctx.stroke();
      P(0.5, 0.04);
      ctx.lineTo(0.5, 0.9);
      ctx.stroke();
      P(0.1, 0.34);
      ctx.lineTo(0.5, 0.48);
      ctx.lineTo(0.9, 0.34);
      ctx.stroke();
      break;
    }
    case 'engine': {
      ctx.strokeRect(0.18, 0.35, 0.42, 0.34);
      ctx.beginPath();
      ctx.arc(0.39, 0.52, 0.1, 0, Math.PI * 2);
      ctx.stroke();
      P(0.6, 0.44);
      ctx.lineTo(0.86, 0.26);
      ctx.stroke();
      P(0.6, 0.6);
      ctx.lineTo(0.86, 0.8);
      ctx.stroke();
      P(0.17, 0.3);
      ctx.lineTo(0.17, 0.16);
      ctx.stroke();
      P(0.3, 0.3);
      ctx.lineTo(0.3, 0.16);
      ctx.stroke();
      P(0.17, 0.72);
      ctx.lineTo(0.17, 0.86);
      ctx.stroke();
      P(0.3, 0.72);
      ctx.lineTo(0.3, 0.86);
      ctx.stroke();
      break;
    }
    case 'grip': {
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.15, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        P(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3);
        ctx.lineTo(0.5 + Math.cos(a) * 0.44, 0.5 + Math.sin(a) * 0.44);
        ctx.stroke();
      }
      break;
    }
    case 'suspension': {
      P(0.2, 0.14);
      ctx.lineTo(0.8, 0.14);
      ctx.stroke();
      P(0.2, 0.86);
      ctx.lineTo(0.8, 0.86);
      ctx.stroke();
      P(0.5, 0.2);
      ctx.lineTo(0.32, 0.33);
      ctx.lineTo(0.68, 0.44);
      ctx.lineTo(0.32, 0.55);
      ctx.lineTo(0.68, 0.66);
      ctx.lineTo(0.5, 0.8);
      ctx.stroke();
      break;
    }
    case 'armor': {
      ctx.beginPath();
      ctx.moveTo(0.5, 0.06);
      ctx.lineTo(0.86, 0.22);
      ctx.lineTo(0.82, 0.58);
      ctx.quadraticCurveTo(0.72, 0.82, 0.5, 0.94);
      ctx.quadraticCurveTo(0.28, 0.82, 0.18, 0.58);
      ctx.lineTo(0.14, 0.22);
      ctx.closePath();
      ctx.globalAlpha *= 0.25;
      ctx.fill();
      ctx.globalAlpha /= 0.25;
      ctx.stroke();
      P(0.34, 0.5);
      ctx.lineTo(0.46, 0.62);
      ctx.lineTo(0.68, 0.36);
      ctx.stroke();
      break;
    }
    case 'core': {
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.43, 0.2, 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.43, 1.9, 2.9);
      ctx.stroke();
      P(0.76, 0.24);
      ctx.lineTo(0.86, 0.14);
      ctx.stroke();
      break;
    }
    case 'lock': {
      ctx.strokeRect(0.22, 0.45, 0.56, 0.42);
      ctx.beginPath();
      ctx.arc(0.5, 0.45, 0.2, Math.PI, 0);
      ctx.stroke();
      P(0.5, 0.6);
      ctx.lineTo(0.5, 0.72);
      ctx.stroke();
      break;
    }
    case 'check': {
      P(0.18, 0.52);
      ctx.lineTo(0.42, 0.76);
      ctx.lineTo(0.84, 0.26);
      ctx.stroke();
      break;
    }
    case 'play': {
      ctx.beginPath();
      ctx.moveTo(0.32, 0.18);
      ctx.lineTo(0.84, 0.5);
      ctx.lineTo(0.32, 0.82);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'back': {
      P(0.76, 0.5);
      ctx.lineTo(0.24, 0.5);
      ctx.stroke();
      P(0.44, 0.28);
      ctx.lineTo(0.22, 0.5);
      ctx.lineTo(0.44, 0.72);
      ctx.stroke();
      break;
    }
    case 'next': {
      P(0.24, 0.5);
      ctx.lineTo(0.76, 0.5);
      ctx.stroke();
      P(0.56, 0.28);
      ctx.lineTo(0.78, 0.5);
      ctx.lineTo(0.56, 0.72);
      ctx.stroke();
      break;
    }
    case 'gear': {
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.18, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        P(0.5 + Math.cos(a) * 0.27, 0.5 + Math.sin(a) * 0.27);
        ctx.lineTo(0.5 + Math.cos(a) * 0.42, 0.5 + Math.sin(a) * 0.42);
        ctx.stroke();
      }
      break;
    }
    case 'flag': {
      P(0.26, 0.12);
      ctx.lineTo(0.26, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.26, 0.16);
      ctx.lineTo(0.82, 0.3);
      ctx.lineTo(0.26, 0.46);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0.5, 0.86);
      ctx.bezierCurveTo(0.12, 0.6, 0.08, 0.28, 0.32, 0.2);
      ctx.bezierCurveTo(0.44, 0.16, 0.5, 0.28, 0.5, 0.34);
      ctx.bezierCurveTo(0.5, 0.28, 0.56, 0.16, 0.68, 0.2);
      ctx.bezierCurveTo(0.92, 0.28, 0.88, 0.6, 0.5, 0.86);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'speed': {
      ctx.beginPath();
      ctx.arc(0.5, 0.62, 0.36, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      P(0.5, 0.62);
      ctx.lineTo(0.68, 0.36);
      ctx.stroke();
      P(0.2, 0.76);
      ctx.lineTo(0.8, 0.76);
      ctx.stroke();
      break;
    }
    case 'jump': {
      P(0.5, 0.86);
      ctx.lineTo(0.5, 0.22);
      ctx.stroke();
      P(0.3, 0.42);
      ctx.lineTo(0.5, 0.2);
      ctx.lineTo(0.7, 0.42);
      ctx.stroke();
      P(0.2, 0.92);
      ctx.lineTo(0.8, 0.92);
      ctx.stroke();
      break;
    }
    case 'boost': {
      for (let i = 0; i < 3; i++) {
        const o = i * 0.18;
        P(0.15 + o, 0.24);
        ctx.lineTo(0.4 + o, 0.5);
        ctx.lineTo(0.15 + o, 0.76);
        ctx.stroke();
      }
      break;
    }
    case 'glide': {
      ctx.beginPath();
      ctx.moveTo(0.08, 0.66);
      ctx.quadraticCurveTo(0.34, 0.28, 0.62, 0.44);
      ctx.quadraticCurveTo(0.84, 0.5, 0.92, 0.3);
      ctx.quadraticCurveTo(0.72, 0.74, 0.5, 0.74);
      ctx.quadraticCurveTo(0.26, 0.78, 0.08, 0.66);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'ram': {
      ctx.beginPath();
      ctx.moveTo(0.86, 0.5);
      ctx.lineTo(0.3, 0.22);
      ctx.lineTo(0.44, 0.5);
      ctx.lineTo(0.3, 0.78);
      ctx.closePath();
      ctx.fill();
      P(0.12, 0.5);
      ctx.lineTo(0.5, 0.5);
      ctx.stroke();
      break;
    }
    case 'sound': {
      ctx.beginPath();
      ctx.moveTo(0.1, 0.4);
      ctx.lineTo(0.3, 0.4);
      ctx.lineTo(0.5, 0.24);
      ctx.lineTo(0.5, 0.76);
      ctx.lineTo(0.3, 0.6);
      ctx.lineTo(0.1, 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0.66, 0.5, 0.16, -0.8, 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.66, 0.5, 0.3, -0.7, 0.7);
      ctx.stroke();
      break;
    }
    case 'mute': {
      ctx.beginPath();
      ctx.moveTo(0.1, 0.4);
      ctx.lineTo(0.3, 0.4);
      ctx.lineTo(0.5, 0.24);
      ctx.lineTo(0.5, 0.76);
      ctx.lineTo(0.3, 0.6);
      ctx.lineTo(0.1, 0.6);
      ctx.closePath();
      ctx.fill();
      P(0.64, 0.36);
      ctx.lineTo(0.9, 0.64);
      ctx.stroke();
      P(0.9, 0.36);
      ctx.lineTo(0.64, 0.64);
      ctx.stroke();
      break;
    }
    case 'reset': {
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.3, 0.5, Math.PI * 1.75);
      ctx.stroke();
      P(0.78, 0.24);
      ctx.lineTo(0.8, 0.48);
      ctx.lineTo(0.56, 0.46);
      ctx.stroke();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 0.42 : 0.18;
        const px = 0.5 + Math.cos(a) * r;
        const py = 0.5 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'close': {
      P(0.24, 0.24);
      ctx.lineTo(0.76, 0.76);
      ctx.stroke();
      P(0.76, 0.24);
      ctx.lineTo(0.24, 0.76);
      ctx.stroke();
      break;
    }
    case 'crystal': {
      ctx.beginPath();
      ctx.moveTo(0.5, 0.04);
      ctx.lineTo(0.78, 0.4);
      ctx.lineTo(0.64, 0.92);
      ctx.lineTo(0.34, 0.92);
      ctx.lineTo(0.2, 0.4);
      ctx.closePath();
      ctx.stroke();
      P(0.5, 0.04);
      ctx.lineTo(0.5, 0.92);
      ctx.stroke();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export function drawShards(ctx, amount, x, y, opts = {}) {
  const { size = 16, color = theme.colors.shard, textColor = theme.colors.text, align = 'left', alpha = 1 } = opts;
  const text = String(amount);
  ctx.save();
  ctx.globalAlpha *= alpha;
  const w = measureText(ctx, text, { size: size * 1.05, weight: '700', family: 'mono' });
  const totalW = w + size + 8;
  const startX = align === 'right' ? x - totalW : align === 'center' ? x - totalW / 2 : x;
  icon(ctx, 'shard', startX, y - size * 0.88, size, color);
  drawText(ctx, text, startX + size + 8, y, { size: size * 1.05, weight: '700', family: 'mono', color: textColor });
  ctx.restore();
  return totalW;
}
