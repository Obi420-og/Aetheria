// Aetheria — procedural vehicle art.
//
// Every vehicle is assembled from the data-driven `visual` block in
// data/vehicles.json: class archetype, dimensions, attachment flags, palette.
// This module draws in local physics coordinates (metres, +y up). Callers
// transform the canvas into world space (or into a thumbnail).

import { TAU, mixHex, clamp01 } from '../core/math.js';
import { glowEllipse, glowCircle, rgba } from '../ui/draw.js';

function shade(hex, amount) {
  return mixHex(hex, '#000000', amount);
}
function light(hex, amount) {
  return mixHex(hex, '#ffffff', amount);
}

function poly(ctx, pts, close = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

function fillPoly(ctx, pts, fill, stroke = null, lw = 0.03) {
  poly(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function circle(ctx, x, y, r, fill, stroke = null, lw = 0.03) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
}

function previewSpec(vehicle) {
  return {
    visual: vehicle.visual,
    chassis: vehicle.stats.chassis,
    axles: vehicle.stats.axles,
    restLength: vehicle.stats.restLength,
    charge: vehicle.stats.charge,
    ability: vehicle.stats.ability,
  };
}

function defaultWheels(spec) {
  return spec.axles.map((ax) => ({ compression: 0, spin: 0, grounded: true, radius: ax.radius }));
}

function wheelGeometry(spec, wheels) {
  const mountY = spec.chassis.mountY;
  const rest = spec.restLength;
  return spec.axles.map((ax, i) => {
    const w = wheels[i] || {};
    return {
      x: ax.x,
      y: mountY - (rest - (w.compression || 0)),
      r: ax.radius,
      spin: w.spin || 0,
      grounded: w.grounded !== false,
    };
  });
}

function drawWheels(ctx, geo, colors, visual, state, hover) {
  for (const w of geo) {
    if (hover) {
      // Hover pad: a glowing skid with a metal frame.
      const padW = w.r * (visual.style === 'sled' ? 2.8 : 2.4);
      const padH = w.r * 0.62;
      glowEllipse(ctx, w.x, w.y - w.r * 0.45, padW * 0.8, padH * 1.1, colors.glow, 0.35);
      const g = ctx.createLinearGradient(0, w.y + padH / 2, 0, w.y - padH / 2);
      g.addColorStop(0, light(colors.metal, 0.2));
      g.addColorStop(1, shade(colors.metal, 0.55));
      roundRectPath(ctx, w.x - padW / 2, w.y - padH / 2, padW, padH, padH / 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = shade(colors.secondary, 0.2);
      ctx.lineWidth = 0.035;
      ctx.stroke();
      ctx.save();
      ctx.strokeStyle = rgba(colors.glow, 0.9);
      ctx.lineWidth = 0.035;
      ctx.shadowColor = colors.glow;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(w.x - padW * 0.3, w.y);
      ctx.lineTo(w.x + padW * 0.3, w.y);
      ctx.stroke();
      ctx.restore();
    } else {
      // Tire + rim + spokes.
      glowEllipse(ctx, w.x, w.y - w.r * 0.9, w.r * 1.8, w.r * 0.5, colors.glow, 0.16);
      const tg = ctx.createRadialGradient(w.x - w.r * 0.3, w.y + w.r * 0.35, w.r * 0.2, w.x, w.y, w.r);
      tg.addColorStop(0, '#1d2331');
      tg.addColorStop(1, '#05070d');
      circle(ctx, w.x, w.y, w.r, tg, '#03050a', 0.035);
      // rim
      const rg = ctx.createLinearGradient(w.x, w.y - w.r * 0.6, w.x, w.y + w.r * 0.6);
      rg.addColorStop(0, light(colors.metal, 0.3));
      rg.addColorStop(1, shade(colors.metal, 0.35));
      circle(ctx, w.x, w.y, w.r * 0.6, rg, shade(colors.secondary, 0.2), 0.025);
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.spin);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(TAU / 6);
        ctx.fillStyle = rgba(colors.secondary, 0.95);
        ctx.fillRect(w.r * 0.14, -w.r * 0.06, w.r * 0.4, w.r * 0.12);
      }
      ctx.restore();
      circle(ctx, w.x, w.y, w.r * 0.22, light(colors.metal, 0.35), shade(colors.secondary, 0.2), 0.02);
      // fender arc
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * 1.14, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.strokeStyle = visual.spikes ? colors.metal : colors.primary;
      ctx.lineWidth = 0.07;
      ctx.stroke();
      if (visual.spikes) {
        // Tire spikes.
        ctx.save();
        ctx.translate(w.x, w.y);
        for (let i = 0; i < 10; i++) {
          ctx.rotate(TAU / 10);
          ctx.fillStyle = light(colors.metal, 0.35);
          ctx.beginPath();
          ctx.moveTo(w.r * 0.94, -0.035);
          ctx.lineTo(w.r * 0.94, 0.035);
          ctx.lineTo(w.r * 1.22, 0);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
}

function drawTreads(ctx, geo, colors, visual, state) {
  const sorted = [...geo].sort((a, b) => a.x - b.x);
  if (!sorted.length) return;
  const left = sorted[0].x;
  const right = sorted[sorted.length - 1].x;
  const r = sorted[0].r;
  const y = sorted[0].y;
  const x0 = left - r;
  const x1 = right + r;
  const h = r * 1.85;
  // Tread band outer silhouette.
  const band = ctx.createLinearGradient(0, y + h / 2, 0, y - h / 2);
  band.addColorStop(0, '#191f2c');
  band.addColorStop(1, '#05070c');
  roundRectPath(ctx, x0, y - h / 2, x1 - x0, h, h / 2);
  ctx.fillStyle = band;
  ctx.fill();
  ctx.strokeStyle = colors.secondary;
  ctx.lineWidth = 0.05;
  ctx.stroke();
  // Tread lugs, scrolling with the rear wheel spin.
  ctx.save();
  roundRectPath(ctx, x0, y - h / 2, x1 - x0, h, h / 2);
  ctx.clip();
  const off = ((sorted[0].spin * r) % 0.24 + 0.24) % 0.24;
  ctx.strokeStyle = rgba(colors.metal, 0.45);
  ctx.lineWidth = 0.05;
  for (const yy of [y + h * 0.32, y - h * 0.32]) {
    ctx.beginPath();
    for (let x = x0 - 0.24 + off; x < x1 + 0.24; x += 0.24) {
      ctx.moveTo(x, yy - 0.06);
      ctx.lineTo(x + 0.11, yy + 0.06);
    }
    ctx.stroke();
  }
  // Inner shadow band
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(x0, y - h * 0.14, x1 - x0, h * 0.28);
  ctx.restore();
  // Wheel hubs visible inside the track.
  for (const w of sorted) {
    circle(ctx, w.x, w.y, r * 0.56, shade(colors.metal, 0.25), colors.secondary, 0.03);
    circle(ctx, w.x, w.y, r * 0.24, light(colors.metal, 0.2), colors.secondary, 0.02);
  }
  // Glowing side rail
  ctx.save();
  ctx.strokeStyle = rgba(colors.glow, 0.65);
  ctx.lineWidth = 0.03;
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(x0 + h * 0.4, y + h * 0.38);
  ctx.lineTo(x1 - h * 0.4, y + h * 0.38);
  ctx.stroke();
  ctx.restore();
}

function hullPoints(style, visual, L, H) {
  const b = -H / 2;
  const deck = H * 0.24;
  switch (style) {
    case 'racer':
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.16], [L * 0.18, deck + H * 0.02],
        [-L * 0.28, deck + H * 0.14], [-L / 2, H * 0.02],
      ];
    case 'skimmer':
    case 'sled':
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.2], [L * 0.22, deck + H * 0.06],
        [-L * 0.34, deck + H * 0.12], [-L / 2, b + H * 0.14],
      ];
    case 'tank':
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.48], [L * 0.34, H * 0.38],
        [-L * 0.4, H * 0.38], [-L / 2, b + H * 0.48],
      ];
    case 'hauler':
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.42], [L * 0.26, H * 0.3],
        [-L * 0.34, H * 0.32], [-L / 2, b + H * 0.44],
      ];
    case 'crawler':
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.32], [L * 0.3, H * 0.26],
        [-L * 0.4, H * 0.28], [-L / 2, b + H * 0.34],
      ];
    case 'rover':
    default:
      return [
        [-L / 2, b], [L / 2, b], [L / 2, b + H * 0.38],
        [L * (0.5 - 0.18 * visual.nose), H * 0.2], [-L * 0.34, H * 0.22],
        [-L / 2, b + H * 0.3],
      ];
  }
}

