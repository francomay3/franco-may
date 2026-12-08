export const WIDTH = 1920;
export const HEIGHT = 1080;
export const TILE = 120;
export const COLS = WIDTH / TILE; // 16
export const ROWS = HEIGHT / TILE; // 9
/** Two 4-bit pixels per byte. */
export const TILE_BYTES = (TILE * TILE) / 2;

/**
 * 16 colors = exactly 4 bits per pixel. Index 0 is white on purpose: a tile
 * that was never written is all zero bytes, which is a white tile.
 */
export const PALETTE = [
  '#FFFFFF',
  '#000000',
  '#808080',
  '#C0C0C0',
  '#800000',
  '#FF0000',
  '#808000',
  '#FFFF00',
  '#008000',
  '#00FF00',
  '#008080',
  '#00FFFF',
  '#000080',
  '#0000FF',
  '#800080',
  '#FF00FF',
];

/** Palette indices in the order MS Paint lays them out: two rows of eight. */
export const PALETTE_LAYOUT = [
  [1, 2, 4, 6, 8, 10, 12, 14],
  [0, 3, 5, 7, 9, 11, 13, 15],
];

export const PALETTE_RGB: [number, number, number][] = PALETTE.map(hex => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]);

export const tileId = (col: number, row: number) => `${col}_${row}`;

export function parseTileId(id: string): { col: number; row: number } | null {
  const m = /^(\d+)_(\d+)$/.exec(id);
  if (!m) {
    return null;
  }
  const col = Number(m[1]);
  const row = Number(m[2]);
  return col < COLS && row < ROWS ? { col, row } : null;
}

/** Which tile a canvas pixel is in, and its index inside that tile. */
export function locate(x: number, y: number) {
  const col = Math.floor(x / TILE);
  const row = Math.floor(y / TILE);
  return {
    col,
    row,
    index: (y - row * TILE) * TILE + (x - col * TILE),
  };
}

export function getNibble(bytes: Uint8Array, i: number) {
  const b = bytes[i >> 1];
  return i & 1 ? b & 0x0f : b >> 4;
}

export function setNibble(bytes: Uint8Array, i: number, color: number) {
  const b = bytes[i >> 1];
  bytes[i >> 1] = i & 1 ? (b & 0xf0) | color : (b & 0x0f) | (color << 4);
}

/** Copy a packed tile into the full-canvas index array (1 byte per pixel). */
export function unpackTile(
  bytes: Uint8Array,
  col: number,
  row: number,
  indices: Uint8Array
) {
  for (let ty = 0; ty < TILE; ty++) {
    const base = (row * TILE + ty) * WIDTH + col * TILE;
    for (let tx = 0; tx < TILE; tx++) {
      indices[base + tx] = getNibble(bytes, ty * TILE + tx);
    }
  }
}

/** Bresenham's line, inclusive of both endpoints. */
export function bresenham(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  plot: (x: number, y: number) => void
) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    plot(x, y);
    if (x === x1 && y === y1) {
      return;
    }
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

export type View = { x: number; y: number; z: number };

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 32;

export const clampZoom = (z: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Zoom so the point (cx, cy) in the viewport stays over the same pixel. */
export function zoomAt(view: View, cx: number, cy: number, newZoom: number) {
  const z = clampZoom(newZoom);
  const k = z / view.z;
  return { x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k, z };
}

/** The whole canvas, centred, as large as fits. */
export function fitView(width: number, height: number): View {
  const z = clampZoom(Math.min(width / WIDTH, height / HEIGHT) * 0.95);
  return { x: (width - WIDTH * z) / 2, y: (height - HEIGHT * z) / 2, z };
}
