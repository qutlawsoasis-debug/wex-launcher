/**
 * Real-content 3D book page-flip overlay engine.
 *
 * Instead of hiding text (`opacity: 0`) during a Three.js page turn, this
 * module snapshots the outgoing left/right `.book-col` DOM nodes (including
 * live input values & canvas bitmaps) right before a tab or chapter change,
 * and drives BOTH the outgoing clone AND the incoming live page in 3D lockstep
 * with Book3D's exact easing curve — so real text, stamps, search fields, and
 * skin previews physically stay printed ON the turning parchment page.
 */

interface FlipSnapshot {
  dir: 1 | -1;
  leftClone: HTMLElement;
  rightClone: HTMLElement;
  createdAt: number;
}

let activeOverlay: HTMLElement | null = null;
let snapshot: FlipSnapshot | null = null;
let layerEl: HTMLElement | null = null;
let shadeLeftEl: HTMLElement | null = null;
let shadeRightEl: HTMLElement | null = null;
let wasFlipping = false;

function cloneColumn(src: HTMLElement): HTMLElement {
  const clone = src.cloneNode(true) as HTMLElement;
  // Strip IDs & interactive semantics so duplicate clones never break a11y/focus
  clone.removeAttribute('id');
  clone.removeAttribute('role');
  clone.setAttribute('aria-hidden', 'true');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  clone.querySelectorAll('button, input, select, textarea, a').forEach((el) => {
    el.setAttribute('tabindex', '-1');
  });

  // Preserve live form values
  const srcInputs = src.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  const dstInputs = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  for (let i = 0; i < Math.min(srcInputs.length, dstInputs.length); i++) {
    dstInputs[i].value = srcInputs[i].value;
  }

  // Preserve canvas pixels (e.g. Wardrobe skin/cape pixel thumbnails)
  const srcCvs = src.querySelectorAll('canvas');
  const dstCvs = clone.querySelectorAll('canvas');
  for (let i = 0; i < Math.min(srcCvs.length, dstCvs.length); i++) {
    const s = srcCvs[i];
    const d = dstCvs[i];
    if (s.width > 0 && s.height > 0) {
      d.width = s.width;
      d.height = s.height;
      d.getContext('2d')?.drawImage(s, 0, 0);
    }
  }

  // Preserve scroll offset visually & keep original Svelte scope classes so gaps match 1:1
  clone.dataset.scrollTop = String(src.scrollTop || 0);
  clone.classList.add('book-flip-col');
  return clone;
}

export function setActiveBookOverlay(el: HTMLElement | null): void {
  activeOverlay = el;
  // If a cross-route flip just mounted a new .book-overlay (e.g. Builds -> Wardrobe), attach immediately!
  if (el && snapshot) {
    mountLayer(el, snapshot);
  }
}

export function clearBookOverlay(el: HTMLElement): void {
  if (activeOverlay === el) activeOverlay = null;
}

/** Captures the live left & right book pages right BEFORE a route/subtab switch. */
export function captureBookFlip(dir: 1 | -1 = 1): void {
  if (typeof document === 'undefined') return;
  if (document.documentElement.dataset.reduceMotion === 'true') return;
  const host = activeOverlay ?? document.querySelector<HTMLElement>('.book-overlay');
  if (!host) return;
  const cols = host.querySelectorAll<HTMLElement>('.book-col');
  if (cols.length < 2) return;

  const leftClone = cloneColumn(cols[0]);
  const rightClone = cloneColumn(cols[1]);
  leftClone.classList.add('flip-left');
  rightClone.classList.add('flip-right');

  snapshot = { dir, leftClone, rightClone, createdAt: performance.now() };
  mountLayer(host, snapshot);
}

function mountLayer(host: HTMLElement, snap: FlipSnapshot): void {
  if (layerEl) layerEl.remove();

  const layer = document.createElement('div');
  layer.className = 'book-flip-layer';
  layer.setAttribute('aria-hidden', 'true');

  const sL = document.createElement('div');
  sL.className = 'book-flip-shade shade-left';
  const sR = document.createElement('div');
  sR.className = 'book-flip-shade shade-right';

  layer.appendChild(sL);
  layer.appendChild(sR);
  layer.appendChild(snap.leftClone);
  layer.appendChild(snap.rightClone);
  host.appendChild(layer);

  // Restore scroll positions after nodes are inserted into DOM
  snap.leftClone.scrollTop = Number(snap.leftClone.dataset.scrollTop || 0);
  snap.rightClone.scrollTop = Number(snap.rightClone.dataset.scrollTop || 0);

  layerEl = layer;
  shadeLeftEl = sL;
  shadeRightEl = sR;
}