function drawHull(ctx, spec, colors, L, H, state) {
  const visual = spec.visual;
  const style = visual.style;
  const b = -H / 2;
  const pts = hullPoints(style, visual, L, H);
  const g = ctx.createLinearGradient(0, b, 0, H * 0.4);
  g.addColorStop(0, shade(colors.primary, 0.42));
  g.addColorStop(0.55, colors.primary);
  g.addColorStop(1, light(colors.primary, 0.18));
  fillPoly(ctx, pts, g, shade(colors.secondary, 0.35), 0.035);

  // Lower chassis rail.
  ctx.save();
  roundRectPath(ctx, -L * 0.46, b - 0.015, L * 0.92, H * 0.14, 0.04);
  ctx.fillStyle = shade(colors.secondary, 0.3);
  ctx.fill();
  ctx.restore();

  // Underlight strip.
  ctx.save();
  ctx.strokeStyle = rgba(colors.glow, 0.75);
  ctx.lineWidth = 0.035;
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(-L * 0.42, b + 0.05);
  ctx.lineTo(L * 0.42, b + 0.05);
  ctx.stroke();
  ctx.restore();

  // Panel seams.
  ctx.save();
  ctx.strokeStyle = rgba(colors.secondary, 0.7);
  ctx.lineWidth = 0.018;
  for (const fx of [-0.24, 0.06, 0.28]) {
    ctx.beginPath();
    ctx.moveTo(L * fx, b + H * 0.06);
    ctx.lineTo(L * fx + 0.02, H * 0.2);
    ctx.stroke();
  }
  ctx.restore();

  // Side glow slots.
  ctx.save();
  ctx.fillStyle = rgba(colors.glow, 0.75);
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur = 10;
  for (let i = 0; i < (style === 'hauler' || style === 'crawler' ? 3 : 2); i++) {
    const sx = -L * 0.3 + i * L * 0.17;
    ctx.beginPath();
    ctx.roundRect(sx, b + H * 0.18, L * 0.1, H * 0.045, 0.02);
    ctx.fill();
  }
  ctx.restore();

  // Emblem.
  ctx.save();
  ctx.translate(L * 0.02, H * 0.1);
  ctx.rotate(Math.PI / 4);
  const es = H * 0.085;
  ctx.fillStyle = colors.secondary;
  ctx.fillRect(-es, -es, es * 2, es * 2);
  ctx.fillStyle = colors.glow;
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur = 8;
  ctx.fillRect(-es * 0.55, -es * 0.55, es * 1.1, es * 1.1);
  ctx.restore();

  // Front bumper / plow.
  if (visual.plow) {
    const plow = [
      [L / 2 - 0.08, b - 0.03], [L / 2 + 0.2, b - 0.1], [L / 2 + 0.24, b + 0.2],
      [L / 2 - 0.04, b + H * 0.32],
    ];
    const pg = ctx.createLinearGradient(L / 2, b - 0.1, L / 2 + 0.2, b + 0.24);
    pg.addColorStop(0, light(colors.metal, 0.2));
    pg.addColorStop(1, shade(colors.metal, 0.4));
    fillPoly(ctx, plow, pg, shade(colors.secondary, 0.2), 0.03);
    ctx.save();
    ctx.strokeStyle = rgba(colors.glow, 0.85);
    ctx.lineWidth = 0.03;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(L / 2 + 0.18, b - 0.04);
    ctx.lineTo(L / 2 + 0.22, b + 0.18);
    ctx.stroke();
    ctx.restore();
  }

  // Nose spikes.
  if (visual.spikes) {
    ctx.save();
    ctx.fillStyle = light(colors.metal, 0.25);
    for (let i = 0; i < 3; i++) {
      const sy = b + H * (0.16 + i * 0.1);
      ctx.beginPath();
      ctx.moveTo(L / 2 - 0.02, sy - 0.035);
      ctx.lineTo(L / 2 - 0.02, sy + 0.035);
      ctx.lineTo(L / 2 + 0.16 + i * 0.03, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRider(ctx, x, y, colors, scale = 1) {
  // Helmet + shoulder silhouette with a glowing visor.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = shade(colors.secondary, 0.2);
  ctx.beginPath();
  ctx.roundRect(-0.16, -0.36, 0.32, 0.3, 0.08);
  ctx.fill();
  circle(ctx, 0, 0, 0.16, colors.metal, shade(colors.secondary, 0.25), 0.025);
  ctx.save();
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur = 12;
  ctx.fillStyle = colors.glow;
  ctx.beginPath();
  ctx.roundRect(-0.005, -0.045, 0.16, 0.085, 0.04);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawSuperstructure(ctx, spec, colors, L, H, state) {
  const visual = spec.visual;
  const style = visual.style;
  const b = -H / 2;
  const deck = H * 0.22;
  const cabinW = L * visual.cabinW;
  const cabBase = deck;
  // Cabin/canopy/roof silhouette differs by archetype.
  if (style === 'rover') {
    const cx = L * (0.05 + visual.cabinX * 0.5);
    const cy = cabBase;
    const cw = cabinW;
    const ch = H * (0.34 + visual.cabinH * 0.45);
    // windscreen
    ctx.save();
    const glass = ctx.createLinearGradient(0, cy, 0, cy + ch);
    glass.addColorStop(0, rgba(colors.glow, 0.55));
    glass.addColorStop(1, rgba(colors.glow, 0.08));
    fillPoly(ctx, [[cx - cw * 0.36, cy], [cx + cw * 0.42, cy], [cx + cw * 0.22, cy + ch * 0.8], [cx - cw * 0.28, cy + ch * 0.8]], glass, rgba(colors.metal, 0.6), 0.025);
    ctx.restore();
    drawRider(ctx, cx - cw * 0.05, cy + ch * 0.35, colors, Math.min(1.15, 0.85 + H * 0.4));
    // roll cage
    ctx.save();
    ctx.strokeStyle = colors.metal;
    ctx.lineWidth = 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.55, cy);
    ctx.lineTo(cx - cw * 0.45, cy + ch * 1.35);
    ctx.lineTo(cx + cw * 0.35, cy + ch * 1.35);
    ctx.lineTo(cx + cw * 0.55, cy);
    ctx.stroke();
    ctx.strokeStyle = shade(colors.metal, 0.3);
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.2, cy);
    ctx.lineTo(cx - cw * 0.16, cy + ch * 1.32);
    ctx.stroke();
    ctx.restore();
    // roof light bar
    ctx.save();
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = colors.glow;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.28, cy + ch * 1.34, cw * 0.5, 0.06, 0.03);
    ctx.fill();
    ctx.restore();
  } else if (style === 'crawler') {
    const cx = L * (0.02 + visual.cabinX * 0.4);
    const cw = cabinW;
    const ch = H * (0.28 + visual.cabinH * 0.35);
    const pts = [[cx - cw * 0.55, cabBase], [cx + cw * 0.5, cabBase], [cx + cw * 0.34, cabBase + ch], [cx - cw * 0.38, cabBase + ch]];
    const g = ctx.createLinearGradient(0, cabBase, 0, cabBase + ch);
    g.addColorStop(0, shade(colors.primary, 0.2));
    g.addColorStop(1, light(colors.primary, 0.12));
    fillPoly(ctx, pts, g, shade(colors.secondary, 0.3), 0.03);
    // window strip
    ctx.save();
    ctx.fillStyle = rgba(colors.glow, 0.4);
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.36, cabBase + ch * 0.36, cw * 0.64, ch * 0.32, 0.03);
    ctx.fill();
    ctx.restore();
    // roof rack
    ctx.save();
    ctx.strokeStyle = colors.metal;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.48, cabBase + ch + 0.06);
    ctx.lineTo(cx + cw * 0.4, cabBase + ch + 0.06);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.3 + i * cw * 0.3, cabBase + ch);
      ctx.lineTo(cx - cw * 0.3 + i * cw * 0.3, cabBase + ch + 0.06);
      ctx.stroke();
    }
    ctx.restore();
  } else if (style === 'skimmer' || style === 'sled') {
    const cx = L * (0.0 + visual.cabinX * 0.35);
    const cw = cabinW * 0.95;
    const ch = H * (0.28 + visual.cabinH * 0.3);
    // Bubble canopy.
    ctx.save();
    const g = ctx.createLinearGradient(0, cabBase, 0, cabBase + ch);
    g.addColorStop(0, rgba(colors.glow, 0.28));
    g.addColorStop(1, rgba(colors.glow, 0.75));
    ctx.beginPath();
    ctx.ellipse(cx, cabBase + ch * 0.24, cw * 0.55, ch, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(colors.metal, 0.75);
    ctx.lineWidth = 0.03;
    ctx.stroke();
    ctx.restore();
    // dorsal fin
    ctx.save();
    const fin = [[cx - cw * 0.6, cabBase + ch * 0.15], [cx - cw * 0.5, H * 0.78], [cx - cw * 0.1, cabBase + ch * 0.45]];
    fillPoly(ctx, fin, colors.secondary, colors.metal, 0.025);
    ctx.restore();
    drawRider(ctx, cx - cw * 0.05, cabBase + ch * 0.4, colors, 0.9);
  } else if (style === 'hauler') {
    // Tall cab toward the front, cargo bed behind.
    const cabX = L * 0.26;
    const cabW = L * 0.32;
    const cabH = H * 0.92;
    const g = ctx.createLinearGradient(0, cabBase, 0, cabBase + cabH);
    g.addColorStop(0, shade(colors.primary, 0.1));
    g.addColorStop(1, light(colors.primary, 0.15));
    fillPoly(ctx, [[cabX - cabW / 2, cabBase], [cabX + cabW / 2, cabBase], [cabX + cabW * 0.42, cabBase + cabH], [cabX - cabW * 0.48, cabBase + cabH]], g, shade(colors.secondary, 0.3), 0.03);
    ctx.save();
    ctx.fillStyle = rgba(colors.glow, 0.5);
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(cabX - cabW * 0.36, cabBase + cabH * 0.5, cabW * 0.68, cabH * 0.28, 0.03);
    ctx.fill();
    ctx.restore();
    // cargo crates and side tanks behind the cab
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const bx = -L * 0.42 + i * L * 0.2;
      const bh = H * (0.46 + (i % 2) * 0.12);
      const cg = ctx.createLinearGradient(0, cabBase, 0, cabBase + bh);
      cg.addColorStop(0, shade(colors.metal, 0.35));
      cg.addColorStop(1, shade(colors.secondary, 0.1));
      roundRectPath(ctx, bx, cabBase, L * 0.16, bh, 0.04);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = shade(colors.secondary, 0.2);
      ctx.lineWidth = 0.025;
      ctx.stroke();
      glowCircle(ctx, bx + L * 0.08, cabBase + bh + 0.04, 0.12, colors.glow, 0.8);
    }
    ctx.restore();
  } else if (style === 'tank') {
    const cx = -L * 0.04;
    const cw = L * 0.46;
    const ch = H * 0.33;
    const base = cabBase + 0.05;
    // turret body
    const g = ctx.createLinearGradient(0, base, 0, base + ch);
    g.addColorStop(0, shade(colors.primary, 0.2));
    g.addColorStop(1, light(colors.primary, 0.1));
    fillPoly(ctx, [[cx - cw * 0.5, base], [cx + cw * 0.42, base], [cx + cw * 0.3, base + ch], [cx - cw * 0.38, base + ch]], g, colors.secondary, 0.03);
    // cannon barrel
    ctx.save();
    const barrelLen = L * 0.46;
    ctx.fillStyle = colors.metal;
    ctx.beginPath();
    ctx.roundRect(cx + cw * 0.25, base + ch * 0.45, barrelLen, ch * 0.22, 0.02);
    ctx.fill();
    ctx.fillStyle = colors.glow;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(cx + cw * 0.25 + barrelLen, base + ch * 0.56, ch * 0.13, 0, TAU);
    ctx.fill();
    ctx.restore();
    // hatch + bolts
    circle(ctx, cx - cw * 0.08, base + ch * 0.98, 0.11, colors.metal, colors.secondary, 0.02);
    ctx.save();
    ctx.fillStyle = colors.secondary;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(cx - cw * 0.34 + i * cw * 0.22, base + ch * 0.22, 0.022, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    drawRider(ctx, cx - cw * 0.06, base + ch * 1.25, colors, 0.75);
  } else if (style === 'racer') {
    const cx = L * (0.04 + visual.cabinX * 0.4);
    const cw = cabinW * 0.9;
    const ch = H * (0.26 + visual.cabinH * 0.25);
    // low canopy
    ctx.save();
    const g = ctx.createLinearGradient(0, cabBase, 0, cabBase + ch);
    g.addColorStop(0, rgba(colors.glow, 0.65));
    g.addColorStop(1, rgba(colors.glow, 0.12));
    fillPoly(ctx, [[cx - cw * 0.55, cabBase], [cx + cw * 0.55, cabBase], [cx + cw * 0.22, cabBase + ch], [cx - cw * 0.24, cabBase + ch]], g, colors.metal, 0.025);
    ctx.restore();
    drawRider(ctx, cx - cw * 0.04, cabBase + ch * 0.4, colors, 0.85);
    // rear engine intake / blower
    ctx.save();
    ctx.fillStyle = colors.metal;
    ctx.beginPath();
    ctx.roundRect(-L * 0.28, cabBase, 0.28, 0.22, 0.06);
    ctx.fill();
    ctx.fillStyle = colors.glow;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(-L * 0.27, cabBase + 0.07, 0.24, 0.06, 0.03);
    ctx.fill();
    ctx.restore();
  }
}

