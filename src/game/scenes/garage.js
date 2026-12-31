// Aetheria — garage / upgrade scene. 30 vehicles in pages of six, with a
// data-driven upgrade panel and per-vehicle purchase / equip flow.

import { ScreenBase, drawShardCounter, drawFooter, drawCornerFrame, drawVehiclePreview } from './common.js';
import { Button, Panel, Label, Bar, VehicleCard, UpgradeRow } from '../../ui/widgets.js';
import { theme } from '../../ui/theme.js';
import { drawText, icon, panel, rgba, wrapText } from '../../ui/draw.js';
import { clamp } from '../../core/math.js';
import { Backdrop, MENU_ENV } from '../backdrop.js';
import { drawVehicleLocal } from '../vehicle-art.js';
import { grid, stack } from '../../ui/layout.js';

const PAGE_SIZE = 6;
const UPGRADE_DESC = {
  engine: 'More power and top speed',
  grip: 'Traction on crystal and mud',
  suspension: 'Softer landings, less crash damage',
  armor: 'More hull and damage resistance',
  core: 'Faster charge, stronger ability',
};
const ABILITY_LABEL = {
  jump: 'AETHER JUMP',
  boost: 'PHASE BOOST',
  glide: 'RIFT GLIDE',
  shield: 'AEGIS SHIELD',
  ram: 'RAM DRIVE',
};

export class GarageScene extends ScreenBase {
  constructor(app, engine) {
    super(app, engine);
    this.backdrop = new Backdrop(MENU_ENV, 13);
    this.page = 0;
    this.selectedId = null;
    this.cards = [];
    this.cardWidgets = {};
    this.upgradeRows = {};
    this.actionBtn = null;
    this.backdropTick = 0;
  }

  audioMode() {
    return 'garage';
  }

  enter(params = {}) {
    const app = this.app;
    this.selectedId = app.economy.save.equippedVehicle || app.economy.save.ownedVehicles[0] || app.vehicles[0].id;
    if (params.vehicleId && app.vehicleById.has(params.vehicleId)) this.selectedId = params.vehicleId;
    this.page = Math.floor(app.vehicles.findIndex((v) => v.id === this.selectedId) / PAGE_SIZE);
    super.enter(params);
    this.ui.focus = this.cardWidgets[this.selectedId] || this.ui.getFocusable()[0] || null;
  }

  selectVehicle(id) {
    this.selectedId = id;
    this.rebuildUI(`vehicle:${id}`);
  }

  rebuildUI(focus = null) {
    this.ui.setWidgets(this.makeWidgets());
    if (focus === 'action') this.ui.focus = this.actionBtn;
    else if (typeof focus === 'string' && focus.startsWith('upgrade:')) this.ui.focus = this.upgradeRows[focus.slice(8)] || null;
    else if (typeof focus === 'string' && focus.startsWith('vehicle:')) this.ui.focus = this.cardWidgets[focus.slice(8)] || null;
    if (!this.ui.focus) this.ui.focus = this.cardWidgets[this.selectedId] || this.ui.getFocusable()[0] || null;
  }

