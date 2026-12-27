/**
 * Real-content single-leaf 3D book page-flip engine.
 *
 * Renders the turning parchment leaf as a SINGLE spine-hinged 520x654 sheet
 * aligned pixel-for-pixel with the real 3D book's resting pages (Book3D's
 * redundant WebGL flipGroup is hidden while this sheet sweeps across).
 *
 * Uses generous perspective(3600px) so the outer edge lifts gracefully with
 * authentic 3D depth instead of ballooning past the book cover edges.
 */

interface FlipSnapshot {
  dir: 1 | -1;
  oldLeftSheet: HTMLElement;
  oldRightSheet: HTMLElement;
  newLeftSheet: HTMLElement | null;
  newRightSheet: HTMLElement | null;
  createdAt: number;
}

let activeOverlay: HTMLElement | null = null;
let snapshot: FlipSnapshot | null = null;
let layerEl: HTMLElement | null = null;
let shadeLeftEl: HTMLElement | null = null;
let shadeRightEl: HTMLElement | null = null;
let wasFlipping = false;

function cloneColContent(src: HTMLElement): HTMLElement {
  const clone = src.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.removeAttribute('role');
  clone.setAttribute('aria-hidden', 'true');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  clone.querySelectorAll('button, input, select, textarea, a').forEach((el) => {
    el.setAttribute('tabindex', '-1');
  });

  // Preserve live form values
  const srcInputs = src.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input, textarea, select'
  );
  const dstInputs = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input, textarea, select'
  );
  for (let i = 0; i < Math.min(srcInputs.length, dstInputs.length); i++) {
    dstInputs[i].value = srcInputs[i].value;
  }

  // Preserve canvas pixels (e.g. Wardrobe skin/cape thumbnails)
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

  clone.dataset.scrollTop = String(src.scrollTop || 0);
  clone.style.visibility = '';
  clone.style.opacity = '';
  clone.classList.add('book-flip-inner');
  return clone;
}

/** Wraps a cloned `.book-col` inside an exact 520x654 spine-hinged parchment sheet. */
function makePageSheet(side: 'left' | 'right', colSrc: HTMLElement): HTMLElement {
  const sheet = document.createElement('div');
  sheet.className = `book-flip-sheet sheet-${side}`;
  sheet.setAttribute('aria-hidden', 'true');

  const inner = cloneColContent(colSrc);
  sheet.appendChild(inner);
  sheet.dataset.innerScrollTop = inner.dataset.scrollTop || '0';
  return sheet;
}

function restoreInnerScroll(sheet: HTMLElement | null) {
  if (!sheet) return;
  const inner = sheet.querySelector<HTMLElement>('.book-flip-inner');
  if (inner) inner.scrollTop = Number(sheet.dataset.innerScrollTop || 0);
}

export function setActiveBookOverlay(el: HTMLElement | null): void {
  activeOverlay = el;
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
  const cols = host.querySelectorAll<HTMLElement>('.book-spread .book-col');
  if (cols.length < 2) return;

  // Clean up any previous in-flight flip layer before snapshotting fresh live columns
  if (layerEl) {
    layerEl.remove();
    layerEl = null;
    shadeLeftEl = null;
    shadeRightEl = null;
  }
  host.removeAttribute('data-flipping');
  cols.forEach((col) => {
    col.style.visibility = '';
  });

  const oldLeftSheet = makePageSheet('left', cols[0]);
  const oldRightSheet = makePageSheet('right', cols[1]);

  snapshot = {
    dir,
    oldLeftSheet,
    oldRightSheet,
    newLeftSheet: null,
    newRightSheet: null,
    createdAt: performance.now(),
  };
  wasFlipping = false;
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
  layer.appendChild(snap.oldLeftSheet);
  layer.appendChild(snap.oldRightSheet);
  if (snap.newLeftSheet) layer.appendChild(snap.newLeftSheet);
  if (snap.newRightSheet) layer.appendChild(snap.newRightSheet);
  host.appendChild(layer);

  restoreInnerScroll(snap.oldLeftSheet);
  restoreInnerScroll(snap.oldRightSheet);
  restoreInnerScroll(snap.newLeftSheet);
  restoreInnerScroll(snap.newRightSheet);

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
  const cols = host.querySelectorAll<HTMLElement>('.book-spread .book-col');
  cols.forEach((col) => {
    col.style.visibility = '';
  });
}

function easeCubicInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Called every animation frame from bindBookOverlay in lockstep with Book3D.ts. */
export function updateBookFlipVisual(
  host: HTMLElement,
  flipping: boolean,
  flipDir: 1 | -1,
  flipProgress: number,
  wingDeg: number,
  _perspPx: number
): void {
  if (!flipping) {
    if (wasFlipping || layerEl || snapshot) {
      if (snapshot && performance.now() - snapshot.createdAt < 100 && !wasFlipping) {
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

  const cols = host.querySelectorAll<HTMLElement>('.book-spread .book-col');
  if (cols.length < 2) return;
  const liveL = cols[0];
  const liveR = cols[1];

  // Wait until Svelte has flushed the incoming route/tab (>= 0.04), well before the 0.50 midpoint!
  if ((!snapshot.newLeftSheet || !snapshot.newRightSheet) && flipProgress >= 0.04) {
    // Temporarily clear visibility on live columns so we never clone style="visibility: hidden"
    // onto the incoming page sheet (which produced a blank turning/resting leaf!).
    const prevVisL = liveL.style.visibility;
    const prevVisR = liveR.style.visibility;
    liveL.style.visibility = '';
    liveR.style.visibility = '';
    snapshot.newLeftSheet = makePageSheet('left', liveL);
    snapshot.newRightSheet = makePageSheet('right', liveR);
    liveL.style.visibility = prevVisL;
    liveR.style.visibility = prevVisR;
    snapshot.newLeftSheet.style.display = 'none';
    snapshot.newRightSheet.style.display = 'none';
    layerEl.appendChild(snapshot.newLeftSheet);
    layerEl.appendChild(snapshot.newRightSheet);
    restoreInnerScroll(snapshot.newLeftSheet);
    restoreInnerScroll(snapshot.newRightSheet);
  }

  const oldL = snapshot.oldLeftSheet;
  const oldR = snapshot.oldRightSheet;
  const newL = snapshot.newLeftSheet;
  const newR = snapshot.newRightSheet;

  host.setAttribute('data-flipping', 'true');

  // Generous 11000px perspective keeps outer edges crisp & strictly inside the 42px leather cover rim
  // (at 90deg max flare is ~16px instead of 44px, so turning sheets NEVER overlap the top bookmark ribbons!).
  const P = 11000;
  const eased = easeCubicInOut(flipProgress);
  const w = wingDeg.toFixed(2);

  // Reset per-frame visibility & shading
  oldL.style.display = 'none';
  oldR.style.display = 'none';
  if (newL) newL.style.display = 'none';
  if (newR) newR.style.display = 'none';
  oldL.style.filter = '';
  oldR.style.filter = '';
  if (newL) newL.style.filter = '';
  if (newR) newR.style.filter = '';
  oldL.style.boxShadow = '';
  oldR.style.boxShadow = '';
  if (newL) newL.style.boxShadow = '';
  if (newR) newR.style.boxShadow = '';
  liveL.style.visibility = 'hidden';
  liveR.style.visibility = 'hidden';

  if (flipDir === 1) {
    // FORWARD: right page lifts from right, crosses spine, settles on left
    if (eased <= 0.5) {
      const k = eased * 2;
      const deg = k * 90;
      const shade = 1 - k * 0.14;

      // Left resting page = OLD left
      oldL.style.display = 'block';
      oldL.style.zIndex = '2';
      oldL.style.transform = `perspective(${P}px) rotateY(${w}deg)`;

      // Right resting page = NEW right revealed underneath receding shadow
      liveR.style.visibility = 'visible';
      shadeLeftEl.style.opacity = '0';
      shadeRightEl.style.opacity = ((1 - k) * 0.30).toFixed(3);

      // Turning leaf = OLD right lifting up from spine
      oldR.style.display = 'block';
      oldR.style.zIndex = '6';
      oldR.style.transform = `perspective(${P}px) rotateY(-${deg.toFixed(2)}deg)`;
      oldR.style.filter = `brightness(${shade.toFixed(3)})`;
      oldR.style.boxShadow = '8px 0 20px rgba(32, 16, 6, 0.24)';
    } else {
      const k = (eased - 0.5) * 2;
      const deg = (1 - k) * 90;
      const shade = 0.86 + k * 0.14;

      // Right resting page = NEW right cleanly revealed
      liveR.style.visibility = 'visible';

      // Left resting page = OLD left waiting under soft closing shadow
      oldL.style.display = 'block';
      oldL.style.zIndex = '2';
      oldL.style.transform = `perspective(${P}px) rotateY(${w}deg)`;

      shadeRightEl.style.opacity = '0';
      shadeLeftEl.style.opacity = ((1 - k) * 0.26).toFixed(3);

      // Turning leaf back = NEW left swinging down cleanly to cover OLD left
      if (newL) {
        newL.style.display = 'block';
        newL.style.zIndex = '6';
        newL.style.transform = `perspective(${P}px) rotateY(${deg.toFixed(2)}deg)`;
        newL.style.filter = `brightness(${shade.toFixed(3)})`;
        newL.style.boxShadow = '-8px 0 20px rgba(32, 16, 6, 0.22)';
      }
    }
  } else {
    // BACKWARD: left page lifts from left, crosses spine, settles on right
    if (eased <= 0.5) {
      const k = eased * 2;
      const deg = k * 90;
      const shade = 1 - k * 0.14;

      // Right resting page = OLD right
      oldR.style.display = 'block';
      oldR.style.zIndex = '2';
      oldR.style.transform = `perspective(${P}px) rotateY(-${w}deg)`;

      // Left resting page = NEW left revealed underneath receding shadow
      liveL.style.visibility = 'visible';
      shadeRightEl.style.opacity = '0';
      shadeLeftEl.style.opacity = ((1 - k) * 0.30).toFixed(3);

      // Turning leaf = OLD left lifting up from spine
      oldL.style.display = 'block';
      oldL.style.zIndex = '6';
      oldL.style.transform = `perspective(${P}px) rotateY(${deg.toFixed(2)}deg)`;
      oldL.style.filter = `brightness(${shade.toFixed(3)})`;
      oldL.style.boxShadow = '-8px 0 20px rgba(32, 16, 6, 0.24)';
    } else {
      const k = (eased - 0.5) * 2;
      const deg = (1 - k) * 90;
      const shade = 0.86 + k * 0.14;

      liveL.style.visibility = 'visible';

      oldR.style.display = 'block';
      oldR.style.zIndex = '2';
      oldR.style.transform = `perspective(${P}px) rotateY(-${w}deg)`;

      shadeLeftEl.style.opacity = '0';
      shadeRightEl.style.opacity = ((1 - k) * 0.26).toFixed(3);

      if (newR) {
        newR.style.display = 'block';
        newR.style.zIndex = '6';
        newR.style.transform = `perspective(${P}px) rotateY(-${deg.toFixed(2)}deg)`;
        newR.style.filter = `brightness(${shade.toFixed(3)})`;
        newR.style.boxShadow = '8px 0 20px rgba(32, 16, 6, 0.22)';
      }
    }
  }
}
