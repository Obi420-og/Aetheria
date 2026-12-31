// Aetheria — route/level select scene.

import { ScreenBase, drawShardCounter, drawFooter, drawCornerFrame } from './common.js';
import { Button, LevelCard } from '../../ui/widgets.js';
import { theme, VW, VH } from '../../ui/theme.js';
import { drawText } from '../../ui/draw.js';
import { Backdrop, MENU_ENV } from '../backdrop.js';

export class LevelSelectScene extends ScreenBase {
  constructor(app, engine) {
    super(app, engine);
    this.backdrop = new Backdrop(MENU_ENV, 11);
    this.cards = [];
  }

  audioMode() {
    return 'levelselect';
  }

  makeWidgets() {
    const app = this.app;
    const widgets = [];
    const back = new Button({
      x: 36, y: 26, w: 118, h: 40, label: 'MENU', iconName: 'back', variant: 'quiet', size: 12,
      onClick: () => this.engine.go('menu'),
    });
    widgets.push(back);

    const w = 356;
    const h = 270;
    const gapX = 28;
    const gapY = 24;
    const startX = (VW - (w * 3 + gapX * 2)) / 2;
    const startY = 128;
    this.cards = app.levels.map((level, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const card = new LevelCard({
        x: startX + col * (w + gapX),
        y: startY + row * (h + gapY),
        w,
        h,
        level,
        index: i,
        unlocked: app.economy.isLevelUnlocked(level.id),
        completed: app.economy.isLevelCompleted(level.id),
        bestDistance: app.save.stats.bestDistance?.[level.id] || 0,
        rewardRate: app.economy.config.levels[level.id]?.distanceRate || 0,
        onClick: () => {
          if (!app.economy.isLevelUnlocked(level.id)) return;
          this.engine.go('play', { levelId: level.id });
        },
      });
      return card;
    });
    widgets.push(...this.cards);
    return widgets;
  }

  enter(params = {}) {
    super.enter(params);
    // Focus the next route the player has not cleared yet.
    const app = this.app;
    const target = app.levels.find((l) => app.economy.isLevelUnlocked(l.id) && !app.economy.isLevelCompleted(l.id))
      || app.levels.find((l) => app.economy.isLevelUnlocked(l.id))
      || app.levels[0];
    const idx = app.levels.indexOf(target);
    this.ui.focus = this.cards[idx] || this.cards[0];
  }

  onBack() {
    this.engine.go('menu');
  }

  draw(ctx) {
    const app = this.app;
    const t = this.time;
    this.backdrop.draw(ctx, { time: t, scrollPx: t * 8, ground: true });

    // Header.
    drawText(ctx, 'ROUTE SELECT', 182, 48, {
      size: 34, weight: '700', family: 'display', color: theme.colors.text, letterSpacing: 2,
    });
    drawText(ctx, 'SIX BREAKS IN THE WORLD. SIX WAYS THROUGH.', 184, 78, {
      size: 10, weight: '600', color: theme.colors.textMute, letterSpacing: 1.6,
    });
    drawShardCounter(ctx, app.economy.shards, VW - 44, 52);
    drawText(ctx, `ROUTES CLEARED ${app.economy.save.completedLevels.length}/${app.levels.length}`, VW - 44, 84, {
      size: 9, weight: '700', color: theme.colors.textMute, align: 'right', letterSpacing: 1.5,
    });
    drawCornerFrame(ctx, 0.7);

    this.ui.draw(ctx);

    drawFooter(ctx, 'ARROWS / D-PAD — CHOOSE ROUTE     ENTER / A — DRIVE     ESC / B — MENU');
  }
}