  makeWidgets() {
    const app = this.app;
    const eco = app.economy;
    const widgets = [];
    const back = new Button({
      x: 30, y: 26, w: 114, h: 40, label: 'MENU', iconName: 'back', variant: 'quiet', size: 12,
      onClick: () => this.engine.go(this.params.returnTo || 'menu'),
    });
    widgets.push(back);

    // Left grid: page of six vehicles.
    const pageVehicles = app.vehicles.slice(this.page * PAGE_SIZE, this.page * PAGE_SIZE + PAGE_SIZE);
    this.cards = pageVehicles;
    this.cardWidgets = {};
    const gridX = 44;
    const gridY = 126;
    const cw = 236;
    const ch = 242;
    const gx = 14;
    const gy = 16;
    const cells = grid({ x: gridX, y: gridY, w: cw * 3 + gx * 2, h: ch * 2 + gy, cols: 3, rows: 2, gapX: gx, gapY: gy });
    pageVehicles.forEach((vehicle, i) => {
      const cell = cells[i];
      const card = new VehicleCard({
        x: cell.x,
        y: cell.y,
        w: cell.w,
        h: cell.h,
        vehicle,
        thumb: app.assets.get(`thumb:${vehicle.id}`),
        selected: vehicle.id === this.selectedId,
        owned: eco.isOwned(vehicle.id),
        unlocked: eco.isVehicleUnlocked(vehicle.id),
        onClick: () => this.selectVehicle(vehicle.id),
      });
      this.cardWidgets[vehicle.id] = card;
      widgets.push(card);
    });

    // Pagination.
    const pages = Math.ceil(app.vehicles.length / PAGE_SIZE);
    const prev = new Button({
      x: gridX, y: 642, w: 50, h: 38, iconName: 'back', variant: 'quiet', iconSize: 16,
      disabled: this.page <= 0, label: '',
      onClick: () => {
        this.page = clamp(this.page - 1, 0, pages - 1);
        this.selectedId = app.vehicles[this.page * PAGE_SIZE].id;
        this.rebuildUI(`vehicle:${this.selectedId}`);
      },
    });
    const next = new Button({
      x: gridX + 3 * cw + 2 * gx - 50, y: 642, w: 50, h: 38, iconName: 'next', variant: 'quiet', iconSize: 16,
      disabled: this.page >= pages - 1, label: '',
      onClick: () => {
        this.page = clamp(this.page + 1, 0, pages - 1);
        this.selectedId = app.vehicles[this.page * PAGE_SIZE].id;
        this.rebuildUI(`vehicle:${this.selectedId}`);
      },
    });
    widgets.push(prev, next);

    // Right panel.
    const vehicle = app.economy.getVehicle(this.selectedId);
    if (!vehicle) return widgets;
    const spec = eco.getSpec(this.selectedId) || {
      visual: vehicle.visual,
      chassis: vehicle.stats.chassis,
      axles: vehicle.stats.axles,
      restLength: vehicle.stats.restLength,
      power: vehicle.stats.power,
      topSpeed: vehicle.stats.topSpeed,
      grip: vehicle.stats.grip,
      durability: vehicle.stats.durability,
    };
    const px = 806;
    const py = 78;
    const pw = 442;
    const ph = 620;
    widgets.push(new Panel({
      x: px, y: py, w: pw, h: ph,
      opts: { fill: 'rgba(7,11,26,0.9)', stroke: theme.colors.line, cut: 14, glow: 12, glowColor: theme.colors.cyan },
    }));
    widgets.push(new Label({ x: px + 20, y: py + 10, text: vehicle.name.toUpperCase(), size: 22, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 0.8 }));
    widgets.push(new Label({
      x: px + 20, y: py + 34, size: 9, weight: '700', color: theme.colors.cyanSoft, letterSpacing: 1.1,
      text: `TIER ${vehicle.tier}  ·  ${vehicle.class.toUpperCase()}  ·  ${ABILITY_LABEL[vehicle.ability] || vehicle.ability}`,
    }));
    // tier badge
    widgets.push(new Label({
      x: px + pw - 20, y: py + 12, size: 11, weight: '700', family: 'mono', color: theme.colors.gold, align: 'right',
      text: `T${vehicle.tier}`,
    }));

    // Stats (2×2).
    const statX1 = px + 20;
    const statX2 = px + 20 + 201;
    const statW = 191;
    const statY1 = py + 170;
    const statY2 = py + 204;
    const stats = [
      { label: 'ENGINE', value: (spec.power / 1000).toFixed(1) + ' kN', frac: spec.power / 24000, color: theme.colors.cyan },
      { label: 'TOP SPEED', value: Math.round(spec.topSpeed * 3.6) + ' km/h', frac: spec.topSpeed / 60, color: theme.colors.violet },
      { label: 'GRIP', value: spec.grip.toFixed(2), frac: spec.grip / 1.4, color: theme.colors.good },
      { label: 'HULL', value: Math.round(spec.durability) + '', frac: spec.durability / 420, color: theme.colors.amber },
    ];
    stats.forEach((st, i) => {
      widgets.push(new Bar({
        x: i % 2 === 0 ? statX1 : statX2,
        y: i < 2 ? statY1 : statY2,
        w: statW, h: 7, value: clamp(st.frac, 0, 1), color: st.color, segments: 8,
        label: st.label, valueText: st.value,
        labelOpts: { size: 9, weight: '700', letterSpacing: 1.2 },
      }));
    });

    // Upgrade rows.
    this.upgradeRows = {};
    const keys = ['engine', 'grip', 'suspension', 'armor', 'core'];
    const owned = eco.isOwned(this.selectedId);
    const rowX = px + 18;
    const rowW = pw - 36;
    const rowH = 52;
    const rowGap = 4;
    const rowsY = py + 234;
    const rowRects = stack({ x: rowX, y: rowsY, w: rowW, heights: keys.map(() => rowH), gap: rowGap });
    keys.forEach((key, i) => {
      const def = app.data.economy.upgrades[key];
      const cap = eco.getUpgradeCap(this.selectedId, key);
      const level = eco.getUpgradeLevel(this.selectedId, key);
      const maxed = level >= cap;
      const cost = maxed ? Infinity : eco.getUpgradeCost(this.selectedId, key);
      const row = new UpgradeRow({
        x: rowRects[i].x, y: rowRects[i].y, w: rowRects[i].w, h: rowRects[i].h,
        key, name: def.name, iconName: def.icon, level, cap, cost,
        affordable: cost <= eco.shards, owned, maxed,
        description: UPGRADE_DESC[key],
        onClick: () => this.buyUpgrade(key),
      });
      this.upgradeRows[key] = row;
      widgets.push(row);
    });

    // Action button: buy / equip / locked.
    const canBuy = eco.canBuyVehicle(this.selectedId);
    const unlocked = eco.isVehicleUnlocked(this.selectedId);
    const equipped = eco.save.equippedVehicle === this.selectedId;
    let label;
    let variant = 'primary';
    let disabled = false;
    let onClick = () => {};
    if (owned) {
      if (equipped) {
        label = 'EQUIPPED';
        variant = 'selected';
        disabled = true;
      } else {
        label = 'EQUIP VEHICLE';
        variant = 'ghost';
        onClick = () => {
          const res = eco.equipVehicle(this.selectedId);
          if (res.ok) {
            app.audio.play('equip');
            app.persistSave();
            this.rebuildUI(`vehicle:${this.selectedId}`);
          }
        };
      }
    } else if (!unlocked) {
      label = `LOCKED — CLEAR ${vehicle.unlockLevel} ROUTE${vehicle.unlockLevel === 1 ? '' : 'S'}`;
      variant = 'ghost';
      disabled = true;
    } else {
      label = `BUY VEHICLE  ◈ ${vehicle.cost.toLocaleString('en-US')}`;
      variant = canBuy ? 'gold' : 'ghost';
      disabled = !canBuy;
      onClick = () => this.buyVehicle(vehicle);
    }
    this.actionBtn = new Button({
      x: px + 18, y: py + ph - 68, w: pw - 36, h: 44, label, variant, disabled, size: 14, iconName: owned ? (equipped ? 'check' : 'star') : 'lock',
      onClick,
    });
    widgets.push(this.actionBtn);
    return widgets;
  }

