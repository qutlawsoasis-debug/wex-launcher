/**
 * Zero-allocation bridge between Three.js Book3D and the ink-on-parchment HTML
 * overlay resting on the open pages, plus manual page-flip triggers.
 */
export interface BookSink {
  (
    leftPx: number,
    topPx: number,
    widthPx: number,
    heightPx: number,
    rotYDeg: number,
    opacity: number,
    interactive: boolean,
    perspPx: number
  ): void;
}

export const BOOK_DESIGN_W = 760;
export const BOOK_DESIGN_H = 478;

let activeSink: BookSink | null = null;
let lastArgs: Parameters<BookSink> | null = null;
let flipListener: ((dir: 1 | -1) => void) | null = null;

export function registerBookSink(sink: BookSink): () => void {
  activeSink = sink;
  if (lastArgs) sink(...lastArgs);
  return () => {
    if (activeSink === sink) activeSink = null;
  };
}

export function getBookSink(): BookSink | null {
  return (...args: Parameters<BookSink>) => {
    lastArgs = args;
    activeSink?.(...args);
  };
}

export function registerBookFlip(fn: (dir: 1 | -1) => void): () => void {
  flipListener = fn;
  return () => {
    if (flipListener === fn) flipListener = null;
  };
}

export function triggerPageFlip(dir: 1 | -1 = 1): void {
  flipListener?.(dir);
}

/** Svelte action: aligns a 760x478 ink-on-parchment overlay directly onto the open 3D book pages. */
export function bindBookOverlay(node: HTMLElement) {
  const stop = registerBookSink((cx, cy, wPx, hPx, rotYDeg, opacity, interactive, perspPx) => {
    if (wPx < 20 || hPx < 20) {
      node.style.opacity = '0';
      node.style.pointerEvents = 'none';
      return;
    }
    const sx = wPx / BOOK_DESIGN_W;
    const sy = hPx / BOOK_DESIGN_H;
    node.style.transform = `translate3d(${(cx - BOOK_DESIGN_W / 2).toFixed(1)}px, ${(cy - BOOK_DESIGN_H / 2).toFixed(1)}px, 0) perspective(${Math.round(perspPx)}px) rotateY(${rotYDeg.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    node.style.opacity = opacity.toFixed(3);
    node.style.pointerEvents = interactive ? 'auto' : 'none';
  });
  return { destroy: stop };
}
