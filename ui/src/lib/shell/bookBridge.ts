import { playPageFlip } from './bookAudio';

/**
 * Zero-allocation bridge between Three.js Book3D and the ink-on-parchment HTML
 * overlay resting on the open pages, plus manual page-flip triggers.
 *
 * Uses a 1040 x 654 supersampled design coordinate space (exact 1.59 aspect
 * matching SPREAD_W / SPREAD_H = 1.24 / 0.78) so text stays razor-sharp at
 * 1080p, 1440p, and 720p — and omits perspective/rotateY when flat so
 * Chromium uses crisp 2D subpixel font rendering.
 */
export interface BookSink {
  (
    leftPx: number,
    topPx: number,
    widthPx: number,
    heightPx: number,
    rotYDeg: number,
    wingDeg: number,
    opacity: number,
    interactive: boolean,
    perspPx: number
  ): void;
}

export const BOOK_DESIGN_W = 1040;
export const BOOK_DESIGN_H = 654;

let activeSink: BookSink | null = null;
let lastArgs: Parameters<BookSink> | null = null;
let flipListener: ((dir: 1 | -1) => void) | null = null;

const dispatchSink: BookSink = (a, b, c, d, e, f, g, h, i) => {
  lastArgs = [a, b, c, d, e, f, g, h, i];
  activeSink?.(a, b, c, d, e, f, g, h, i);
};

export function registerBookSink(sink: BookSink): () => void {
  activeSink = sink;
  if (lastArgs) sink(...lastArgs);
  return () => {
    if (activeSink === sink) activeSink = null;
  };
}

export function getBookSink(): BookSink {
  return dispatchSink;
}

export function registerBookFlip(fn: (dir: 1 | -1) => void): () => void {
  flipListener = fn;
  return () => {
    if (flipListener === fn) flipListener = null;
  };
}

export function triggerPageFlip(dir: 1 | -1 = 1): void {
  flipListener?.(dir);
  playPageFlip(dir);
}

/** Svelte action: aligns a crisp 1040x654 manuscript overlay directly onto the open 3D book pages. */
export function bindBookOverlay(node: HTMLElement) {
  const stop = registerBookSink((cx, cy, wPx, hPx, rotYDeg, wingDeg, opacity, interactive, perspPx) => {
    if (wPx < 20 || hPx < 20) {
      node.style.opacity = '0';
      node.style.pointerEvents = 'none';
      return;
    }
    const s = Math.min(wPx / BOOK_DESIGN_W, hPx / BOOK_DESIGN_H);
    const tx = (cx - BOOK_DESIGN_W / 2).toFixed(1);
    const ty = (cy - BOOK_DESIGN_H / 2).toFixed(1);
    const rot = Math.abs(rotYDeg) > 0.2 ? ` perspective(${Math.round(perspPx)}px) rotateY(${rotYDeg.toFixed(2)}deg)` : '';
    node.style.transform = `translate3d(${tx}px, ${ty}px, 0)${rot} scale(${s.toFixed(4)})`;
    node.style.setProperty('--wing-deg', `${wingDeg.toFixed(2)}deg`);
    node.style.setProperty('--book-persp', `${Math.round(perspPx)}px`);
    node.style.opacity = opacity.toFixed(3);
    node.style.pointerEvents = interactive ? 'auto' : 'none';
  });
  return { destroy: stop };
}
