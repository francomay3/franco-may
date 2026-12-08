'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  bresenham,
  fitView,
  HEIGHT,
  PALETTE,
  PALETTE_LAYOUT,
  PALETTE_RGB,
  TILE,
  View,
  WIDTH,
  zoomAt,
} from './pixels';
import { PaintSync, SyncStatus } from './sync';
import styles from './paint.module.css';

type Tool = 'pencil' | 'pan';

const STATUS_TEXT: Record<SyncStatus, string> = {
  loading: 'Loading canvas…',
  live: 'Live',
  error: 'Connection problem, retrying',
};

export function Paint() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const syncRef = useRef<PaintSync | null>(null);

  const [tool, setTool] = useState<Tool>('pencil');
  const [primary, setPrimary] = useState(1);
  const [secondary, setSecondary] = useState(0);
  const [view, setViewState] = useState<View>({ x: 0, y: 0, z: 1 });
  const [status, setStatus] = useState<SyncStatus>('loading');
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [panning, setPanning] = useState(false);

  // The latest values for the native event handlers, which are attached once.
  const viewRef = useRef(view);
  const toolRef = useRef(tool);
  const colors = useRef({ primary, secondary });
  toolRef.current = tool;
  colors.current = { primary, secondary };

  const setView = useCallback((next: View) => {
    viewRef.current = next;
    setViewState(next);
  }, []);

  const size = () => {
    const rect = workspaceRef.current?.getBoundingClientRect();
    return { w: rect?.width ?? 0, h: rect?.height ?? 0 };
  };

  const zoomBy = useCallback(
    (factor: number, cx?: number, cy?: number) => {
      const { w, h } = size();
      setView(
        zoomAt(
          viewRef.current,
          cx ?? w / 2,
          cy ?? h / 2,
          viewRef.current.z * factor
        )
      );
    },
    [setView]
  );

  const fit = useCallback(() => {
    const { w, h } = size();
    setView(fitView(w, h));
  }, [setView]);

  // Canvas, sync and the first view.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const tile = ctx.createImageData(TILE, TILE);

    const sync = new PaintSync((col, row) => {
      const { indices } = sync;
      for (let ty = 0; ty < TILE; ty++) {
        const base = (row * TILE + ty) * WIDTH + col * TILE;
        for (let tx = 0; tx < TILE; tx++) {
          const [r, g, b] = PALETTE_RGB[indices[base + tx]];
          const o = (ty * TILE + tx) * 4;
          tile.data[o] = r;
          tile.data[o + 1] = g;
          tile.data[o + 2] = b;
          tile.data[o + 3] = 255;
        }
      }
      ctx.putImageData(tile, col * TILE, row * TILE);
    }, setStatus);
    syncRef.current = sync;
    sync.start();
    fit();
    return () => {
      sync.stop();
      syncRef.current = null;
    };
  }, [fit]);

  // Pointer, wheel and pinch input.
  useEffect(() => {
    const el = workspaceRef.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!el || !ctx) {
      return;
    }

    const pointers = new Map<number, { x: number; y: number }>();
    let mode: 'none' | 'draw' | 'pan' | 'pinch' = 'none';
    let color = 0;
    let last: [number, number] | null = null;
    let pinch = { dist: 0, cx: 0, cy: 0 };

    const local = (e: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const toPixel = (e: { clientX: number; clientY: number }) => {
      const p = local(e);
      const v = viewRef.current;
      return [Math.floor((p.x - v.x) / v.z), Math.floor((p.y - v.y) / v.z)] as [
        number,
        number,
      ];
    };
    const plot = (x: number, y: number) => {
      if (syncRef.current?.paint(x, y, color)) {
        ctx.fillStyle = PALETTE[color];
        ctx.fillRect(x, y, 1, 1);
      }
    };
    const measure = () => {
      const [a, b] = [...pointers.values()];
      return {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
    };
    const endMode = () => {
      mode = 'none';
      last = null;
      setPanning(false);
    };

    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 2) {
        mode = 'pinch';
        pinch = measure();
        setPanning(true);
        return;
      }
      if (pointers.size > 2) {
        return;
      }
      if (e.button === 1 || toolRef.current === 'pan') {
        e.preventDefault();
        mode = 'pan';
        setPanning(true);
      } else if (e.button === 0 || e.button === 2) {
        mode = 'draw';
        color =
          e.button === 2 ? colors.current.secondary : colors.current.primary;
        const [x, y] = toPixel(e);
        last = [x, y];
        plot(x, y);
      }
    };

    const move = (e: PointerEvent) => {
      const [px, py] = toPixel(e);
      setCursor(
        px >= 0 && py >= 0 && px < WIDTH && py < HEIGHT ? [px, py] : null
      );
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        return;
      }
      const now = local(e);
      pointers.set(e.pointerId, now);

      if (mode === 'pinch' && pointers.size >= 2) {
        const m = measure();
        const v = viewRef.current;
        const zoomed = zoomAt(
          v,
          pinch.cx,
          pinch.cy,
          v.z * (m.dist / pinch.dist)
        );
        setView({
          ...zoomed,
          x: zoomed.x + (m.cx - pinch.cx),
          y: zoomed.y + (m.cy - pinch.cy),
        });
        pinch = m;
      } else if (mode === 'pan') {
        const v = viewRef.current;
        setView({ ...v, x: v.x + now.x - prev.x, y: v.y + now.y - prev.y });
      } else if (mode === 'draw' && last) {
        const events = e.getCoalescedEvents?.() ?? [];
        for (const ev of events.length ? events : [e]) {
          const [x, y] = toPixel(ev);
          bresenham(last[0], last[1], x, y, plot);
          last = [x, y];
        }
      }
    };

    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (mode === 'pinch' && pointers.size < 2) {
        endMode();
      } else if (pointers.size === 0) {
        endMode();
      }
    };

    const leave = () => setCursor(null);

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { x, y } = local(e);
      // A trackpad pinch arrives as a wheel with ctrlKey and small deltas.
      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
          ? 1.25
          : 1 / 1.25;
      const v = viewRef.current;
      setView(zoomAt(v, x, y, v.z * factor));
    };

    const noMenu = (e: Event) => e.preventDefault();

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', noMenu);
    };
  }, [setView]);

  const pick = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    if (e.type === 'contextmenu') {
      setSecondary(index);
    } else {
      setPrimary(index);
    }
  };

  return (
    <div className={styles.window}>
      <div className={styles.titlebar}>untitled - Paint</div>
      <div className={styles.body}>
        <div className={styles.toolbox}>
          <div className={styles.tools}>
            <button
              type="button"
              className={styles.tool}
              aria-pressed={tool === 'pencil'}
              title="Pencil"
              aria-label="Pencil"
              onClick={() => setTool('pencil')}
            >
              <span className={styles.pencilIcon} />
            </button>
            <button
              type="button"
              className={styles.tool}
              aria-pressed={tool === 'pan'}
              title="Pan (or hold the middle mouse button)"
              aria-label="Pan"
              onClick={() => setTool('pan')}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                shapeRendering="crispEdges"
              >
                <path
                  d="M6 2h1v6h1V1h1v7h1V2h1v6h1V4h1v6l-1 3H7L4 9l1-1 1 1z"
                  fill="#fff"
                  stroke="#000"
                  strokeWidth="1"
                />
              </svg>
            </button>
          </div>
          <div className={styles.zoomBox}>
            <button
              type="button"
              className={styles.zoomButton}
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => zoomBy(2)}
            >
              +
            </button>
            <button
              type="button"
              className={styles.zoomButton}
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => zoomBy(0.5)}
            >
              −
            </button>
            <button
              type="button"
              className={styles.zoomButton}
              style={{ gridColumn: 'span 2', width: 50, fontSize: 11 }}
              title="Fit canvas to window"
              onClick={fit}
            >
              Fit
            </button>
          </div>
        </div>

        <div
          ref={workspaceRef}
          className={`${styles.workspace} ${styles.sunken}`}
          data-tool={tool}
          data-panning={panning}
        >
          <div
            className={styles.stage}
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
            }}
          >
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              width={WIDTH}
              height={HEIGHT}
            />
          </div>
        </div>
      </div>

      <div className={styles.colorbar}>
        <div className={styles.current} title="Primary / secondary color">
          <div
            className={styles.currentSecondary}
            style={{ background: PALETTE[secondary] }}
          />
          <div
            className={styles.currentPrimary}
            style={{ background: PALETTE[primary] }}
          />
        </div>
        <div className={styles.palette}>
          {PALETTE_LAYOUT.flat().map(index => (
            <button
              type="button"
              key={index}
              className={styles.swatch}
              style={{ background: PALETTE[index] }}
              title={PALETTE[index]}
              aria-label={PALETTE[index]}
              onClick={e => pick(index, e)}
              onContextMenu={e => pick(index, e)}
            />
          ))}
        </div>
      </div>

      <div className={styles.statusbar}>
        <div className={`${styles.field} ${styles.fieldGrow} ${styles.sunken}`}>
          {STATUS_TEXT[status]}
        </div>
        <div
          className={`${styles.field} ${styles.sunken}`}
          style={{ width: 90 }}
        >
          {cursor ? `${cursor[0]}, ${cursor[1]}` : ''}
        </div>
        <div
          className={`${styles.field} ${styles.sunken}`}
          style={{ width: 60 }}
        >
          {Math.round(view.z * 100)}%
        </div>
      </div>
    </div>
  );
}
