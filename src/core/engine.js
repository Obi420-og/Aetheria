// Aetheria — custom game engine core: fixed-timestep loop, scene manager,
// canvas viewport (1280×720 virtual resolution), transitions and frame input.

import { clamp } from './math.js';
import { VW, VH } from '../ui/theme.js';

export const FIXED_STEP = 1 / 120;
const MAX_STEPS = 8;

export class Engine {
  constructor({ canvas, input, scenes, app }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.input = input;
    this.sceneClasses = scenes;
    this.app = app;
    this.scene = null;
    this.sceneName = null;
    this.accumulator = 0;
    this.lastTime = 0;
    this.time = 0;
    this.frameCount = 0;
    this.fps = 60;
    this.transition = null;
    this._running = false;
    this._raf = null;
    this._boundFrame = this._frame.bind(this);
    this.scale = 1;
    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = VW / VH;
    let cssW = w;
    let cssH = w / aspect;
    if (cssH > h) {
      cssH = h;
      cssW = h * aspect;
    }
    const canvas = this.canvas;
    canvas.style.width = `${Math.floor(cssW)}px`;
    canvas.style.height = `${Math.floor(cssH)}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.scale = canvas.width / VW;
    this.cssScale = cssW / VW;
  }

  start(sceneName, params = {}) {
    this._switch(sceneName, params);
    this._running = true;
    this.lastTime = performance.now();
    this._raf = requestAnimationFrame(this._boundFrame);
  }

  _switch(name, params) {
    const SceneClass = this.sceneClasses[name];
    if (!SceneClass) {
      console.error(`[engine] unknown scene "${name}"`);
      return;
    }
    if (this.scene) {
      try {
        this.scene.exit?.();
      } catch (err) {
        console.error('[engine] scene exit error', err);
      }
    }
    this.sceneName = name;
    this.scene = new SceneClass(this.app, this);
    this.scene.enter?.(params || {});
    this.accumulator = 0;
  }

  /** Request a scene change with a fade. */
  go(name, params = {}, opts = {}) {
    if (opts.instant || !this.scene) {
      this.transition = null;
      this._switch(name, params);
      return;
    }
    const dur = opts.duration ?? 0.22;
    this.transition = { phase: 'out', t: 0, dur, name, params };
  }

  _frame(now) {
    if (!this._running) return;
    this._raf = requestAnimationFrame(this._boundFrame);
    let realDt = (now - this.lastTime) / 1000;
    if (!Number.isFinite(realDt) || realDt < 0) realDt = 0;
    realDt = Math.min(realDt, 0.1);
    this.lastTime = now;
    this.time += realDt;
    this.frameCount++;
    if (realDt > 0) this.fps = this.fps * 0.95 + (1 / realDt) * 0.05;

    this.input.poll();

    // Transition state advances independently of the simulation.
    let skipSceneUpdate = false;
    if (this.transition) {
      this.transition.t += realDt;
      if (this.transition.phase === 'out' && this.transition.t >= this.transition.dur) {
        const { name, params } = this.transition;
        this.transition = { phase: 'in', t: 0, dur: this.transition.dur, name, params };
        this._switch(name, params);
      } else if (this.transition.phase === 'in' && this.transition.t >= this.transition.dur) {
        this.transition = null;
      }
      // Out phase freezes the old scene; in phase lets the new scene run.
      if (this.transition && this.transition.phase === 'out') skipSceneUpdate = true;
    }

    if (!skipSceneUpdate && this.scene) {
      try {
        this.scene.update?.(realDt);
      } catch (err) {
        console.error('[engine] update error', err);
      }
      this.accumulator += realDt;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < MAX_STEPS) {
        try {
          this.scene.fixedUpdate?.(FIXED_STEP);
        } catch (err) {
          console.error('[engine] fixedUpdate error', err);
        }
        this.accumulator -= FIXED_STEP;
        steps++;
      }
      if (steps === MAX_STEPS) this.accumulator = 0;
    }

    this._render();

    this.input.endFrame();
  }

  _render() {
    const ctx = this.ctx;
    const canvas = this.canvas;
    const alpha = clamp(this.accumulator / FIXED_STEP, 0, 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (this.scene) {
      try {
        this.scene.draw?.(ctx, alpha, this.time);
      } catch (err) {
        console.error('[engine] draw error', err);
      }
    }
    // Scene transition overlay.
    if (this.transition) {
      const tr = this.transition;
      const p = clamp(tr.t / tr.dur, 0, 1);
      const a = tr.phase === 'out' ? p : 1 - p;
      ctx.save();
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(2,3,10,${a})`;
      ctx.fillRect(0, 0, VW, VH);
      ctx.restore();
    }
    if (this.app?.debug?.fps) {
      ctx.save();
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.font = '12px monospace';
      ctx.fillStyle = '#7dffb6';
      ctx.fillText(`${Math.round(this.fps)} fps`, 12, 20);
      ctx.restore();
    }
  }

  drawFade(amount) {
    // Reserved for scenes that want their own full-screen vignette fade.
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.fillStyle = `rgba(2,3,10,${clamp(amount, 0, 1)})`;
    ctx.fillRect(0, 0, VW, VH);
    ctx.restore();
  }
}
