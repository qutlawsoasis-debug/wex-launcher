/**
 * Book3D — High-craft physical 3D Minecraft leather-bound tome:
 *   - 512x512 stitched deep-brown leather cover with gold-embossed inner fillets
 *   - Real cylindrical ribbed spine with 5 raised binding cords
 *   - Sculpted L-shaped brass corner plates with embossed rivets
 *   - Layered deckled page-edge blocks (128 fine leaf lines) with dynamic chapter thickness
 *   - Notched swallowtail cloth bookmark ribbons (active pulls up) + swaying silk tail ribbon
 *   - 1024x1280 crisp aged parchment with fine paper tooth, double ink frame, filigree corners
 *     and deep spine-crease AO shadow (zero chunky noise squares!)
 *   - 24x8 organically curving turning leaf (bottom corner peels gently ahead of top)
 *   - Real directional sculpted lighting (low emissive so curvature & shadows pop!)
 */
import * as THREE from 'three';

export type BookChapter = 'builds' | 'servers' | 'friends' | 'wardrobe' | 'options';

const CHAPTER_ORDER: BookChapter[] = ['builds', 'servers', 'friends', 'wardrobe', 'options'];

const CHAPTER_META: Record<
  BookChapter,
  { title: string; eyebrow: string; accent: string; glyph: 'anvil' | 'compass' | 'heart' | 'armor' | 'quill' }
> = {
  builds:   { title: 'Сборки',    eyebrow: 'Глава I',   accent: '#2e6420', glyph: 'anvil' },
  servers:  { title: 'Серверы',   eyebrow: 'Глава II',  accent: '#265378', glyph: 'compass' },
  friends:  { title: 'Друзья',    eyebrow: 'Глава III', accent: '#8e2822', glyph: 'heart' },
  wardrobe: { title: 'Гардероб',  eyebrow: 'Глава IV',  accent: '#82531d', glyph: 'armor' },
  options:  { title: 'Настройки', eyebrow: 'Глава V',   accent: '#4f3825', glyph: 'quill' },
};

// Book physical dimensions (meters in local camera-aligned space)
export const PAGE_W = 0.62;
export const PAGE_H = 0.78;
export const SPREAD_W = PAGE_W * 2;
export const SPREAD_H = PAGE_H;

const COVER_PAD_X = 0.056;
const COVER_PAD_Y = 0.050;
const COVER_T = 0.032;
const MAX_STACK_T = 0.118;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeLeatherTexture(useMipmaps = true): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const c = cv.getContext('2d')!;

  // Rich warm oxblood-espresso leather base with gentle edge vignette
  const g = c.createRadialGradient(S * 0.5, S * 0.5, S * 0.14, S * 0.5, S * 0.5, S * 0.72);
  g.addColorStop(0, '#5a2d18');
  g.addColorStop(0.68, '#401e10');
  g.addColorStop(1, '#261007');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);

  // Fine organic pebbled leather grain (not chunky squares!)
  const rand = mulberry32(4207);
  for (let i = 0; i < 9500; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 0.8 + rand() * 2.2;
    if (rand() > 0.48) {
      c.fillStyle = `rgba(255, 206, 150, ${(0.015 + rand() * 0.032).toFixed(3)})`;
    } else {
      c.fillStyle = `rgba(12, 4, 1, ${(0.04 + rand() * 0.09).toFixed(3)})`;
    }
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  // Subtle horizontal worn scuff fibers
  for (let i = 0; i < 160; i++) {
    c.strokeStyle = `rgba(255, 194, 136, ${(0.012 + rand() * 0.025).toFixed(3)})`;
    c.lineWidth = 0.8;
    const x = rand() * S;
    const y = rand() * S;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 8 + rand() * 28, y + (rand() - 0.5) * 3);
    c.stroke();
  }

  // Gold-leaf tooled double border fillet + delicate corner ticks
  c.strokeStyle = 'rgba(218, 174, 96, 0.58)';
  c.lineWidth = 3;
  c.strokeRect(20, 20, S - 40, S - 40);

  c.strokeStyle = 'rgba(218, 174, 96, 0.28)';
  c.lineWidth = 1.5;
  c.strokeRect(32, 32, S - 64, S - 64);

  // Subtle hand-stitched saddle seam
  c.strokeStyle = 'rgba(232, 192, 120, 0.42)';
  c.lineWidth = 2;
  c.setLineDash([7, 7]);
  c.strokeRect(12, 12, S - 24, S - 24);
  c.setLineDash([]);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = useMipmaps;
  return tex;
}

function makePageEdgesTexture(useMipmaps = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#dec99d';
  c.fillRect(0, 0, 256, 256);

  const rand = mulberry32(991);
  // 128 fine crisp stacked paper leaf lines (reads like a thick bound volume!)
  for (let x = 0; x < 256; x += 2) {
    const shade = rand();
    if (shade > 0.55) {
      c.fillStyle = `rgba(255, 248, 224, ${(0.22 + rand() * 0.28).toFixed(2)})`;
    } else {
      c.fillStyle = `rgba(104, 70, 32, ${(0.12 + rand() * 0.22).toFixed(2)})`;
    }
    c.fillRect(x, 0, 1, 256);
  }
  // Subtle gilded top/edge aging
  const vg = c.createLinearGradient(0, 0, 0, 256);
  vg.addColorStop(0, 'rgba(98, 62, 24, 0.28)');
  vg.addColorStop(0.12, 'rgba(98, 62, 24, 0)');
  vg.addColorStop(0.88, 'rgba(98, 62, 24, 0)');
  vg.addColorStop(1, 'rgba(98, 62, 24, 0.30)');
  c.fillStyle = vg;
  c.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = useMipmaps;
  return tex;
}

function drawFiligreeCorner(c: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(sx, sy);
  c.strokeStyle = color;
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(0, 36);
  c.lineTo(0, 8);
  c.quadraticCurveTo(0, 0, 8, 0);
  c.lineTo(36, 0);
  c.stroke();

  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(8, 28);
  c.lineTo(8, 12);
  c.quadraticCurveTo(8, 8, 12, 8);
  c.lineTo(28, 8);
  c.stroke();

  // Tiny botanical diamond dot at corner
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(14, 14);
  c.lineTo(18, 10);
  c.lineTo(22, 14);
  c.lineTo(18, 18);
  c.closePath();
  c.fill();
  c.restore();
}

function drawInkWatermark(c: CanvasRenderingContext2D, glyph: string, cx: number, cy: number, color: string) {
  c.save();
  c.translate(cx, cy);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.globalAlpha = 0.14;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.lineJoin = 'round';

  // Delicate compass circle frame around watermark
  c.beginPath();
  c.arc(0, 0, 56, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(0, 0, 48, 0, Math.PI * 2);
  c.stroke();

  if (glyph === 'anvil') {
    c.beginPath();
    c.moveTo(-30, -14); c.lineTo(30, -14); c.lineTo(22, -2); c.lineTo(10, -2);
    c.lineTo(10, 12); c.lineTo(24, 24); c.lineTo(-24, 24); c.lineTo(-10, 12);
    c.lineTo(-10, -2); c.lineTo(-22, -2); c.closePath();
    c.fill();
  } else if (glyph === 'compass') {
    c.beginPath();
    c.moveTo(0, -34); c.lineTo(9, 0); c.lineTo(0, 34); c.lineTo(-9, 0); c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(-34, 0); c.lineTo(0, -9); c.lineTo(34, 0); c.lineTo(0, 9); c.closePath();
    c.stroke();
  } else if (glyph === 'heart') {
    c.beginPath();
    c.moveTo(0, 28);
    c.bezierCurveTo(-36, 4, -36, -26, -15, -26);
    c.bezierCurveTo(-4, -26, 0, -16, 0, -12);
    c.bezierCurveTo(0, -16, 4, -26, 15, -26);
    c.bezierCurveTo(36, -26, 36, 4, 0, 28);
    c.fill();
  } else if (glyph === 'armor') {
    c.beginPath();
    c.moveTo(-22, -24); c.lineTo(-10, -24); c.quadraticCurveTo(0, -14, 10, -24);
    c.lineTo(22, -24); c.lineTo(30, -6); c.lineTo(18, -2); c.lineTo(18, 26);
    c.lineTo(-18, 26); c.lineTo(-18, -2); c.lineTo(-30, -6); c.closePath();
    c.fill();
  } else {
    c.beginPath();
    c.moveTo(-26, 28); c.lineTo(24, -28);
    c.quadraticCurveTo(32, -8, 10, 12);
    c.quadraticCurveTo(-8, 22, -26, 28);
    c.fill();
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-30, 32); c.lineTo(16, -20);
    c.stroke();
  }
  c.restore();
}

