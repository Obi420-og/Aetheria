// Aetheria — tiny deterministic layout helpers for the custom UI.
//
// The game uses a 1280×720 virtual design surface; screens position widgets
// with these helpers. Because everything is laid out in virtual pixels (then
// scaled uniformly to the window), layout never depends on DOM measurement.

/** Row-major grid of cells inside a rectangle. */
export function grid({ x, y, w, h, cols, rows, gapX = 0, gapY = 0 }) {
  const cellW = (w - gapX * (cols - 1)) / cols;
  const cellH = (h - gapY * (rows - 1)) / rows;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({
        x: x + c * (cellW + gapX),
        y: y + r * (cellH + gapY),
        w: cellW,
        h: cellH,
        row: r,
        col: c,
      });
    }
  }
  return cells;
}

/** Vertical stack of rectangles with fixed heights and gaps. */
export function stack({ x, y, w, heights, gap = 0 }) {
  const rects = [];
  let cursor = y;
  for (const h of heights) {
    rects.push({ x, y: cursor, w, h });
    cursor += h + gap;
  }
  return rects;
}

/** Horizontal row of equal-width rectangles. */
export function row({ x, y, w, h, count, gap = 0 }) {
  const width = (w - gap * (count - 1)) / count;
  const rects = [];
  for (let i = 0; i < count; i++) rects.push({ x: x + i * (width + gap), y, w: width, h });
  return rects;
}

/** Center a rectangle of `w × h` inside `rect` (or the 1280×720 surface). */
export function center(rect, w, h) {
  const parent = rect || { x: 0, y: 0, w: 1280, h: 720 };
  return {
    x: parent.x + (parent.w - w) / 2,
    y: parent.y + (parent.h - h) / 2,
    w,
    h,
  };
}
