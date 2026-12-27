import { playPageFlip } from './bookAudio';
import {
  setActiveBookOverlay,
  clearBookOverlay,
  captureBookFlip,
  updateBookFlipVisual,
} from './bookFlipOverlay';

/**
 * Zero-allocation bridge between Three.js Book3D (hovering right above the real
 * vanilla Enchanting Table) and the ink-on-parchment HTML overlay resting on
 * the open pages, plus a hotspot sink for clicking the closed spinning book on Home.
 */
export interface BookSink {
  (
    leftPx: number,
    topPx: number,
    widthPx: number,
    heightPx: number,
    rotYDeg: number,
    rotXDeg: number,
    wingDeg: number,
    flipping: boolean,
    flipDir: 1 | -1,
    flipProgress: number,
    opacity: number,
    interactive: boolean,
    perspPx: number
  ): void;
}

export interface ClosedBookHotspot {
  leftPx: number;
  topPx: number;
  sizePx: number;
  visible: boolean;
}

export const BOOK_DESIGN_W = 1040;
export const BOOK_DESIGN_H = 654;

let activeSink: BookSink | null = null;
let lastArgs: Parameters<BookSink> | null = null;
let hotspotListener: ((h: ClosedBookHotspot) => void) | null = null;
let lastHotspot: ClosedBookHotspot = { leftPx: 0, topPx: 0, sizePx: 0, visible: false };
let flipListener: ((dir: 1 | -1) => void) | null = null;

const dispatchSink: BookSink = (a, b, c, d, e, f, g, h, i, j, k, l, m) => {
  lastArgs = [a, b, c, d, e, f, g, h, i, j, k, l, m];
  activeSink?.(a, b, c, d, e, f, g, h, i, j, k, l, m);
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

export function registerClosedBookHotspot(fn: (h: ClosedBookHotspot) => void): () => void {
  hotspotListener = fn;
  fn(lastHotspot);
  return () => {
    if (hotspotListener === fn) hotspotListener = null;
  };
}

export function emitClosedBookHotspot(h: ClosedBookHotspot): void {
  lastHotspot = h;
  hotspotListener?.(h);
}

export function registerBookFlip(fn: (dir: 1 | -1) => void): () => void {
  flipListener = fn;
  return () => {
    if (flipListener === fn) flipListener = null;
  };
}

export { captureBookFlip };

export function triggerPageFlip(dir: 1 | -1 = 1): void {
  flipListener?.(dir);
  playPageFlip(dir);
}

/** Svelte action: aligns a crisp 1040x654 manuscript overlay directly onto the open 3D book pages. */
export function bindBookOverlay(node: HTMLElement) {
  setActiveBookOverlay(node);
  const stop = registerBookSink(
    (cx, cy, wPx, hPx, rotYDeg, rotXDeg, wingDeg, flipping, flipDir, flipProgress, opacity, interactive, perspPx) => {
      if (wPx < 20 || hPx < 20) {
        node.style.opacity = '0';
        node.style.pointerEvents = 'none';
        updateBookFlipVisual(node, false, 1, 0, 0, perspPx);
        return;
      }
      const s = Math.min(wPx / BOOK_DESIGN_W, hPx / BOOK_DESIGN_H);
      const tx = (cx - BOOK_DESIGN_W / 2).toFixed(1);
      const ty = (cy - BOOK_DESIGN_H / 2).toFixed(1);
      // Scale focal length into unscaled 1040x654 overlay space so rotateX/rotateY foreshorten identically to Three.js!
      const pUnscaled = Math.round(perspPx / Math.max(0.25, s));
      const rotParts: string[] = [];
      if (Math.abs(rotYDeg) > 0.2) rotParts.push(`rotateY(${rotYDeg.toFixed(2)}deg)`);
      if (Math.abs(rotXDeg) > 0.2) rotParts.push(`rotateX(${rotXDeg.toFixed(2)}deg)`);
      const rot = rotParts.length ? ` perspective(${pUnscaled}px) ${rotParts.join(' ')}` : '';
      node.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${s.toFixed(4)})${rot}`;
      node.style.setProperty('--wing-deg', `${wingDeg.toFixed(2)}deg`);
      node.style.setProperty('--book-persp', `${pUnscaled}px`);
      node.style.opacity = opacity.toFixed(3);
      node.style.pointerEvents = interactive ? 'auto' : 'none';
      updateBookFlipVisual(node, flipping, flipDir, flipProgress, wingDeg, pUnscaled);
    }
  );
  return {
    destroy() {
      stop();
      clearBookOverlay(node);
    },
  };
}
