import test from 'node:test';
import assert from 'node:assert/strict';
import { UI, Button, Slider, Toggle } from '../src/ui/widgets.js';
import { theme, setTheme, THEMES } from '../src/ui/theme.js';
import { grid, stack, row, center } from '../src/ui/layout.js';

function makeInput() {
  return {
    pointer: { x: -100, y: -100, down: false, type: 'mouse', id: 1 },
    pointerMoved: false,
    pressedActions: new Set(),
    pointerPressedFlag: false,
    pointerReleasedFlag: false,
    wasPointerPressed() {
      return this.pointerPressedFlag;
    },
    wasPointerReleased() {
      return this.pointerReleasedFlag;
    },
    wasPressed(a) {
      return this.pressedActions.has(a);
    },
    isDown() {
      return false;
    },
  };
}

function frame(ui, input, fn) {
  input.pointerPressedFlag = false;
  input.pointerReleasedFlag = false;
  input.pointerMoved = false;
  input.pressedActions = new Set();
  fn();
  ui.update(1 / 60);
}

test('mouse hover, press and release activates a button and plays UI sounds', () => {
  const input = makeInput();
  const sounds = [];
  const ui = new UI({ input, sound: (n) => sounds.push(n) });
  let clicks = 0;
  const button = new Button({ x: 10, y: 10, w: 120, h: 40, label: 'GO', onClick: () => clicks++ });
  ui.setWidgets([button]);
  assert.equal(ui.focus, button);

  frame(ui, input, () => {
    input.pointer.x = 50;
    input.pointer.y = 25;
    input.pointerMoved = true;
  });
  assert.equal(ui.hover, button);
  assert.ok(sounds.includes('uiHover'));

  frame(ui, input, () => {
    input.pointer.down = true;
    input.pointerPressedFlag = true;
  });
  assert.equal(ui.pressed, button);

  frame(ui, input, () => {
    input.pointer.down = false;
    input.pointerReleasedFlag = true;
  });
  assert.equal(clicks, 1);
  assert.ok(sounds.includes('uiClick'));
  // A pointer up with no matching press must not activate anything twice.
  frame(ui, input, () => {
    input.pointerReleasedFlag = true;
  });
  assert.equal(clicks, 1);
});

test('keyboard / gamepad focus navigation moves focus and accepts', () => {
  const input = makeInput();
  const ui = new UI({ input });
  const hits = [];
  const a = new Button({ x: 0, y: 0, w: 100, h: 40, label: 'A', onClick: () => hits.push('A') });
  const b = new Button({ x: 120, y: 0, w: 100, h: 40, label: 'B', onClick: () => hits.push('B') });
  ui.setWidgets([a, b]);
  assert.equal(ui.focus, a);
  frame(ui, input, () => input.pressedActions.add('uiRight'));
  assert.equal(ui.focus, b);
  frame(ui, input, () => input.pressedActions.add('uiAccept'));
  assert.deepEqual(hits, ['B']);
  frame(ui, input, () => input.pressedActions.add('uiLeft'));
  assert.equal(ui.focus, a);
  frame(ui, input, () => input.pressedActions.add('uiDown'));
  assert.equal(ui.focus, a, 'no widget below; focus stays');
});

test('disabled widgets are skipped by focus and cannot be activated', () => {
  const input = makeInput();
  const ui = new UI({ input });
  let clicks = 0;
  const disabled = new Button({ x: 0, y: 0, w: 100, h: 40, label: 'NO', disabled: true, onClick: () => clicks++ });
  const enabled = new Button({ x: 120, y: 0, w: 100, h: 40, label: 'YES', onClick: () => clicks++ });
  ui.setWidgets([disabled, enabled]);
  assert.equal(ui.focus, enabled);
  ui.focus = disabled;
  ui.update(1 / 60);
  assert.notEqual(ui.focus, disabled);
  disabled.activate(ui);
  assert.equal(clicks, 0);
});

test('back action calls the scene callback', () => {
  const input = makeInput();
  let backs = 0;
  const ui = new UI({ input, onBack: () => backs++ });
  ui.setWidgets([new Button({ x: 0, y: 0, w: 100, h: 40, label: 'X', onClick: () => {} })]);
  frame(ui, input, () => input.pressedActions.add('uiBack'));
  assert.equal(backs, 1);
});

test('slider drag, keyboard adjustment and toggle activation work', () => {
  const input = makeInput();
  const ui = new UI({ input });
  const values = [];
  const slider = new Slider({ x: 0, y: 0, w: 200, h: 58, label: 'V', value: 0.5, onChange: (v) => values.push(v) });
  let toggled = 0;
  const toggle = new Toggle({ x: 0, y: 80, w: 200, h: 46, label: 'T', value: false, onChange: () => toggled++ });
  ui.setWidgets([slider, toggle]);

  frame(ui, input, () => {
    input.pointer.x = 160;
    input.pointer.y = 45;
    input.pointerMoved = true;
  });
  assert.equal(ui.focus, slider);
  frame(ui, input, () => {
    input.pointer.down = true;
    input.pointerPressedFlag = true;
  });
  assert.ok(Math.abs(slider.value - 0.8) < 1e-9);
  frame(ui, input, () => {
    input.pointer.x = 40;
    input.pointer.down = true;
  });
  assert.ok(Math.abs(slider.value - 0.2) < 1e-9);
  frame(ui, input, () => {
    input.pointer.down = false;
    input.pointerReleasedFlag = true;
  });
  assert.ok(values.length >= 2);

  slider.value = 0.5;
  frame(ui, input, () => input.pressedActions.add('uiRight'));
  assert.ok(Math.abs(slider.value - 0.55) < 1e-9);
  frame(ui, input, () => input.pressedActions.add('uiDown'));
  assert.equal(ui.focus, toggle);
  frame(ui, input, () => input.pressedActions.add('uiAccept'));
  assert.equal(toggle.value, true);
  assert.equal(toggled, 1);
});

test('theming swaps token sets', () => {
  const original = theme;
  setTheme('contrast');
  assert.equal(theme.name, 'High Contrast');
  assert.notEqual(theme.colors.text, original.colors.text);
  setTheme('aetheria');
  assert.equal(theme, THEMES.aetheria);
});


test('layout helpers produce deterministic grid/stack/row geometry', () => {
  const cells = grid({ x: 0, y: 0, w: 210, h: 90, cols: 3, rows: 2, gapX: 10, gapY: 10 });
  assert.equal(cells.length, 6);
  assert.deepEqual(cells[0], { x: 0, y: 0, w: 63.333333333333336, h: 40, row: 0, col: 0 });
  assert.ok(cells[3].y > cells[0].y && cells[3].col === 0 && cells[3].row === 1);
  assert.equal(cells[2].x, cells[0].x + 2 * (cells[0].w + 10));
  const column = stack({ x: 5, y: 5, w: 100, heights: [20, 30], gap: 4 });
  assert.deepEqual(column, [{ x: 5, y: 5, w: 100, h: 20 }, { x: 5, y: 29, w: 100, h: 30 }]);
  const horizontal = row({ x: 0, y: 0, w: 220, h: 30, count: 3, gap: 10 });
  assert.equal(horizontal.length, 3);
  assert.ok(Math.abs(horizontal[0].w - 200 / 3) < 1e-9);
  assert.deepEqual(center({ x: 0, y: 0, w: 1280, h: 720 }, 400, 200), { x: 440, y: 260, w: 400, h: 200 });
});