function clearFlipStyles(host: HTMLElement | null): void {
  if (layerEl) {
    layerEl.remove();
    layerEl = null;
    shadeLeftEl = null;
    shadeRightEl = null;
  }
  snapshot = null;
  if (!host) return;
  host.removeAttribute('data-flipping');
  const cols = host.querySelectorAll<HTMLElement>('.book-col');
  cols.forEach((col) => {
    col.style.transform = '';
    col.style.zIndex = '';
    col.style.visibility = '';
    col.style.background = '';
    col.style.borderRadius = '';
    col.style.boxShadow = '';
    col.style.filter = '';
  });
}

function easeCubicInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const LEAF_BG_LEFT = 'linear-gradient(to left, #caa974 0%, #eadab4 10%, #f4e8ca 72%, #e0cb9e 100%)';
const LEAF_BG_RIGHT = 'linear-gradient(to right, #caa974 0%, #eadab4 10%, #f4e8ca 72%, #e0cb9e 100%)';

/** Called every animation frame from bindBookOverlay in exact lockstep with Book3D.ts. */
export function updateBookFlipVisual(
  host: HTMLElement,
  flipping: boolean,
  flipDir: 1 | -1,
  flipProgress: number,
  wingDeg: number,
  perspPx: number
): void {
  if (!flipping) {
    if (wasFlipping || layerEl || snapshot) {
      // Allow a brief grace window if snapshot was just captured right before Book3D starts flipping
      if (snapshot && performance.now() - snapshot.createdAt < 90 && !wasFlipping) {
        return;
      }
      wasFlipping = false;
      clearFlipStyles(host);
    }
    return;
  }

  wasFlipping = true;
  if (!snapshot) return;
  if (!layerEl || !layerEl.isConnected) {
    mountLayer(host, snapshot);
  }
  if (!layerEl || !shadeLeftEl || !shadeRightEl) return;

  const cols = host.querySelectorAll<HTMLElement>('.book-col');
  if (cols.length < 2) return;
  const liveL = cols[0];
  const liveR = cols[1];
  const oldL = snapshot.leftClone;
  const oldR = snapshot.rightClone;

  host.setAttribute('data-flipping', 'true');
  const p = Math.max(900, Math.round(perspPx));
  const eased = easeCubicInOut(flipProgress);
  const w = wingDeg.toFixed(2);

  // Reset per-frame defaults
  oldL.style.display = 'flex';
  oldR.style.display = 'flex';
  liveL.style.visibility = 'visible';
  liveR.style.visibility = 'visible';
  oldL.style.filter = '';
  oldR.style.filter = '';
  liveL.style.filter = '';
  liveR.style.filter = '';
  oldL.style.boxShadow = '';
  oldR.style.boxShadow = '';
  liveL.style.boxShadow = '';
  liveR.style.boxShadow = '';

  if (flipDir === 1) {
    // FORWARD: right page lifts from right side, arcs over the spine, lands on the left side!
    if (eased <= 0.5) {
      const k = eased * 2; // 0 -> 1
      const deg = k * 90;
      const shade = 1 - k * 0.16;

      // Left resting side still shows OLD left page cleanly
      liveL.style.visibility = 'hidden';
      oldL.style.zIndex = '3';
      oldL.style.transformOrigin = 'right center';
      oldL.style.transform = `perspective(${p}px) rotateY(${w}deg)`;
      oldL.style.background = LEAF_BG_LEFT;

      // Right resting side ALREADY reveals NEW right page underneath a receding shadow
      liveR.style.zIndex = '1';
      liveR.style.transformOrigin = 'left center';
      liveR.style.transform = `perspective(${p}px) rotateY(-${w}deg)`;
      liveR.style.background = '';

      shadeLeftEl.style.opacity = '0';
      shadeRightEl.style.opacity = ((1 - k) * 0.34).toFixed(3);

      // Turning leaf: OLD right page physically lifting toward the camera!
      oldR.style.zIndex = '6';
      oldR.style.transformOrigin = 'left center';
      oldR.style.transform = `perspective(${p}px) rotateY(-${deg.toFixed(2)}deg)`;
      oldR.style.background = LEAF_BG_RIGHT;
      oldR.style.filter = `brightness(${shade.toFixed(3)})`;
      oldR.style.boxShadow = '10px 0 24px rgba(24, 12, 4, 0.28)';
    } else {
      const k = (eased - 0.5) * 2; // 0 -> 1
      const deg = (1 - k) * 90;
      const shade = 0.84 + k * 0.16;

      // Right side is now fully revealed & flat
      oldR.style.display = 'none';
      liveR.style.zIndex = '1';
      liveR.style.transformOrigin = 'left center';
      liveR.style.transform = `perspective(${p}px) rotateY(-${w}deg)`;
      liveR.style.background = '';

      // Left side still shows OLD left page until the turning leaf settles over it
      oldL.style.zIndex = '2';
      oldL.style.transformOrigin = 'right center';
      oldL.style.transform = `perspective(${p}px) rotateY(${w}deg)`;
      oldL.style.background = LEAF_BG_LEFT;

      shadeRightEl.style.opacity = '0';
      shadeLeftEl.style.opacity = (k * 0.22 * (1 - k * 0.85)).toFixed(3);

      // Turning leaf back: LIVE NEW left page swinging smoothly down onto the left stack!
      liveL.style.zIndex = '6';
      liveL.style.transformOrigin = 'right center';
      liveL.style.transform = `perspective(${p}px) rotateY(${deg.toFixed(2)}deg)`;
      liveL.style.background = LEAF_BG_LEFT;
      liveL.style.filter = `brightness(${shade.toFixed(3)})`;
      liveL.style.boxShadow = '-10px 0 24px rgba(24, 12, 4, 0.26)';
    }
  } else {
    // BACKWARD: left page lifts from left side, arcs over the spine, lands on the right side!
    if (eased <= 0.5) {
      const k = eased * 2;
      const deg = k * 90;
      const shade = 1 - k * 0.16;

      liveR.style.visibility = 'hidden';
      oldR.style.zIndex = '3';
      oldR.style.transformOrigin = 'left center';
      oldR.style.transform = `perspective(${p}px) rotateY(-${w}deg)`;
      oldR.style.background = LEAF_BG_RIGHT;

      liveL.style.zIndex = '1';
      liveL.style.transformOrigin = 'right center';
      liveL.style.transform = `perspective(${p}px) rotateY(${w}deg)`;
      liveL.style.background = '';

      shadeRightEl.style.opacity = '0';
      shadeLeftEl.style.opacity = ((1 - k) * 0.34).toFixed(3);

      oldL.style.zIndex = '6';
      oldL.style.transformOrigin = 'right center';
      oldL.style.transform = `perspective(${p}px) rotateY(${deg.toFixed(2)}deg)`;
      oldL.style.background = LEAF_BG_LEFT;
      oldL.style.filter = `brightness(${shade.toFixed(3)})`;
      oldL.style.boxShadow = '-10px 0 24px rgba(24, 12, 4, 0.28)';
    } else {
      const k = (eased - 0.5) * 2;
      const deg = (1 - k) * 90;
      const shade = 0.84 + k * 0.16;

      oldL.style.display = 'none';
      liveL.style.zIndex = '1';
      liveL.style.transformOrigin = 'right center';
      liveL.style.transform = `perspective(${p}px) rotateY(${w}deg)`;
      liveL.style.background = '';

      oldR.style.zIndex = '2';
      oldR.style.transformOrigin = 'left center';
      oldR.style.transform = `perspective(${p}px) rotateY(-${w}deg)`;
      oldR.style.background = LEAF_BG_RIGHT;

      shadeLeftEl.style.opacity = '0';
      shadeRightEl.style.opacity = (k * 0.22 * (1 - k * 0.85)).toFixed(3);

      liveR.style.zIndex = '6';
      liveR.style.transformOrigin = 'left center';
      liveR.style.transform = `perspective(${p}px) rotateY(-${deg.toFixed(2)}deg)`;
      liveR.style.background = LEAF_BG_RIGHT;
      liveR.style.filter = `brightness(${shade.toFixed(3)})`;
      liveR.style.boxShadow = '10px 0 24px rgba(24, 12, 4, 0.26)';
    }
  }
}
