import {
  Bytes,
  collection,
  doc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import { db } from '@/app/hackertube/firebase';
import {
  HEIGHT,
  locate,
  parseTileId,
  setNibble,
  tileId,
  TILE,
  TILE_BYTES,
  unpackTile,
  WIDTH,
} from './pixels';

/** How often painted pixels are sent. Adapts upward if a flush is slower. */
const FLUSH_MS = 100;

type TilePixels = Map<number, number>; // index inside the tile -> color
type Pending = Map<string, TilePixels>;

export type SyncStatus = 'loading' | 'live' | 'error';

/**
 * The shared canvas. `indices` holds one palette index per pixel and is what
 * the screen is drawn from.
 *
 * A stroke changes `indices` at once and queues the pixels in `pending`.
 * Every FLUSH_MS the queue is sent, one Firestore transaction per touched
 * tile. A transaction reads the tile's current bytes, sets our pixels and
 * writes it back, so concurrent painters never overwrite each other's pixels
 * and Firestore orders writes to a tile as they arrive.
 *
 * When a tile arrives from the server, our own queued and in-flight pixels
 * are put back on top of it so a stroke never flickers.
 */
export class PaintSync {
  readonly indices = new Uint8Array(WIDTH * HEIGHT);
  private pending: Pending = new Map();
  private inflight: Pending = new Map();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing = false;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private onTile: (col: number, row: number) => void,
    private onStatus: (status: SyncStatus) => void
  ) {}

  start() {
    this.unsubscribe = onSnapshot(
      collection(db, 'paint_tiles'),
      snap => {
        for (const change of snap.docChanges()) {
          const pos = parseTileId(change.doc.id);
          if (!pos || change.type === 'removed') {
            continue;
          }
          const px = change.doc.get('px');
          if (!(px instanceof Bytes)) {
            continue;
          }
          const bytes = px.toUint8Array();
          if (bytes.length !== TILE_BYTES) {
            continue;
          }
          unpackTile(bytes, pos.col, pos.row, this.indices);
          this.overlay(tileId(pos.col, pos.row), pos.col, pos.row);
          this.onTile(pos.col, pos.row);
        }
        this.onStatus('live');
      },
      () => this.onStatus('error')
    );
  }

  stop() {
    this.unsubscribe?.();
    if (this.timer) {
      clearTimeout(this.timer);
    }
  }

  paint(x: number, y: number, color: number) {
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) {
      return false;
    }
    if (this.indices[y * WIDTH + x] === color) {
      return false;
    }
    this.indices[y * WIDTH + x] = color;
    const { col, row, index } = locate(x, y);
    const id = tileId(col, row);
    let tile = this.pending.get(id);
    if (!tile) {
      tile = new Map();
      this.pending.set(id, tile);
    }
    tile.set(index, color);
    this.schedule();
    return true;
  }

  private overlay(id: string, col: number, row: number) {
    for (const source of [this.inflight, this.pending]) {
      source.get(id)?.forEach((color, index) => {
        const x = col * TILE + (index % TILE);
        const y = row * TILE + Math.floor(index / TILE);
        this.indices[y * WIDTH + x] = color;
      });
    }
  }

  private schedule() {
    if (this.timer || this.flushing) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, FLUSH_MS);
  }

  private async flush() {
    if (this.flushing || this.pending.size === 0) {
      return;
    }
    this.flushing = true;
    this.inflight = this.pending;
    this.pending = new Map();
    const batch = this.inflight;
    const failed: Pending = new Map();

    await Promise.all(
      [...batch].map(async ([id, pixels]) => {
        try {
          await runTransaction(db, async tx => {
            const ref = doc(db, 'paint_tiles', id);
            const snap = await tx.get(ref);
            const current = snap.get('px');
            const bytes =
              current instanceof Bytes
                ? current.toUint8Array().slice()
                : new Uint8Array(TILE_BYTES);
            pixels.forEach((color, index) => setNibble(bytes, index, color));
            const v = (snap.get('v') as number | undefined) ?? 0;
            tx.set(ref, { px: Bytes.fromUint8Array(bytes), v: v + 1 });
          });
        } catch (error) {
          console.error('paint: tile write failed', id, error);
          failed.set(id, pixels);
        }
      })
    );

    // Pixels that could not be sent go back in the queue, under anything
    // painted over them meanwhile.
    failed.forEach((pixels, id) => {
      const tile = this.pending.get(id) ?? new Map();
      pixels.forEach((color, index) => {
        if (!tile.has(index)) {
          tile.set(index, color);
        }
      });
      this.pending.set(id, tile);
    });
    if (failed.size > 0) {
      this.onStatus('error');
    }
    this.inflight = new Map();
    this.flushing = false;
    if (this.pending.size > 0) {
      this.schedule();
    }
  }
}