const rawParchmentCache = new Map<'left' | 'right', HTMLCanvasElement>();

function getRawParchmentBase(side: 'left' | 'right'): HTMLCanvasElement {
  const existing = rawParchmentCache.get(side);
  if (existing) return existing;

  const W = 1024;
  const H = 1280;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;

  // Warm cream vellum parchment base with soft natural paper fold shading (no harsh black spine stripe!)
  const g = c.createLinearGradient(side === 'left' ? 0 : W, 0, side === 'left' ? W : 0, 0);
  g.addColorStop(0.0, '#d2b888');   // aged deckled outer edge
  g.addColorStop(0.04, '#e8d5ae');
  g.addColorStop(0.16, '#f4ead0');
  g.addColorStop(0.76, side === 'left' ? '#f3e7c8' : '#efe2c0');
  g.addColorStop(0.89, '#dec696');
  g.addColorStop(0.96, '#bd9a65');
  g.addColorStop(1.0, '#967042');   // natural warm bound crease
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);

  // Top/bottom aged warm vignette
  const vg = c.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0.0, 'rgba(104, 68, 28, 0.24)');
  vg.addColorStop(0.06, 'rgba(104, 68, 28, 0.04)');
  vg.addColorStop(0.93, 'rgba(104, 68, 28, 0.04)');
  vg.addColorStop(1.0, 'rgba(104, 68, 28, 0.28)');
  c.fillStyle = vg;
  c.fillRect(0, 0, W, H);

  // Delicate organic parchment fibers & tiny age foxing specks (generated ONCE per side!)
  const rand = mulberry32(side === 'left' ? 731 : 219);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 0.6 + rand() * 1.9;
    c.fillStyle = rand() > 0.45
      ? `rgba(128, 90, 44, ${(0.015 + rand() * 0.030).toFixed(3)})`
      : `rgba(255, 250, 236, ${(0.04 + rand() * 0.08).toFixed(3)})`;
    c.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 28; i++) {
    const x = 40 + rand() * (W - 80);
    const y = 40 + rand() * (H - 80);
    const r = 14 + rand() * 52;
    const rg = c.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(146, 102, 48, ${(0.035 + rand() * 0.045).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(146, 102, 48, 0)');
    c.fillStyle = rg;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  // Tiny subtle laid-paper horizontal wire lines
  c.strokeStyle = 'rgba(124, 88, 44, 0.035)';
  c.lineWidth = 1;
  for (let ly = 18; ly < H; ly += 18) {
    c.beginPath();
    c.moveTo(0, ly);
    c.lineTo(W, ly);
    c.stroke();
  }

  // Crisp classic double-ruled ink border + filigree corner flourishes
  const mx = side === 'left' ? 42 : 34;
  const mw = W - 76;
  c.strokeStyle = 'rgba(84, 54, 26, 0.28)';
  c.lineWidth = 2.2;
  c.strokeRect(mx, 44, mw, H - 88);

  c.strokeStyle = 'rgba(84, 54, 26, 0.13)';
  c.lineWidth = 1.4;
  c.strokeRect(mx + 10, 54, mw - 20, H - 108);

  const cornerCol = 'rgba(92, 58, 24, 0.44)';
  drawFiligreeCorner(c, mx + 2, 46, 1, 1, cornerCol);
  drawFiligreeCorner(c, mx + mw - 2, 46, -1, 1, cornerCol);
  drawFiligreeCorner(c, mx + 2, H - 46, 1, -1, cornerCol);
  drawFiligreeCorner(c, mx + mw - 2, H - 46, -1, -1, cornerCol);

  rawParchmentCache.set(side, cv);
  return cv;
}

export function makeParchmentCanvas(side: 'left' | 'right', chapter: BookChapter, detailed: boolean): HTMLCanvasElement {
  const W = 1024;
  const H = 1280;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const meta = CHAPTER_META[chapter];

  c.drawImage(getRawParchmentBase(side), 0, 0);

  const mx = side === 'left' ? 42 : 34;
  const mw = W - 76;

  if (detailed) {
    // Rich handwritten-look chapter leaf visible while turning in 3D!
    c.strokeStyle = 'rgba(88, 58, 28, 0.16)';
    c.lineWidth = 1.8;
    for (let ly = 300; ly <= 1080; ly += 68) {
      c.beginPath();
      c.moveTo(mx + 56, ly);
      c.lineTo(mx + mw - 56, ly);
      c.stroke();
    }
    if (side === 'left') {
      drawInkWatermark(c, meta.glyph, W / 2, 720, meta.accent);
      c.fillStyle = 'rgba(92, 58, 26, 0.78)';
      c.font = '700 34px Georgia, Cambria, serif';
      c.textAlign = 'center';
      c.fillText(meta.eyebrow.toUpperCase(), W / 2, 185);
      c.fillStyle = '#241509';
      c.font = '700 80px Georgia, Cambria, serif';
      c.fillText(meta.title, W / 2, 268);
      // Tapered ink flourish rule
      c.strokeStyle = meta.accent;
      c.globalAlpha = 0.65;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(W / 2 - 150, 304);
      c.lineTo(W / 2 + 150, 304);
      c.stroke();
      c.globalAlpha = 1;
    } else {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = 'rgba(66, 42, 20, 0.18)';
        c.fillRect(mx + 74, 336 + i * 96, 420 + (i % 3) * 110, 16);
        c.fillRect(mx + 74, 366 + i * 96, 280 + (i % 2) * 170, 11);
      }
    }
  } else {
    // Subtle chapter crest watermark near bottom of left page + crisp serif page number
    if (side === 'left') {
      drawInkWatermark(c, meta.glyph, W / 2, 1055, meta.accent);
    }
    c.fillStyle = 'rgba(78, 50, 24, 0.62)';
    c.font = 'italic 26px Georgia, Cambria, serif';
    c.textAlign = side === 'left' ? 'left' : 'right';
    const pgNum = CHAPTER_ORDER.indexOf(chapter) * 2 + (side === 'left' ? 1 : 2);
    c.fillText(`— ${pgNum} —`, side === 'left' ? mx + 36 : mx + mw - 36, H - 78);
  }

  return cv;
}

const parchmentDataUrlCache = new Map<string, string>();

/**
 * Returns a cached data URL matching Book3D's exact resting parchment canvas
 * (paper tooth, foxing, double ink frame, filigree corners, chapter watermark,
 * page number & spine gutter AO) so turning DOM leaves are visually seamless
 * with the real 3D book underneath.
 */
export function getBookParchmentDataUrl(side: 'left' | 'right', chapter: BookChapter): string {
  const key = `${side}:${chapter}`;
  let url = parchmentDataUrlCache.get(key);
  if (!url) {
    url = makeParchmentCanvas(side, chapter, false).toDataURL('image/jpeg', 0.90);
    parchmentDataUrlCache.set(key, url);
  }
  return url;
}

function makeSwallowtailRibbonGeo(w: number, h: number, notchDepth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(0, h - notchDepth);
  s.lineTo(-w / 2, h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false });
  geo.translate(0, 0, -0.0025);
  return geo;
}