  buyUpgrade(key) {
    const app = this.app;
    const vehicle = app.economy.getVehicle(this.selectedId);
    const def = app.data.economy.upgrades[key];
    const res = app.economy.buyUpgrade(this.selectedId, key);
    if (!res.ok) {
      app.audio.play('uiDeny');
      return;
    }
    app.audio.play('buy');
    app.persistSave();
    this.rebuildUI(`upgrade:${key}`);
  }

  buyVehicle(vehicle) {
    const app = this.app;
    const res = app.economy.buyVehicle(vehicle.id);
    if (!res.ok) {
      app.audio.play('uiDeny');
      return;
    }
    app.economy.equipVehicle(vehicle.id);
    app.audio.play('unlock');
    app.persistSave();
    this.rebuildUI(`vehicle:${vehicle.id}`);
  }

  onBack() {
    this.engine.go(this.params.returnTo || 'menu');
  }

  updateScene(dt) {
    const app = this.app;
    // If the equipped vehicle changes outside this scene, keep selection valid.
    if (!app.economy.getVehicle(this.selectedId)) this.selectedId = app.economy.save.equippedVehicle || app.vehicles[0].id;
  }

  draw(ctx) {
    const app = this.app;
    const t = this.time;
    this.backdrop.draw(ctx, { time: t, scrollPx: t * 8, ground: true });

    // Header.
    drawText(ctx, 'GARAGE', 164, 44, { size: 34, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 2 });
    drawText(ctx, 'TUNE, BUY AND EQUIP YOUR WAY OUT OF ETHERIA', 166, 74, {
      size: 10, weight: '600', color: theme.colors.textMute, letterSpacing: 1.5,
    });
    drawShardCounter(ctx, app.economy.shards, 1236, 50);
    drawCornerFrame(ctx, 0.65);

    this.ui.draw(ctx);

    // Pagination label.
    const pages = Math.ceil(app.vehicles.length / PAGE_SIZE);
    drawText(ctx, `PAGE ${this.page + 1} / ${pages}`, 44 + (3 * 236 + 2 * 14) / 2, 667, {
      size: 10, weight: '700', family: 'mono', color: theme.colors.textDim, align: 'center', letterSpacing: 1.6,
    });

    // Selected vehicle preview inside the panel.
    const vehicle = app.economy.getVehicle(this.selectedId);
    if (vehicle) {
      const spec = app.economy.getSpec(this.selectedId);
      drawVehiclePreview(ctx, drawVehicleLocal, spec, 1027, 190, 220, { time: t });
    }

    drawFooter(ctx, 'ARROWS / D-PAD — SELECT     ENTER / A — BUY · EQUIP     ESC / B — BACK', { y: 712 });
  }
}
