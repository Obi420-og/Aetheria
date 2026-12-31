// Aetheria — custom input layer (keyboard, pointer/touch, gamepad).
// Produces per-frame action edges for UI/scene logic plus held actions for the
// fixed-step physics. Pointer coordinates are mapped into the 1280×720
// virtual canvas space.

import { clamp } from './math.js';

export const VIRTUAL_W = 1280;
export const VIRTUAL_H = 720;

const KEY_ACTIONS = {
  ArrowRight: ['throttle', 'uiRight'],
  KeyD: ['throttle'],
  ArrowLeft: ['brake', 'uiLeft'],
  KeyA: ['brake'],
  ArrowUp: ['ability', 'uiUp'],
  KeyW: ['ability'],
  ArrowDown: ['uiDown'],
  KeyS: ['uiDown'],
  Space: ['ability', 'uiAccept'],
  Enter: ['uiAccept'],
  NumpadEnter: ['uiAccept'],
  Escape: ['pause', 'uiBack'],
  KeyP: ['pause', 'uiBack'],
  KeyR: ['restart'],
  Backspace: ['uiBack'],
};

const GAMEPAD_BUTTONS = {
  0: ['uiAccept', 'ability'],
  1: ['uiBack'],
  2: ['ability'],
  3: ['restart'],
  9: ['pause'],
  12: ['uiUp'],
  13: ['uiDown'],
  14: ['uiLeft'],
  15: ['uiRight'],
  7: ['throttle'],
  6: ['brake'],
  5: ['throttle'],
  4: ['brake'],
};

const GAMEPAD_EDGE_BUTTONS = {};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.down = new Set();
    this.prevDown = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.pointer = { x: -1000, y: -1000, down: false, type: 'mouse', id: null };
    this.prevPointerDown = false;
    this.pointerPressed = false;
    this.pointerReleased = false;
    this.pointerMoved = false;
    this._pendingPressed = new Set();
    this._pendingReleased = new Set();
    this._pendingPointerDown = false;
    this._pendingPointerUp = false;
    this.onGesture = null;
    this.gamepadConnected = false;
    this._padPrev = [];
    this._bind();
  }

  _bind() {
    const isTypingTarget = (e) => {
      const tag = e.target?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };
    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const actions = KEY_ACTIONS[e.code];
      if (!actions) return;
      e.preventDefault();
      this.onGesture?.();
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const a of actions) this._pendingPressed.add(a);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const actions = KEY_ACTIONS[e.code];
      if (actions) for (const a of actions) this._pendingReleased.add(a);
    });
    window.addEventListener('blur', () => {
      for (const code of this.keys) {
        const actions = KEY_ACTIONS[code];
        if (actions) for (const a of actions) this._pendingReleased.add(a);
      }
      this.keys.clear();
      if (this.pointer.down) this._pendingPointerUp = true;
      this.pointer.down = false;
      this.pointer.id = null;
    });
    const canvas = this.canvas;
    const toVirtual = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: 0, y: 0 };
      return {
        x: clamp(((clientX - rect.left) / rect.width) * VIRTUAL_W, 0, VIRTUAL_W),
        y: clamp(((clientY - rect.top) / rect.height) * VIRTUAL_H, 0, VIRTUAL_H),
      };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.onGesture?.();
      const p = toVirtual(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.down = true;
      this._pendingPointerDown = true;
      this.pointer.type = e.pointerType || 'mouse';
      this.pointer.id = e.pointerId;
      this.pointerMoved = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.pointer.id !== null && e.pointerId !== this.pointer.id && !this.pointer.down) {
        // Still allow hovering with the mouse even if another pointer was used.
      }
      const p = toVirtual(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointerMoved = true;
    });
    const endPointer = (e) => {
      if (this.pointer.id !== null && e.pointerId !== this.pointer.id) return;
      if (this.pointer.down) this._pendingPointerUp = true;
      this.pointer.down = false;
      this.pointer.id = null;
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('gamepadconnected', () => {
      this.gamepadConnected = true;
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.gamepadConnected = false;
    });
  }

  _pollGamepad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    let pads;
    try {
      pads = navigator.getGamepads();
    } catch {
      return [];
    }
    const out = [];
    for (const pad of pads) {
      if (!pad) continue;
      const actions = [];
      for (const [idx, names] of Object.entries(GAMEPAD_BUTTONS)) {
        const btn = pad.buttons[Number(idx)];
        if (btn && (btn.pressed || btn.value > 0.5)) for (const n of names) actions.push(n);
      }
      const ax0 = pad.axes[0] || 0;
      const ax1 = pad.axes[1] || 0;
      if (ax0 > 0.35) actions.push('throttle');
      if (ax0 < -0.35) actions.push('brake');
      if (ax0 > 0.7) actions.push('uiRight');
      if (ax0 < -0.7) actions.push('uiLeft');
      if (ax1 > 0.7) actions.push('uiDown');
      if (ax1 < -0.7) actions.push('uiUp');
      out.push(...actions);
    }
    return out;
  }

  _pressedGamepad() {
    // Buttons that should only fire on press (dpad and face buttons are handled
    // through the generic down-set diff, so this is a hook for future use).
    return GAMEPAD_EDGE_BUTTONS;
  }

  poll() {
    const next = new Set();
    for (const code of this.keys) {
      const names = KEY_ACTIONS[code];
      if (names) for (const n of names) next.add(n);
    }
    for (const n of this._pollGamepad()) next.add(n);

    const pendingPressed = this._pendingPressed;
    const pendingReleased = this._pendingReleased;
    this._pendingPressed = new Set();
    this._pendingReleased = new Set();
    this.pressed = new Set(pendingPressed);
    this.released = new Set(pendingReleased);
    for (const n of this.prevDown) if (!next.has(n)) this.released.add(n);
    for (const n of next) if (!this.prevDown.has(n)) this.pressed.add(n);
    this.down = next;
    this.prevDown = new Set(next);

    const pendingDown = this._pendingPointerDown;
    const pendingUp = this._pendingPointerUp;
    this._pendingPointerDown = false;
    this._pendingPointerUp = false;
    this.pointerPressed = pendingDown || (this.pointer.down && !this.prevPointerDown);
    this.pointerReleased = pendingUp || (!this.pointer.down && this.prevPointerDown);
    this.prevPointerDown = this.pointer.down;
  }

  endFrame() {
    this.pointerMoved = false;
    // Edges are recomputed each frame by poll(), so nothing else to do.
  }

  isDown(action) {
    return this.down.has(action);
  }

  wasPressed(action) {
    return this.pressed.has(action);
  }

  wasReleased(action) {
    return this.released.has(action);
  }

  wasPointerPressed() {
    return this.pointerPressed;
  }

  wasPointerReleased() {
    return this.pointerReleased;
  }
}