function drawAccessories(ctx, spec, colors, L, H, state) {
  const visual = spec.visual;
  const style = visual.style;
  const b = -H / 2;
  const deck = H * 0.22;
  // rear spoiler
  if (visual.spoiler) {
    ctx.save();
    ctx.strokeStyle = colors.metal;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(-L * 0.36, deck);
    ctx.lineTo(-L * 0.38, deck + H * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-L * 0.2, deck);
    ctx.lineTo(-L * 0.22, deck + H * 0.35);
    ctx.stroke();
    const wing = [[-L * 0.48, deck + H * 0.35], [-L * 0.12, deck + H * 0.42], [-L * 0.08, deck + H * 0.32], [-L * 0.44, deck + H * 0.25]];
    fillPoly(ctx, wing, colors.primary, colors.metal, 0.025);
    ctx.restore();
  }
  // rear wing fins (skimmer/sled)
  if (visual.wings) {
    ctx.save();
    const wy = deck + H * (style === 'sled' ? 0.3 : 0.22);
    ctx.strokeStyle = rgba(colors.glow, 0.8);
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 12;
    ctx.fillStyle = rgba(colors.secondary, 0.65);
    for (const dir of [-1, 1]) {
      const fin = [[-L * 0.3, wy], [-L * 0.62, wy + dir * H * 0.32], [-L * 0.16, wy - dir * H * 0.08]];
      ctx.beginPath();
      ctx.moveTo(fin[0][0], fin[0][1]);
      ctx.lineTo(fin[1][0], fin[1][1]);
      ctx.lineTo(fin[2][0], fin[2][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  // side tanks
  if (visual.tanks > 0) {
    ctx.save();
    for (let i = 0; i < visual.tanks; i++) {
      const tx = -L * 0.25 + i * L * 0.22;
      const ty = deck + H * 0.1;
      const tw = L * 0.2;
      const th = H * 0.22;
      const tg = ctx.createLinearGradient(0, ty, 0, ty + th);
      tg.addColorStop(0, light(colors.metal, 0.25));
      tg.addColorStop(1, shade(colors.metal, 0.4));
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, th / 2);
      ctx.fillStyle = tg;
      ctx.fill();
      ctx.strokeStyle = colors.secondary;
      ctx.lineWidth = 0.025;
      ctx.stroke();
      ctx.strokeStyle = shade(colors.secondary, 0.2);
      ctx.beginPath();
      ctx.moveTo(tx + tw * 0.28, ty);
      ctx.lineTo(tx + tw * 0.28, ty + th);
      ctx.moveTo(tx + tw * 0.72, ty);
      ctx.lineTo(tx + tw * 0.72, ty + th);
      ctx.stroke();
    }
    ctx.restore();
  }
  // thrusters
  if (visual.thrusters) {
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const ty = -H * 0.08 + i * H * 0.24;
      const tx = -L * 0.5;
      ctx.fillStyle = shade(colors.metal, 0.2);
      ctx.beginPath();
      ctx.roundRect(tx - 0.12, ty - 0.07, 0.24, 0.14, 0.05);
      ctx.fill();
      const boosting = (state.boostTimer || 0) > 0 || (state.ramTimer || 0) > 0;
      glowCircle(ctx, tx - 0.1, ty, boosting ? 0.35 : 0.2, colors.glow, boosting ? 1 : 0.7);
      if (boosting) {
        ctx.save();
        ctx.fillStyle = rgba(colors.glow, 0.7);
        ctx.beginPath();
        ctx.moveTo(tx - 0.12, ty + 0.06);
        ctx.lineTo(tx - 0.55 - Math.sin((state.time || 0) * 30) * 0.1, ty);
        ctx.lineTo(tx - 0.12, ty - 0.06);
        ctx.closePath();
        ctx.shadowColor = colors.glow;
        ctx.shadowBlur = 20;
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
  // antenna
  if (visual.antenna) {
    ctx.save();
    ctx.strokeStyle = colors.metal;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(-L * 0.22, deck);
    ctx.lineTo(-L * 0.28, H * 0.95 + (state.time || 0) * 0.01);
    ctx.stroke();
    glowCircle(ctx, -L * 0.28, H * 0.95, 0.14, colors.glow, 0.95);
    ctx.restore();
  }
  // exhaust pipe
  if (style === 'hauler' || style === 'rover' || style === 'crawler') {
    ctx.save();
    ctx.strokeStyle = colors.metal;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-L * 0.44, b + H * 0.15);
    ctx.lineTo(-L * 0.52, H * 0.35);
    ctx.stroke();
    ctx.restore();
  }
  // Style-specific spikes on top
  if (visual.spikes && (style === 'rode' || style === 'crawler' || style === 'rover')) {
    ctx.save();
    ctx.fillStyle = light(colors.metal, 0.2);
    for (let i = 0; i < 3; i++) {
      const sx = L * 0.18 + i * L * 0.08;
      ctx.beginPath();
      ctx.moveTo(sx, deck + H * 0.02);
      ctx.lineTo(sx + 0.07, deck + H * 0.24);
      ctx.lineTo(sx + 0.14, deck + H * 0.02);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawShieldBubble(ctx, L, H, colors, time) {
  ctx.save();
  const pulse = 0.85 + Math.sin(time * 12) * 0.1;
  ctx.globalCompositeOperation = 'lighter';
  glowEllipse(ctx, 0, 0, L * 0.82, H * 1.45, colors.glow, 0.33 * pulse);
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = rgba(colors.glow, 0.7 * pulse);
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.72, H * 1.25, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.35 * pulse);
  ctx.lineWidth = 0.018;
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.66, H * 1.16, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw a vehicle with its origin at the chassis centre, +x forward, +y up.
 * Callers should already be translated/rotated/scaled.
 */
export function drawVehicleLocal(ctx, spec, state = {}) {
  const visual = spec.visual;
  const colors = visual.colors;
  const L = visual.length;
  const H = visual.height;
  const wheels = state.wheels && state.wheels.length ? state.wheels : defaultWheels(spec);
  const geo = wheelGeometry(spec, wheels);
  const hover = visual.hover || visual.style === 'skimmer' || visual.style === 'sled';
  const time = state.time || 0;

  // Ground aura.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowEllipse(ctx, 0, -H * 0.5 - 0.25, L * 0.65, 0.3, colors.glow, 0.14);
  ctx.restore();

  if (visual.treads) drawTreads(ctx, geo, colors, visual, state);
  else drawWheels(ctx, geo, colors, visual, state, hover); // eslint-disable-line no-unused-vars

  if ((state.shieldTimer || 0) > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowEllipse(ctx, 0, 0, L * 0.86, H * 1.5, colors.glow, 0.3);
    ctx.restore();
  }

  drawHull(ctx, spec, colors, L, H, state);
  drawSuperstructure(ctx, spec, colors, L, H, state);
  drawAccessories(ctx, spec, colors, L, H, state);
  if ((state.shieldTimer || 0) > 0) drawShieldBubble(ctx, L, H, colors, time);
  if ((state.glideTimer || 0) > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowEllipse(ctx, 0, H * 0.1, L * 0.8, H * 0.9, colors.glow, 0.2);
    ctx.restore();
  }
}

/** Convenience: paint a standalone thumbnail canvas (browser only). */
export function renderVehicleThumbnail(vehicle, width = 360, height = 180) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const spec = previewSpec(vehicle);
  const visual = vehicle.visual;
  const boxW = visual.length * 1.5;
  const boxH = visual.height + 1.2;
  const scale = Math.min(width / boxW, height / boxH);
  ctx.translate(width / 2, height * 0.58);
  ctx.scale(scale, -scale);
  // Soft base glow
  const grad = ctx.createRadialGradient(0, -0.2, 0, 0, -0.2, visual.length * 0.8);
  grad.addColorStop(0, rgba(visual.colors.glow, 0.22));
  grad.addColorStop(1, rgba(visual.colors.glow, 0));
  ctx.save();
  ctx.scale(1, -1);
  ctx.fillStyle = grad;
  ctx.fillRect(-width, -height, width * 2, height * 2);
  ctx.restore();
  drawVehicleLocal(ctx, spec, {
    wheels: visual.style === 'tank'
      ? spec.axles.map((ax) => ({ compression: 0.04, spin: 0, grounded: true }))
      : undefined,
  });
  return canvas;
}

export { previewSpec };