function makeCornerClasp(mat: THREE.Material, dirX: 1 | -1, dirY: 1 | -1): THREE.Group {
  const g = new THREE.Group();
  const armLen = 0.082;
  const armW = 0.024;
  const depth = COVER_T + 0.008;
  // Horizontal brass strap
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(armLen, armW, depth), mat);
  hBar.position.set(-dirX * (armLen / 2 - armW / 2), 0, 0);
  // Vertical brass strap
  const vBar = new THREE.Mesh(new THREE.BoxGeometry(armW, armLen, depth), mat);
  vBar.position.set(0, -dirY * (armLen / 2 - armW / 2), 0);
  // Tiny decorative embossed rivet at outer corner
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, depth + 0.004, 12), mat);
  rivet.rotation.x = Math.PI / 2;
  rivet.position.set(-dirX * 0.002, -dirY * 0.002, 0);
  g.add(hBar, vBar, rivet);
  return g;
}

function makeBackdropShadowTexture(): THREE.CanvasTexture {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(S * 0.5, S * 0.5, S * 0.08, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0.0, 'rgba(14, 8, 4, 0.48)');
  g.addColorStop(0.55, 'rgba(14, 8, 4, 0.24)');
  g.addColorStop(1.0, 'rgba(14, 8, 4, 0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeBoardAoTexture(): THREE.CanvasTexture {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, S, S);
  // Softly feathered drop shadow under each page block — zero hard rectangular edges on leather rim!
  const drawBlur = (x: number, y: number, w: number, h: number, r: number) => {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  };
  for (let i = 0; i < 6; i++) {
    const pad = 26 - i * 3.5;
    c.fillStyle = `rgba(14, 6, 2, ${(0.075 + i * 0.025).toFixed(3)})`;
    drawBlur(pad, pad, S - pad * 2, S - pad * 2, 16 - i * 1.5);
    c.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export interface BookFrameInfo {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  rotYDeg: number;
  rotXDeg: number;
  wingDeg: number;
  flipping: boolean;
  flipDir: 1 | -1;
  flipProgress: number;
  opacity: number;
  interactive: boolean;
  perspPx: number;
  closedLeftPx: number;
  closedTopPx: number;
  closedSizePx: number;
  closedVisible: boolean;
}

export class Book3D {
  readonly group = new THREE.Group();

  private leftWing = new THREE.Group();
  private rightWing = new THREE.Group();
  private leftStack: THREE.Mesh;
  private rightStack: THREE.Mesh;
  readonly leftPage: THREE.Mesh;
  readonly rightPage: THREE.Mesh;
  private leatherMat: THREE.MeshStandardMaterial;
  private spineMat: THREE.MeshStandardMaterial;
  private edgeMat: THREE.MeshStandardMaterial;
  private claspMeshes: THREE.Object3D[] = [];
  readonly ribbonMeshes: THREE.Mesh[] = [];
  private tailRibbon: THREE.Mesh;

  private bookHemi: THREE.HemisphereLight;
  private bookKey: THREE.DirectionalLight;
  private bookRim: THREE.DirectionalLight;

  // Curved 24x8 3D turning leaf (front/back faces back-to-back!)
  private flipGroup = new THREE.Group();
  private flipFront: THREE.Mesh;
  private flipBack: THREE.Mesh;
  private flipFrontGeo: THREE.PlaneGeometry;
  private flipBackGeo: THREE.PlaneGeometry;
  private flipFrontBaseX: Float32Array;
  private flipFrontBaseY: Float32Array;
  private flipBackBaseX: Float32Array;
  private flipBackBaseY: Float32Array;

  // Live 1024x1280 diegetic page canvases painted directly onto the 3D meshes!
  readonly leftCanvas: HTMLCanvasElement;
  readonly rightCanvas: HTMLCanvasElement;
  readonly flipFrontCanvas: HTMLCanvasElement;
  readonly flipBackCanvas: HTMLCanvasElement;
  private leftLiveTex: THREE.CanvasTexture;
  private rightLiveTex: THREE.CanvasTexture;
  private flipFrontLiveTex: THREE.CanvasTexture;
  private flipBackLiveTex: THREE.CanvasTexture;
  private diegeticMode = true;
  private onFlipEnd: (() => void) | null = null;
  private onRibbonHover = -1;

  private leatherTex: THREE.CanvasTexture;
  private edgeTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private shadowPlane: THREE.Mesh;
  private restTexCache = new Map<string, THREE.CanvasTexture>();
  private turnTexCache = new Map<string, THREE.CanvasTexture>();
  private extraTextures: THREE.Texture[] = [];
  private maxAniso: number;
  private useMipmaps: boolean;
  private disposed = false;

  private activeChapter: BookChapter = 'builds';
  private isOpen = false;
  private enchantMode = true;
  private tableAnchor = new THREE.Vector3(50.8, 16.25, 3.9);
  private idleSpin = 0.55;
  private openAmt = 0;
  private openT = 1;
  private openStart = 0;
  private openTarget = 0;
  private openDur = 0.92;
  private moveT = 1;
  private moveDur = 0.98;
  private moveStartPos = new THREE.Vector3(50.8, 16.68, 3.9);
  private moveStartQuat = new THREE.Quaternion();
  private moveStartScale = 0.36;
  private lastGoalKey = '';
  private hoverPeek = false;
  private peekAmt = 0;
  private blankLeftBase: HTMLCanvasElement;
  private blankRightBase: HTMLCanvasElement;
  private blankLeftTex: THREE.CanvasTexture;
  private blankRightTex: THREE.CanvasTexture;
  private curWorldPos = new THREE.Vector3(50.8, 16.68, 3.9);
  private curWorldQuat = new THREE.Quaternion();
  private curX = 0;
  private curY = -1.6;
  private curZ = -1.48;
  private curRotY = 0;
  private curRotX = 0.55;
  private curScale = 0.36;
  private clockT = 0;
  private tmpGoalPos = new THREE.Vector3();
  private tmpGoalQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler();

  private flipping = false;
  private flipT = 0;
  private flipDir: 1 | -1 = 1;
  private flipDuration = 0.62;
  private pendingChapter: BookChapter = 'builds';
  private settleFade = 1;

  private tmpC = new THREE.Vector3();
  private tmpCamInv = new THREE.Quaternion();

  constructor(maxAniso = 8, useMipmaps = true) {
    this.maxAniso = Math.max(1, Math.min(8, maxAniso));
    this.useMipmaps = useMipmaps;
    this.leatherTex = makeLeatherTexture(this.useMipmaps);
    this.leatherTex.anisotropy = this.useMipmaps ? this.maxAniso : 1;
    this.edgeTex = makePageEdgesTexture(this.useMipmaps);
    this.edgeTex.anisotropy = this.useMipmaps ? this.maxAniso : 1;
    this.shadowTex = makeBackdropShadowTexture();

    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(SPREAD_W * 1.48, SPREAD_H * 1.56),
      shadowMat
    );
    this.shadowPlane.position.set(0, -0.02, -COVER_T - 0.045);
    this.group.add(this.shadowPlane);

    this.leatherMat = new THREE.MeshStandardMaterial({
      map: this.leatherTex,
      roughness: 0.78,
      metalness: 0.05,
      emissive: new THREE.Color('#221007'),
      emissiveIntensity: 0.14,
      fog: false,
    });
    this.spineMat = this.leatherMat.clone();
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc9963e,
      roughness: 0.56,
      metalness: 0.42,
      emissive: new THREE.Color('#382208'),
      emissiveIntensity: 0.06,
      fog: false,
    });
    this.edgeMat = new THREE.MeshStandardMaterial({
      map: this.edgeTex,
      roughness: 0.90,
      metalness: 0,
      emissive: new THREE.Color('#705a36'),
      emissiveIntensity: 0.12,
      fog: false,
    });
    const leatherMat = this.leatherMat;
    const edgeMat = this.edgeMat;

    // Load authentic vanilla Mojang 1.21.1 enchanting_table_book.png onto outer covers & spine!
    new THREE.TextureLoader().load('/textures/enchant/enchanting_table_book.png', (raw) => {
      if (this.disposed) {
        raw.dispose();
        return;
      }
      const img = raw.image as HTMLImageElement;
      raw.dispose();

      // Pure leather interior crop (rows 1..8 only — excludes #ffd800 gold corner pixels at y=9 and #c0b79a page edge at y=10!)
      const covCv = document.createElement('canvas');
      covCv.width = 64;
      covCv.height = 96;
      const cc = covCv.getContext('2d')!;
      cc.imageSmoothingEnabled = false;
      cc.drawImage(img, 1, 1, 6, 8, 0, 0, 64, 96);
      const covTex = new THREE.CanvasTexture(covCv);
      covTex.colorSpace = THREE.SRGBColorSpace;
      covTex.magFilter = THREE.NearestFilter;
      covTex.minFilter = THREE.NearestFilter;
      covTex.generateMipmaps = false;
      this.extraTextures.push(covTex);
      this.leatherMat.map = covTex;
      this.leatherMat.needsUpdate = true;

      // Pure leather spine strip crop (rows 1..8 only — excludes beige page edge at y=10!)
      const spCv = document.createElement('canvas');
      spCv.width = 24;
      spCv.height = 96;
      const sc = spCv.getContext('2d')!;
      sc.imageSmoothingEnabled = false;
      sc.drawImage(img, 13, 1, 2, 8, 0, 0, 24, 96);
      const spTex = new THREE.CanvasTexture(spCv);
      spTex.colorSpace = THREE.SRGBColorSpace;
      spTex.magFilter = THREE.NearestFilter;
      spTex.minFilter = THREE.NearestFilter;
      spTex.generateMipmaps = false;
      this.extraTextures.push(spTex);
      this.spineMat.map = spTex;
      this.spineMat.needsUpdate = true;
    });

    // Sculpted real directional reading light (low emissive so shadows & page curls read richly!)
    this.bookHemi = new THREE.HemisphereLight(0xfff4e0, 0x4f351e, 0.72);
    this.group.add(this.bookHemi);
    this.bookKey = new THREE.DirectionalLight(0xffe7c4, 1.45);
    this.bookKey.position.set(-1.1, 1.4, 2.2);
    this.group.add(this.bookKey);
    this.bookRim = new THREE.DirectionalLight(0xdbe8ff, 0.45);
    this.bookRim.position.set(1.8, 0.8, 1.2);
    this.group.add(this.bookRim);

    // Hinge pages right at z = 0 so leftPage, rightPage & turning leaf share the exact same spine axis (0mm seam jump!).
    const STACK_T = 0.072;
    const spineH = PAGE_H + COVER_PAD_Y * 2;
    const spineCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, spineH, 16, 1, false, Math.PI * 0.5, Math.PI),
      this.spineMat
    );
    spineCyl.position.set(0, 0, -STACK_T - 0.004);
    this.group.add(spineCyl);

    const innerHinge = new THREE.Mesh(new THREE.BoxGeometry(0.056, spineH, 0.012), this.spineMat);
    innerHinge.position.set(0, 0, -STACK_T - 0.006);
    this.group.add(innerHinge);

    for (const bandY of [-0.30, -0.15, 0, 0.15, 0.30]) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.072, 0.018, 0.014),
        leatherMat
      );
      band.position.set(0, bandY, -STACK_T - 0.038);
      this.group.add(band);
    }

    // Woven crimson-gold cloth headbands crowning top & bottom of the spine cylinder
    const headBandMat = new THREE.MeshStandardMaterial({
      color: '#7c241d',
      roughness: 0.90,
      emissive: '#2c0b08',
      emissiveIntensity: 0.08,
      fog: false,
    });
    for (const sy of [-1, 1] as const) {
      const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.064, 10), headBandMat);
      hb.rotation.z = Math.PI / 2;
      hb.position.set(0, sy * (PAGE_H / 2 + 0.008), -STACK_T + 0.006);
      this.group.add(hb);
    }

    // Soft feathered contact AO shadow cast by the thick page blocks onto the inner leather boards
    const boardAoTex = makeBoardAoTexture();
    this.extraTextures.push(boardAoTex);
    const boardAoMat = new THREE.MeshBasicMaterial({
      map: boardAoTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
    });

    // Left cover wing (top page inner edge pivots cleanly at (0, y, 0))
    this.group.add(this.leftWing);
    const lCover = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_W + COVER_PAD_X, spineH, COVER_T),
      leatherMat
    );
    lCover.position.set(-(PAGE_W + COVER_PAD_X) / 2, 0, -STACK_T - COVER_T / 2);
    this.leftWing.add(lCover);
    const lAo = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W + 0.088, PAGE_H + 0.088), boardAoMat);
    lAo.position.set(-PAGE_W / 2 - 0.006, -0.006, -STACK_T + 0.001);
    this.leftWing.add(lAo);
    this.addCornerClasps(this.leftWing, -1, brassMat, -STACK_T - COVER_T / 2);

    // Right cover wing (top page inner edge pivots cleanly at (0, y, 0))
    this.group.add(this.rightWing);
    const rCover = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_W + COVER_PAD_X, spineH, COVER_T),
      leatherMat
    );
    rCover.position.set((PAGE_W + COVER_PAD_X) / 2, 0, -STACK_T - COVER_T / 2);
    this.rightWing.add(rCover);
    const rAo = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W + 0.088, PAGE_H + 0.088), boardAoMat);
    rAo.position.set(PAGE_W / 2 + 0.006, -0.006, -STACK_T + 0.001);
    this.rightWing.add(rAo);
    this.addCornerClasps(this.rightWing, 1, brassMat, -STACK_T - COVER_T / 2);

    // Dynamic layered page-edge blocks (inset slightly so top resting leaves overlap cleanly)
    this.leftStack = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W - 0.004, PAGE_H - 0.004, 1), edgeMat);
    this.leftWing.add(this.leftStack);

    this.rightStack = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W - 0.004, PAGE_H - 0.004, 1), edgeMat);
    this.rightWing.add(this.rightStack);

    // Gently arched resting pages curving smoothly down into the spine gully!
    this.leftCanvas = makeParchmentCanvas('left', 'builds', false);
    this.rightCanvas = makeParchmentCanvas('right', 'builds', false);
    this.flipFrontCanvas = makeParchmentCanvas('right', 'builds', false);
    this.flipBackCanvas = makeParchmentCanvas('left', 'builds', false);
    const makeLiveTex = (cv: HTMLCanvasElement, mipmaps = false) => {
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = mipmaps;
      t.anisotropy = mipmaps ? this.maxAniso : 1;
      return t;
    };
    this.leftLiveTex = makeLiveTex(this.leftCanvas, this.useMipmaps);
    this.rightLiveTex = makeLiveTex(this.rightCanvas, this.useMipmaps);
    this.flipFrontLiveTex = makeLiveTex(this.flipFrontCanvas, this.useMipmaps);
    this.flipBackLiveTex = makeLiveTex(this.flipBackCanvas, this.useMipmaps);
    // Clean parchment shown when hovering the Enchanting Table (vanilla Minecraft peek-open with ZERO menu text until clicked!)
    this.blankLeftBase = makeParchmentCanvas('left', 'builds', false);
    this.blankRightBase = makeParchmentCanvas('right', 'builds', false);
    this.blankLeftTex = makeLiveTex(this.blankLeftBase, this.useMipmaps);
    this.blankRightTex = makeLiveTex(this.blankRightBase, this.useMipmaps);

    const makeRestingPage = (side: 'left' | 'right') => {
      const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 32, 1);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        // Clamp u to [0, 1] because Float32Array vertex X can exceed +-PAGE_W/2 by ~2e-9,
        // which otherwise produces negative sin() and NaN in Math.pow(..., 0.78).
        const u = THREE.MathUtils.clamp((x + PAGE_W / 2) / PAGE_W, 0, 1);
        const spineU = side === 'left' ? 1 - u : u;
        const arch = Math.pow(Math.max(0, Math.sin(spineU * Math.PI)), 0.78) * 0.036;
        pos.setZ(i, arch);
      }
      geo.computeVertexNormals();
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < norm.count; i++) {
        if (!Number.isFinite(norm.getX(i)) || !Number.isFinite(norm.getY(i)) || !Number.isFinite(norm.getZ(i))) {
          norm.setXYZ(i, 0, 0, 1);
        }
      }
      const tex = side === 'left' ? this.leftLiveTex : this.rightLiveTex;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#fff2dc'),
        emissiveIntensity: 0.18,
        roughness: 0.94,
        metalness: 0,
        fog: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(side === 'left' ? -PAGE_W / 2 : PAGE_W / 2, 0, 0.025);
      return m;
    };

    this.leftPage = makeRestingPage('left');
    this.rightPage = makeRestingPage('right');
    this.leftWing.add(this.leftPage);
    this.rightWing.add(this.rightPage);

    // 5 notched swallowtail cloth bookmark ribbons peeking above the top edge!
    const ribbonColors = ['#386e26', '#2a5f8a', '#962e26', '#c2862e', '#6d5440'];
    const ribGeo = makeSwallowtailRibbonGeo(0.056, 0.115, 0.024);
    ribbonColors.forEach((col, i) => {
      const rm = new THREE.Mesh(
        ribGeo,
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.06,
          roughness: 0.92,
          fog: false,
        })
      );
      rm.position.set(0.14 + i * 0.095, PAGE_H / 2 - 0.022, -STACK_T + 0.012);
      this.rightWing.add(rm);
      this.ribbonMeshes.push(rm);
    });

    // Hanging notched crimson silk bookmark tail emerging from the bottom center spine!
    const tailGeo = makeSwallowtailRibbonGeo(0.048, 0.165, 0.032);
    tailGeo.rotateZ(Math.PI);
    const tailMat = new THREE.MeshStandardMaterial({
      color: '#8e261f',
      emissive: '#4d100c',
      emissiveIntensity: 0.10,
      roughness: 0.80,
      fog: false,
    });
    this.tailRibbon = new THREE.Mesh(tailGeo, tailMat);
    this.tailRibbon.position.set(0, -(PAGE_H / 2 - 0.006), -STACK_T - 0.002);
    this.group.add(this.tailRibbon);

    // Real 24x8 vertex-bent curved 3D turning leaf (bottom corner peels organically ahead of top!)
    const segX = 24;
    const segY = 8;
    this.flipFrontGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, segX, segY);
    this.flipFrontGeo.translate(PAGE_W / 2, 0, 0);
    this.flipFrontBaseX = new Float32Array(this.flipFrontGeo.attributes.position.count);
    this.flipFrontBaseY = new Float32Array(this.flipFrontGeo.attributes.position.count);
    for (let i = 0; i < this.flipFrontBaseX.length; i++) {
      this.flipFrontBaseX[i] = this.flipFrontGeo.attributes.position.getX(i);
      this.flipFrontBaseY[i] = this.flipFrontGeo.attributes.position.getY(i);
    }

    this.flipBackGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, segX, segY);
    this.flipBackGeo.rotateY(Math.PI);
    this.flipBackGeo.translate(PAGE_W / 2, 0, 0);
    this.flipBackBaseX = new Float32Array(this.flipBackGeo.attributes.position.count);
    this.flipBackBaseY = new Float32Array(this.flipBackGeo.attributes.position.count);
    for (let i = 0; i < this.flipBackBaseX.length; i++) {
      this.flipBackBaseX[i] = this.flipBackGeo.attributes.position.getX(i);
      this.flipBackBaseY[i] = this.flipBackGeo.attributes.position.getY(i);
    }

    const frontTex = this.flipFrontLiveTex;
    const backTex = this.flipBackLiveTex;
    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      emissiveMap: frontTex,
      emissive: new THREE.Color('#fff2dc'),
      emissiveIntensity: 0.18,
      roughness: 0.94,
      metalness: 0,
      side: THREE.FrontSide,
      fog: false,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      emissiveMap: backTex,
      emissive: new THREE.Color('#fff2dc'),
      emissiveIntensity: 0.18,
      roughness: 0.94,
      metalness: 0,
      side: THREE.FrontSide,
      fog: false,
    });

    this.flipFront = new THREE.Mesh(this.flipFrontGeo, frontMat);
    this.flipBack = new THREE.Mesh(this.flipBackGeo, backMat);
    this.flipGroup.add(this.flipFront, this.flipBack);
    this.flipGroup.visible = false;
    this.group.add(this.flipGroup);

    this.group.renderOrder = 10;
    this.group.visible = false;
  }

  private addCornerClasps(wing: THREE.Group, dir: 1 | -1, mat: THREE.Material, zPos = -COVER_T / 2) {
    const outerX = dir * (PAGE_W + COVER_PAD_X - 0.011);
    const outerY = PAGE_H / 2 + COVER_PAD_Y - 0.011;
    for (const sy of [-1, 1] as Array<-1 | 1>) {
      const clasp = makeCornerClasp(mat, dir, sy);
      clasp.position.set(outerX, sy * outerY, zPos);
      wing.add(clasp);
      this.claspMeshes.push(clasp);
    }
  }

  private getRestTex(side: 'left' | 'right', ch: BookChapter): THREE.CanvasTexture {
    const k = `${side}:${ch}`;
    let tex = this.restTexCache.get(k);
    if (!tex) {
      tex = new THREE.CanvasTexture(makeParchmentCanvas(side, ch, false));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = this.useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = this.useMipmaps;
      tex.anisotropy = this.useMipmaps ? this.maxAniso : 1;
      this.restTexCache.set(k, tex);
    }
    return tex;
  }

  private getTurnTex(side: 'left' | 'right', ch: BookChapter): THREE.CanvasTexture {
    const k = `${side}:${ch}`;
    let tex = this.turnTexCache.get(k);
    if (!tex) {
      // Clean parchment without fake gray bar lines — real HTML text rides ON the turning page!
      tex = new THREE.CanvasTexture(makeParchmentCanvas(side, ch, false));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = this.useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = this.useMipmaps;
      tex.anisotropy = this.useMipmaps ? this.maxAniso : 1;
      this.turnTexCache.set(k, tex);
    }
    return tex;
  }

  private applyRestChapter(ch: BookChapter) {
    if (this.diegeticMode) return;
    const lMat = this.leftPage.material as THREE.MeshStandardMaterial;
    const rMat = this.rightPage.material as THREE.MeshStandardMaterial;
    lMat.map = lMat.emissiveMap = this.getRestTex('left', ch);
    rMat.map = rMat.emissiveMap = this.getRestTex('right', ch);
    lMat.needsUpdate = true;
    rMat.needsUpdate = true;
  }

  markDirty(which: 'left' | 'right' | 'flip' | 'all' = 'all') {
    if (which === 'left' || which === 'all') this.leftLiveTex.needsUpdate = true;
    if (which === 'right' || which === 'all') this.rightLiveTex.needsUpdate = true;
    if (which === 'flip' || which === 'all') {
      this.flipFrontLiveTex.needsUpdate = true;
      this.flipBackLiveTex.needsUpdate = true;
    }
  }

  setHoveredRibbon(idx: number) {
    this.onRibbonHover = idx;
  }

  setOnFlipEnd(fn: (() => void) | null) {
    this.onFlipEnd = fn;
  }

  startDiegeticFlip(dir: 1 | -1, toCh: BookChapter) {
    this.pendingChapter = toCh;
    this.flipDir = dir;
    this.flipT = 0;
    this.flipping = true;
    this.settleFade = 0;
    this.flipFrontLiveTex.needsUpdate = true;
    this.flipBackLiveTex.needsUpdate = true;
    this.flipGroup.visible = this.openAmt > 0.25;
    this.deformFlipLeaf(dir === 1 ? 0 : 1, 0.0012);
  }

  getActiveChapter(): BookChapter {
    return this.activeChapter;
  }

  getIsFlipping(): boolean {
    return this.flipping;
  }

  setHoverPeek(hover: boolean) {
    this.hoverPeek = hover;
  }

  getOpenAmount(): number {
    return this.openAmt;
  }

  setEnchantMode(enabled: boolean) {
    this.enchantMode = enabled;
  }

  setTableAnchor(pos: THREE.Vector3) {
    this.tableAnchor.copy(pos);
  }

  setLightWarmth(warmth: number, lampGlow: number) {
    const t = THREE.MathUtils.clamp(warmth, 0, 1);
    const l = THREE.MathUtils.clamp(lampGlow, 0, 1);
    this.bookKey.color.setRGB(
      1.0,
      THREE.MathUtils.lerp(0.93, 0.84, Math.max(t * 0.5, l * 0.8)),
      THREE.MathUtils.lerp(0.84, 0.62, Math.max(t * 0.6, l))
    );
    this.bookKey.intensity = THREE.MathUtils.lerp(1.42, 1.25, l * 0.6);
    this.bookHemi.intensity = THREE.MathUtils.lerp(0.74, 0.62, l * 0.7);
  }

  setChapter(next: BookChapter | null) {
    if (next === null) {
      this.isOpen = false;
      this.flipping = false;
      this.flipGroup.visible = false;
      return;
    }

    const wasClosed = !this.isOpen;
    this.isOpen = true;

    if (wasClosed || this.openAmt < 0.15) {
      this.activeChapter = next;
      this.pendingChapter = next;
      this.applyRestChapter(next);
      this.flipping = false;
      this.flipGroup.visible = false;
      return;
    }

    if (next !== this.activeChapter) {
      if (this.diegeticMode) {
        this.pendingChapter = next;
        return;
      }
      const i0 = CHAPTER_ORDER.indexOf(this.activeChapter);
      const i1 = CHAPTER_ORDER.indexOf(next);
      this.startFlip(this.activeChapter, next, i1 >= i0 ? 1 : -1);
    }
  }

  startFlip(fromCh: BookChapter, toCh: BookChapter, dir: 1 | -1) {
    this.pendingChapter = toCh;
    this.flipDir = dir;
    this.flipT = 0;
    this.flipping = true;
    this.settleFade = 0;

    if (this.diegeticMode) {
      this.flipGroup.visible = true;
      return;
    }

    const fMat = this.flipFront.material as THREE.MeshStandardMaterial;
    const bMat = this.flipBack.material as THREE.MeshStandardMaterial;

    if (dir === 1) {
      fMat.map = fMat.emissiveMap = this.getTurnTex('right', fromCh);
      bMat.map = bMat.emissiveMap = this.getTurnTex('left', toCh);
      const rMat = this.rightPage.material as THREE.MeshStandardMaterial;
      rMat.map = rMat.emissiveMap = this.getRestTex('right', toCh);
      rMat.needsUpdate = true;
    } else {
      fMat.map = fMat.emissiveMap = this.getTurnTex('right', toCh);
      bMat.map = bMat.emissiveMap = this.getTurnTex('left', fromCh);
      const lMat = this.leftPage.material as THREE.MeshStandardMaterial;
      lMat.map = lMat.emissiveMap = this.getRestTex('left', toCh);
      lMat.needsUpdate = true;
    }
    this.flipGroup.visible = false;
  }

  triggerMiniFlip(dir: 1 | -1) {
    if (!this.isOpen) return;
    this.startFlip(this.activeChapter, this.activeChapter, dir);
  }

  private deformFlipLeaf(progress: number, stackOffsetZ: number) {
    const eased = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, progress)));
    const restWing = 0.095;
    // Sweep smoothly tangent-to-tangent from tilted right wing (+restWing) to tilted left wing (PI - restWing)!
    const angle = THREE.MathUtils.lerp(restWing, Math.PI - restWing, eased);
    const wave = Math.sin(eased * Math.PI);
    const curlAmp = -this.flipDir * wave * 0.20;

    const deform = (
      geo: THREE.PlaneGeometry,
      baseX: Float32Array,
      baseY: Float32Array,
      zBias: number
    ) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = baseX[i];
        const by = baseY[i];
        const u = THREE.MathUtils.clamp(bx / PAGE_W, 0, 1);
        const v = by / (PAGE_H / 2); // -1 bottom, +1 top
        // Bottom corner peels organically ahead of top corner like a real hand turning parchment!
        const cornerLead = this.flipDir * wave * (1 - v) * 0.11 * u;
        const theta = angle + curlAmp * u + cornerLead;
        const nx = Math.cos(theta) * bx - Math.sin(theta) * zBias;
        const arch = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.78) * 0.036;
        const nz = Math.sin(theta) * bx + Math.cos(theta) * zBias + stackOffsetZ + arch;
        pos.setX(i, nx);
        pos.setZ(i, nz);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };

    deform(this.flipFrontGeo, this.flipFrontBaseX, this.flipFrontBaseY, 0.0008);
    deform(this.flipBackGeo, this.flipBackBaseX, this.flipBackBaseY, -0.0008);
  }

  private computeClassicTarget(camera: THREE.PerspectiveCamera, vw: number, vh: number) {
    const isWard = this.isOpen && this.pendingChapter === 'wardrobe';
    const focalPx = (vh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const baseZ = isWard ? -1.70 : -1.48;
    const baseW = (SPREAD_W / Math.abs(baseZ)) * focalPx;
    const baseH = (SPREAD_H / Math.abs(baseZ)) * focalPx;
    const maxWFrac = isWard ? 0.56 : 0.80;
    const maxHFrac = 0.70;
    const fitScale = Math.min(
      1.10,
      Math.max(0.66, Math.min((vw * maxWFrac) / Math.max(1, baseW), (vh * maxHFrac) / Math.max(1, baseH)))
    );
    return {
      isWard,
      focalPx,
      tgtX: isWard ? -0.35 : 0.0,
      tgtY: this.isOpen ? 0.015 : -1.55,
      tgtZ: this.isOpen ? baseZ : -1.42,
      tgtRotY: isWard ? 0.14 : 0.0,
      tgtRotX: this.isOpen ? 0.0 : 0.62,
      tgtScale: this.isOpen ? fitScale : 0.88,
    };
  }

  private computeEnchantGoal(camera: THREE.PerspectiveCamera, vw: number, vh: number) {
    const isWard = this.isOpen && this.pendingChapter === 'wardrobe';
    const focalPx = (vh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    // Zero bob while open so thin serif letters stay 100% locked and razor-steady while reading!
    const bob = this.isOpen ? 0 : Math.sin(this.clockT * 2.2) * 0.042;

    if (!this.isOpen) {
      // Closed & gently spinning over pedestal; on hover rises, faces camera & peeks open like vanilla Minecraft!
      this.tmpGoalPos.set(
        this.tableAnchor.x,
        this.tableAnchor.y + 0.44 + this.peekAmt * 0.14 + bob,
        this.tableAnchor.z
      );
      if (this.peekAmt > 0.02) {
        this.tmpEuler.set(-1.12, this.idleSpin, 0, 'YXZ');
        const idleQ = new THREE.Quaternion().setFromEuler(this.tmpEuler);
        const faceQ = camera.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.42));
        this.tmpGoalQuat.copy(idleQ).slerp(faceQ, this.peekAmt);
      } else {
        this.tmpEuler.set(-1.12, this.idleSpin, 0, 'YXZ');
        this.tmpGoalQuat.setFromEuler(this.tmpEuler);
      }
      return { focalPx, tgtScale: 0.36 + this.peekAmt * 0.12, isWard: false, rotYDeg: 0, rotXDeg: 0 };
    }

    // Open: hover directly above the table (or slide gently forward-left on Wardrobe beside Steve)
    // Lock vertical center & apparent height identically across ALL chapters so pages NEVER jump vertically when flipping!
    if (isWard) {
      this.tmpGoalPos.set(this.tableAnchor.x + 0.40, this.tableAnchor.y + 0.28 + bob, this.tableAnchor.z - 0.15);
      this.tmpGoalQuat.copy(camera.quaternion);
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.12);
      const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.055);
      this.tmpGoalQuat.multiply(tilt).multiply(pitch);
      const dist = Math.max(0.8, this.tmpGoalPos.distanceTo(camera.position));
      const baseW = (SPREAD_W / dist) * focalPx;
      const baseH = (SPREAD_H / dist) * focalPx;
      const fit = Math.min(1.42, Math.max(0.60, Math.min((vw * 0.44) / Math.max(1, baseW), (vh * 0.56) / Math.max(1, baseH))));
      return { focalPx, tgtScale: fit, isWard: true, rotYDeg: 6.8, rotXDeg: 3.1 };
    }

    // Front & center over the Enchanting Table, matching Wardrobe apparent height (vh * 0.56)
    // with clear top breathing room so ALL 5 swallowtail ribbons stay fully visible on every chapter!
    this.tmpGoalPos.set(this.tableAnchor.x, this.tableAnchor.y + 0.34 + bob, this.tableAnchor.z);
    this.tmpGoalQuat.copy(camera.quaternion);
    const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.055);
    this.tmpGoalQuat.multiply(pitch);
    const dist = Math.max(0.8, this.tmpGoalPos.distanceTo(camera.position));
    const baseW = (SPREAD_W / dist) * focalPx;
    const baseH = (SPREAD_H / dist) * focalPx;
    const fit = Math.min(0.86, Math.max(0.56, Math.min((vw * 0.76) / Math.max(1, baseW), (vh * 0.56) / Math.max(1, baseH))));
    return { focalPx, tgtScale: fit, isWard: false, rotYDeg: 0, rotXDeg: 3.1 };
  }

  snapToTarget(camera: THREE.PerspectiveCamera, vw: number, vh: number): BookFrameInfo {
    this.openAmt = this.isOpen ? 1 : 0;
    this.openStart = this.openTarget = this.openAmt;
    this.openT = 1;
    this.moveT = 1;
    this.lastGoalKey = `${this.isOpen ? 1 : 0}:${this.pendingChapter}`;
    this.flipping = false;
    this.flipGroup.visible = false;
    this.settleFade = 1;
    this.activeChapter = this.pendingChapter;
    if (this.isOpen) this.applyRestChapter(this.activeChapter);
    if (this.enchantMode) {
      const { tgtScale } = this.computeEnchantGoal(camera, vw, vh);
      this.curWorldPos.copy(this.tmpGoalPos);
      this.curWorldQuat.copy(this.tmpGoalQuat);
      this.curScale = tgtScale;
    } else {
      const { tgtX, tgtY, tgtZ, tgtRotY, tgtRotX, tgtScale } = this.computeClassicTarget(camera, vw, vh);
      this.curX = tgtX;
      this.curY = tgtY;
      this.curZ = tgtZ;
      this.curRotY = tgtRotY;
      this.curRotX = tgtRotX;
      this.curScale = tgtScale;
    }
    return this.update(0.016, camera, vw, vh);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, vw: number, vh: number): BookFrameInfo {
    this.clockT += dt;
    const pTgt = !this.isOpen && this.hoverPeek ? 1 : 0;
    this.peekAmt += (pTgt - this.peekAmt) * (1 - Math.exp(-7.2 * dt));
    this.idleSpin = (this.idleSpin + dt * 0.72 * (1 - this.openAmt) * (1 - this.peekAmt)) % (Math.PI * 2);

    const easeInOutCubic = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

    const tgtOpen = this.isOpen ? 1 : 0;
    if (tgtOpen !== this.openTarget) {
      this.openStart = this.openAmt;
      this.openTarget = tgtOpen;
      this.openT = 0;
      this.openDur = tgtOpen === 1 ? 0.94 : 0.72;
    }
    if (this.openT < 1) {
      this.openT = Math.min(1, this.openT + dt / this.openDur);
      this.openAmt = THREE.MathUtils.lerp(this.openStart, this.openTarget, easeInOutCubic(this.openT));
    } else {
      this.openAmt = this.openTarget;
    }

    const kMove = 1 - Math.exp(-5.0 * dt);

    // Show clean blank parchment during hover peek-open & early fly-in; reveal live UI once unfolded!
    const lMat = this.leftPage.material as THREE.MeshStandardMaterial;
    const rMat = this.rightPage.material as THREE.MeshStandardMaterial;
    const showLive = this.isOpen && this.openAmt > 0.42;
    const wantLeftTex = showLive ? this.leftLiveTex : this.blankLeftTex;
    const wantRightTex = showLive ? this.rightLiveTex : this.blankRightTex;
    if (lMat.map !== wantLeftTex) {
      lMat.map = lMat.emissiveMap = wantLeftTex;
      lMat.needsUpdate = true;
    }
    if (rMat.map !== wantRightTex) {
      rMat.map = rMat.emissiveMap = wantRightTex;
      rMat.needsUpdate = true;
    }

    let focalPx = (vh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    let activeRotYDeg = 0;
    let activeRotXDeg = 0;

    if (this.enchantMode) {
      const goal = this.computeEnchantGoal(camera, vw, vh);
      focalPx = goal.focalPx;
      activeRotYDeg = goal.rotYDeg;
      activeRotXDeg = goal.rotXDeg;
      const gKey = `${this.isOpen ? 1 : 0}:${goal.isWard ? 'w' : 'c'}`;
      if (gKey !== this.lastGoalKey) {
        this.lastGoalKey = gKey;
        this.moveStartPos.copy(this.curWorldPos);
        this.moveStartQuat.copy(this.curWorldQuat);
        this.moveStartScale = this.curScale;
        this.moveT = 0;
        this.moveDur = this.openT < 1 ? 0.94 : 0.78;
      }
      if (this.moveT < 1) {
        this.moveT = Math.min(1, this.moveT + dt / this.moveDur);
        const me = easeInOutCubic(this.moveT);
        this.curWorldPos.lerpVectors(this.moveStartPos, this.tmpGoalPos, me);
        this.curWorldQuat.slerpQuaternions(this.moveStartQuat, this.tmpGoalQuat, me);
        this.curScale = THREE.MathUtils.lerp(this.moveStartScale, goal.tgtScale, me);
      } else if (!this.isOpen) {
        this.curWorldPos.lerp(this.tmpGoalPos, Math.min(1, 7.5 * dt));
        this.curWorldQuat.slerp(this.tmpGoalQuat, Math.min(1, 7.5 * dt));
        this.curScale += (goal.tgtScale - this.curScale) * Math.min(1, 7.5 * dt);
      } else {
        // Snap dead-steady once settled so serif strokes never jitter across subpixels!
        this.curWorldPos.copy(this.tmpGoalPos);
        this.curWorldQuat.copy(this.tmpGoalQuat);
        this.curScale = goal.tgtScale;
      }

      this.group.visible = true;
      this.group.position.copy(this.curWorldPos);
      this.group.quaternion.copy(this.curWorldQuat);
      this.group.scale.setScalar(this.curScale);
    } else {
      const { focalPx: fp, tgtX, tgtY, tgtZ, tgtRotY, tgtRotX, tgtScale } = this.computeClassicTarget(camera, vw, vh);
      focalPx = fp;
      activeRotYDeg = tgtRotY * (180 / Math.PI);
      this.curX += (tgtX - this.curX) * kMove;
      this.curY += (tgtY - this.curY) * kMove;
      this.curZ += (tgtZ - this.curZ) * kMove;
      this.curRotY += (tgtRotY - this.curRotY) * kMove;
      this.curRotX += (tgtRotX - this.curRotX) * kMove;
      this.curScale += (tgtScale - this.curScale) * kMove;

      this.group.visible = this.openAmt > 0.015;
      if (!this.group.visible) {
        return {
          leftPx: vw / 2, topPx: vh / 2, widthPx: 0, heightPx: 0,
          rotYDeg: 0, rotXDeg: 0, wingDeg: 0, flipping: false, flipDir: 1, flipProgress: 0,
          opacity: 0, interactive: false, perspPx: focalPx,
          closedLeftPx: 0, closedTopPx: 0, closedSizePx: 0, closedVisible: false,
        };
      }

      this.group.position.set(this.curX, this.curY, this.curZ).applyQuaternion(camera.quaternion).add(camera.position);
      this.group.quaternion.copy(camera.quaternion);
      this.group.rotateY(this.curRotY);
      this.group.rotateX(this.curRotX);
      this.group.scale.setScalar(this.curScale);
    }

    const sMat = this.shadowPlane.material as THREE.MeshBasicMaterial;
    sMat.opacity = THREE.MathUtils.clamp((this.openAmt - 0.35) / 0.65, 0, 1) * 0.42;

    // Show swallowtail ribbons, brass clasps & crimson tassel once book starts unfolding (pure vanilla look when closed!)
    const showOrnaments = this.openAmt > 0.25;
    for (const rm of this.ribbonMeshes) rm.visible = showOrnaments;
    for (const cm of this.claspMeshes) cm.visible = showOrnaments;
    this.tailRibbon.visible = showOrnaments;
    this.shadowPlane.visible = showOrnaments;

    // Sculpted open-V resting book angle (~5.4°); on Home hover peek spreads partway open like vanilla Minecraft!
    const restWing = 0.095;
    const effectiveOpen = Math.max(this.openAmt, this.peekAmt * 0.88);
    const closedAngle = (1 - effectiveOpen) * (Math.PI * 0.47) + effectiveOpen * restWing;
    this.leftWing.rotation.y = closedAngle;
    this.rightWing.rotation.y = -closedAngle;

    // Gentle living sway on the hanging crimson silk bookmark tail
    this.tailRibbon.rotation.z = Math.sin(this.clockT * 1.45) * 0.055;

    // Keep left & right page top surfaces locked exactly at (0, y, 0) so resting pages & turning leaf NEVER separate or snap!
    const chIdx = CHAPTER_ORDER.indexOf(this.pendingChapter);
    const fixedThick = 0.072;
    this.leftStack.scale.z = fixedThick;
    this.leftStack.position.set(-PAGE_W / 2 + 0.002, 0, -fixedThick / 2);
    this.rightStack.scale.z = fixedThick;
    this.rightStack.position.set(PAGE_W / 2 - 0.002, 0, -fixedThick / 2);
    this.leftPage.position.z = 0;
    this.rightPage.position.z = 0;

    // Pull active chapter's swallowtail bookmark ribbon higher (and subtly lift hovered ribbon)!
    for (let i = 0; i < this.ribbonMeshes.length; i++) {
      const raise = i === chIdx ? -0.012 : i === this.onRibbonHover ? 0.004 : 0.022;
      const targetRibY = PAGE_H / 2 - raise;
      this.ribbonMeshes[i].position.y += (targetRibY - this.ribbonMeshes[i].position.y) * Math.min(1, 12 * dt);
    }

    // Advance flip timer and physically curl the REAL 24x8 WebGL turning leaf carrying actual printed UI!
    if (this.flipping) {
      this.flipT += dt / this.flipDuration;
      if (this.flipT >= 1) {
        this.flipping = false;
        this.flipGroup.visible = false;
        this.activeChapter = this.pendingChapter;
        this.applyRestChapter(this.activeChapter);
        this.onFlipEnd?.();
      } else if (this.diegeticMode) {
        const p = this.flipDir === 1 ? this.flipT : 1 - this.flipT;
        this.deformFlipLeaf(p, 0.0012);
        this.flipGroup.visible = this.openAmt > 0.25;
      } else {
        this.flipGroup.visible = false;
      }
    } else {
      this.settleFade += (1 - this.settleFade) * Math.min(1, 10 * dt);
    }

    // Project exact open spread bounds to screen pixels so ink HTML aligns corner-to-corner!
    this.group.updateMatrixWorld(true);
    const pageZ = 0.012;
    this.tmpCamInv.copy(camera.quaternion).invert();
    this.tmpC.set(0, 0, pageZ).applyMatrix4(this.group.matrixWorld).sub(camera.position).applyQuaternion(this.tmpCamInv);

    const zC = Math.max(0.2, -this.tmpC.z);
    const cx = vw / 2 + (this.tmpC.x / zC) * focalPx;
    const cy = vh / 2 - (this.tmpC.y / zC) * focalPx;

    const widthPx = (SPREAD_W * this.curScale / zC) * focalPx;
    const heightPx = (SPREAD_H * this.curScale / zC) * focalPx;

    // Keep real text ALWAYS visible on the pages while flipping (zero blank flash!).
    const settledOpacity = this.isOpen
      ? Math.max(0, Math.min(1, (this.openAmt - 0.58) / 0.36))
      : 0;

    // Closed spinning book click hotspot (Home screen in Enchanting Table mode)
    const closedVisible = this.enchantMode && !this.isOpen && this.tmpC.z < -0.5;
    const closedSizePx = closedVisible ? Math.max(58, (0.95 / zC) * focalPx) : 0;

    return {
      leftPx: cx,
      topPx: cy,
      widthPx,
      heightPx,
      rotYDeg: activeRotYDeg,
      rotXDeg: activeRotXDeg,
      wingDeg: closedAngle * (180 / Math.PI),
      flipping: this.flipping,
      flipDir: this.flipDir,
      flipProgress: this.flipping ? this.flipT : 0,
      opacity: settledOpacity,
      interactive: !this.flipping && settledOpacity > 0.55,
      perspPx: focalPx,
      closedLeftPx: cx,
      closedTopPx: cy,
      closedSizePx,
      closedVisible,
    };
  }

  dispose() {
    this.disposed = true;
    this.leatherTex.dispose();
    this.edgeTex.dispose();
    this.shadowTex.dispose();
    this.leftLiveTex.dispose();
    this.rightLiveTex.dispose();
    this.flipFrontLiveTex.dispose();
    this.flipBackLiveTex.dispose();
    this.blankLeftTex.dispose();
    this.blankRightTex.dispose();
    this.extraTextures.forEach((t) => t.dispose());
    this.restTexCache.forEach((t) => t.dispose());
    this.turnTexCache.forEach((t) => t.dispose());
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (m instanceof THREE.Material) m.dispose();
      }
    });
  }
}
