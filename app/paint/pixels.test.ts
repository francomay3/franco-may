import {
  bresenham,
  COLS,
  getNibble,
  HEIGHT,
  locate,
  parseTileId,
  PALETTE,
  ROWS,
  setNibble,
  TILE,
  TILE_BYTES,
  unpackTile,
  WIDTH,
  zoomAt,
} from './pixels';

describe('palette', () => {
  it('has 16 colors with white first', () => {
    expect(PALETTE).toHaveLength(16);
    expect(PALETTE[0]).toBe('#FFFFFF');
  });
});

describe('nibbles', () => {
  it('round-trips every color at every parity', () => {
    const bytes = new Uint8Array(TILE_BYTES);
    for (let i = 0; i < 64; i++) {
      setNibble(bytes, i, i % 16);
    }
    for (let i = 0; i < 64; i++) {
      expect(getNibble(bytes, i)).toBe(i % 16);
    }
  });

  it('does not disturb the neighbouring pixel', () => {
    const bytes = new Uint8Array(2);
    setNibble(bytes, 0, 0xa);
    setNibble(bytes, 1, 0x5);
    setNibble(bytes, 0, 0x3);
    expect(getNibble(bytes, 1)).toBe(0x5);
  });
});

describe('tiles', () => {
  it('covers the canvas exactly', () => {
    expect(COLS * TILE).toBe(WIDTH);
    expect(ROWS * TILE).toBe(HEIGHT);
  });

  it('locates pixels', () => {
    expect(locate(0, 0)).toEqual({ col: 0, row: 0, index: 0 });
    expect(locate(121, 1)).toEqual({ col: 1, row: 0, index: TILE + 1 });
    expect(locate(WIDTH - 1, HEIGHT - 1)).toEqual({
      col: COLS - 1,
      row: ROWS - 1,
      index: TILE * TILE - 1,
    });
  });

  it('parses ids and rejects out-of-range ones', () => {
    expect(parseTileId('3_4')).toEqual({ col: 3, row: 4 });
    expect(parseTileId('16_0')).toBeNull();
    expect(parseTileId('x')).toBeNull();
  });

  it('unpacks a tile into the right place', () => {
    const bytes = new Uint8Array(TILE_BYTES);
    const { index } = locate(5, 7);
    setNibble(bytes, index, 9);
    const indices = new Uint8Array(WIDTH * HEIGHT);
    unpackTile(bytes, 2, 3, indices);
    expect(indices[(3 * TILE + 7) * WIDTH + 2 * TILE + 5]).toBe(9);
    expect(indices.reduce((a, b) => a + b, 0)).toBe(9);
  });
});

describe('bresenham', () => {
  const line = (a: number, b: number, c: number, d: number) => {
    const pts: [number, number][] = [];
    bresenham(a, b, c, d, (x, y) => pts.push([x, y]));
    return pts;
  };

  it('plots a single point', () => {
    expect(line(2, 2, 2, 2)).toEqual([[2, 2]]);
  });

  it('includes both endpoints and leaves no gaps', () => {
    for (const [a, b, c, d] of [
      [0, 0, 10, 3],
      [10, 3, 0, 0],
      [0, 0, 3, 10],
      [5, 5, -4, -9],
    ]) {
      const pts = line(a, b, c, d);
      expect(pts[0]).toEqual([a, b]);
      expect(pts[pts.length - 1]).toEqual([c, d]);
      for (let i = 1; i < pts.length; i++) {
        expect(Math.abs(pts[i][0] - pts[i - 1][0])).toBeLessThanOrEqual(1);
        expect(Math.abs(pts[i][1] - pts[i - 1][1])).toBeLessThanOrEqual(1);
      }
    }
  });

  it('draws a pure diagonal', () => {
    expect(line(0, 0, 3, 3)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });
});

describe('zoomAt', () => {
  it('keeps the point under the cursor fixed', () => {
    const view = { x: 40, y: -20, z: 2 };
    const cx = 300;
    const cy = 150;
    const before = [(cx - view.x) / view.z, (cy - view.y) / view.z];
    const next = zoomAt(view, cx, cy, 5);
    const after = [(cx - next.x) / next.z, (cy - next.y) / next.z];
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
  });

  it('clamps the zoom', () => {
    expect(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 1000).z).toBe(32);
  });
});
