/**
 * Book3D — Genuine physical 3D Minecraft leather-bound tome with:
 *   - Stitched dark leather covers, rounded spine hinge & brass corner clasps
 *   - Dynamic left/right stacked parchment thickness driven by active chapter index
 *   - Cloth bookmark ribbons peeking out of the page block
 *   - Real vertex-bent curved 3D turning page with distinct front/back CanvasTextures
 *   - Painted parchment grain, ruling lines, spine crease AO & ink chapter sketches
 *
 * Zero external image dependencies, zero extra shadow maps, fog-free crisp lighting.
 */
import * as THREE from 'three';

export type BookChapter = 'builds' | 'servers' | 'friends' | 'wardrobe' | 'options';

const CHAPTER_ORDER: BookChapter[] = ['builds', 'servers', 'friends', 'wardrobe', 'options'];

const CHAPTER_META: Record<BookChapter, { title: string; eyebrow: string; accent: string; glyph: 'anvil' | 'compass' | 'heart' | 'armor' | 'quill' }> = {
  builds:   { title: 'Сборки',    eyebrow: 'Глава I',   accent: '#3c7a26', glyph: 'anvil' },
  servers:  { title: 'Серверы',   eyebrow: 'Глава II',  accent: '#2e648f', glyph: 'compass' },
  friends:  { title: 'Друзья',    eyebrow: 'Глава III', accent: '#9e322c', glyph: 'heart' },
  wardrobe: { title: 'Гардероб',  eyebrow: 'Глава IV',  accent: '#8f6224', glyph: 'armor' },
  options:  { title: 'Настройки', eyebrow: 'Глава V',   accent: '#594230', glyph: 'quill' },
};

// Book physical dimensions (meters in local camera-aligned space)
export const PAGE_W = 0.62;
export const PAGE_H = 0.78;
export const SPREAD_W = PAGE_W * 2;
export const SPREAD_H = PAGE_H;

const COVER_PAD_X = 0.045;
const COVER_PAD_Y = 0.042;
const COVER_T = 0.022;
const MAX_STACK_T = 0.058;

function makeLeatherTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#4a2617';
  c.fillRect(0, 0, 256, 256);

  // Subtle Minecraft-style pixel leather grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const v = rand();
      if (v > 0.72) {
        c.fillStyle = 'rgba(255, 200, 145, 0.07)';
        c.fillRect(x, y, 4, 4);
      } else if (v < 0.28) {
        c.fillStyle = 'rgba(18, 6, 2, 0.14)';
        c.fillRect(x, y, 4, 4);
      }
    }
  }
  // Stitched gold-amber border
  c.strokeStyle = 'rgba(218, 174, 98, 0.55)';
  c.lineWidth = 3;
  c.setLineDash([8, 6]);
  c.strokeRect(14, 14, 228, 228);
  c.setLineDash([]);
  // Inner subtle debossed seam
  c.strokeStyle = 'rgba(20, 8, 4, 0.42)';
  c.lineWidth = 2;
  c.strokeRect(22, 22, 212, 212);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function makePageEdgesTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#d4bf92';
  c.fillRect(0, 0, 64, 128);
  for (let x = 0; x < 64; x += 4) {
    c.fillStyle = x % 8 === 0 ? 'rgba(92, 62, 28, 0.22)' : 'rgba(255, 245, 215, 0.18)';
    c.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function drawGlyph(c: CanvasRenderingContext2D, glyph: string, cx: number, cy: number, color: string) {
  c.save();
  c.fillStyle = color;
  c.globalAlpha = 0.20;
  const px = 6;
  const drawGrid = (rows: string[]) => {
    const h = rows.length * px;
    const w = rows[0].length * px;
    const ox = cx - w / 2;
    const oy = cy - h / 2;
    rows.forEach((r, ry) => {
      for (let rx = 0; rx < r.length; rx++) {
        if (r[rx] === '#') c.fillRect(ox + rx * px, oy + ry * px, px, px);
      }
    });
  };
  if (glyph === 'anvil') {
    drawGrid([
      '  ######  ',
      ' ######## ',
      '##########',
      '  ######  ',
      '   ####   ',
      '  ######  ',
      ' ######## ',
    ]);
  } else if (glyph === 'compass') {
    drawGrid([
      '   ####   ',
      ' ##    ## ',
      '#   ##   #',
      '#  ####  #',
      '#   ##   #',
      ' ##    ## ',
      '   ####   ',
    ]);
  } else if (glyph === 'heart') {
    drawGrid([
      ' ##  ## ',
      '########',
      '########',
      ' ###### ',
      '  ####  ',
      '   ##   ',
    ]);
  } else if (glyph === 'armor') {
    drawGrid([
      '###  ###',
      '########',
      '########',
      ' ###### ',
      ' ###### ',
      ' ###### ',
      ' ##  ## ',
    ]);
  } else {
    drawGrid([
      '      ##',
      '     ###',
      '    ### ',
      '   ###  ',
      '  ###   ',
      ' ###    ',
      '###     ',
      '#       ',
    ]);
  }
  c.restore();
}

function makeParchmentCanvas(side: 'left' | 'right', chapter: BookChapter, detailed: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 640;
  const c = cv.getContext('2d')!;
  const meta = CHAPTER_META[chapter];

  // Warm Minecraft Book & Quill parchment gradient
  const baseGrad = c.createLinearGradient(side === 'left' ? 0 : 512, 0, side === 'left' ? 512 : 0, 0);
  baseGrad.addColorStop(0.0, '#dec898');
  baseGrad.addColorStop(0.14, '#ead9b0');
  baseGrad.addColorStop(0.76, '#f1e4c0');
  baseGrad.addColorStop(0.92, '#dec896');
  baseGrad.addColorStop(1.0, '#ad905e'); // natural spine crease ambient shadow!
  c.fillStyle = baseGrad;
  c.fillRect(0, 0, 512, 640);

  // Pixel parchment paper tooth
  let seed = (side === 'left' ? 91 : 47) + CHAPTER_ORDER.indexOf(chapter) * 313;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < 640; y += 6) {
    for (let x = 0; x < 512; x += 6) {
      const v = rand();
      if (v > 0.80) {
        c.fillStyle = 'rgba(255, 250, 232, 0.20)';
        c.fillRect(x, y, 6, 6);
      } else if (v < 0.16) {
        c.fillStyle = 'rgba(130, 94, 48, 0.08)';
        c.fillRect(x, y, 6, 6);
      }
    }
  }

  // Subtle aged edge vignette (top/bottom)
  const vGrad = c.createLinearGradient(0, 0, 0, 640);
  vGrad.addColorStop(0.0, 'rgba(116, 80, 38, 0.20)');
  vGrad.addColorStop(0.08, 'rgba(116, 80, 38, 0.0)');
  vGrad.addColorStop(0.92, 'rgba(116, 80, 38, 0.0)');
  vGrad.addColorStop(1.0, 'rgba(116, 80, 38, 0.24)');
  c.fillStyle = vGrad;
  c.fillRect(0, 0, 512, 640);

  // Delicate double ink frame corner ornaments
  c.strokeStyle = 'rgba(92, 62, 34, 0.22)';
  c.lineWidth = 2;
  const mx = side === 'left' ? 30 : 22;
  const mw = 460;
  c.strokeRect(mx, 28, mw, 584);

  // Corner brass-ink pixel ticks
  c.fillStyle = meta.accent;
  c.globalAlpha = 0.52;
  for (const [cx, cy] of [[mx, 28], [mx + mw - 8, 28], [mx, 604], [mx + mw - 8, 604]]) {
    c.fillRect(cx, cy, 8, 8);
  }
  c.globalAlpha = 1;

  // Hand-drawn horizontal faint ink lines for turning-page realism!
  if (detailed) {
    c.strokeStyle = 'rgba(92, 62, 34, 0.14)';
    c.lineWidth = 1.5;
    for (let ly = 148; ly <= 548; ly += 36) {
      c.beginPath();
      c.moveTo(mx + 26, ly);
      c.lineTo(mx + mw - 26, ly);
      c.stroke();
    }
    if (side === 'left') {
      drawGlyph(c, meta.glyph, 256, 330, meta.accent);
      c.fillStyle = 'rgba(72, 46, 22, 0.72)';
      c.font = '700 20px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(meta.eyebrow.toUpperCase(), 256, 98);
      c.fillStyle = '#2a1a0e';
      c.font = '800 44px system-ui, sans-serif';
      c.fillText(meta.title, 256, 146);
    } else {
      c.fillStyle = 'rgba(72, 46, 22, 0.45)';
      c.font = '600 18px system-ui, sans-serif';
      c.textAlign = 'center';
      for (let i = 0; i < 6; i++) {
        c.fillStyle = 'rgba(72, 46, 22, 0.18)';
        c.fillRect(mx + 40, 174 + i * 56, 220 + (i % 3) * 62, 10);
        c.fillRect(mx + 40, 194 + i * 56, 150 + (i % 2) * 88, 7);
      }
    }
  } else {
    // Subtle corner ornament + page number on resting pages so native ink HTML reads ultra-clean!
    c.fillStyle = 'rgba(92, 62, 34, 0.48)';
    c.font = '600 15px system-ui, sans-serif';
    c.textAlign = side === 'left' ? 'left' : 'right';
    const pgNum = CHAPTER_ORDER.indexOf(chapter) * 2 + (side === 'left' ? 1 : 2);
    c.fillText(String(pgNum), side === 'left' ? mx + 20 : mx + mw - 20, 594);
    if (side === 'left') {
      drawGlyph(c, meta.glyph, 256, 520, meta.accent);
    }
  }

  return cv;
}

export interface BookFrameInfo {
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  rotYDeg: number;
  opacity: number;
  interactive: boolean;
  perspPx: number;
}

export class Book3D {
  readonly group = new THREE.Group();

  private leftWing = new THREE.Group();
  private rightWing = new THREE.Group();
  private spineMesh: THREE.Mesh;
  private leftStack: THREE.Mesh;
  private rightStack: THREE.Mesh;
  private leftPage: THREE.Mesh;
  private rightPage: THREE.Mesh;
  private ribbonMeshes: THREE.Mesh[] = [];
  private bookLight: THREE.PointLight;
  private bookHemi: THREE.HemisphereLight;

  // Curved 3D turning leaf (two back-to-back bent sheets so front/back inks never clash!)
  private flipGroup = new THREE.Group();
  private flipFront: THREE.Mesh;
  private flipBack: THREE.Mesh;
  private flipFrontGeo: THREE.PlaneGeometry;
  private flipBackGeo: THREE.PlaneGeometry;
  private flipFrontBaseX: Float32Array;
  private flipBackBaseX: Float32Array;

  private leatherTex: THREE.CanvasTexture;
  private edgeTex: THREE.CanvasTexture;
  private restTexCache = new Map<string, THREE.CanvasTexture>();
  private turnTexCache = new Map<string, THREE.CanvasTexture>();

  private activeChapter: BookChapter = 'builds';
  private isOpen = false;
  private openAmt = 0; // 0 = closed & lowered, 1 = open in hands
  private curX = 0;
  private curY = -1.6;
  private curZ = -1.56;
  private curRotY = 0;
  private curRotX = 0.55;
  private curScale = 1;

  // Page-flip animation state
  private flipping = false;
  private flipT = 0;
  private flipDir: 1 | -1 = 1;
  private flipDuration = 0.44;
  private pendingChapter: BookChapter = 'builds';
  private settleFade = 1;

  // Reusable projection temporaries
  private tmpTL = new THREE.Vector3();
  private tmpTR = new THREE.Vector3();
  private tmpBL = new THREE.Vector3();
  private tmpC = new THREE.Vector3();
  private tmpCamInv = new THREE.Quaternion();

  constructor() {
    this.leatherTex = makeLeatherTexture();
    this.edgeTex = makePageEdgesTexture();

    const leatherMat = new THREE.MeshStandardMaterial({
      map: this.leatherTex,
      roughness: 0.84,
      metalness: 0.08,
      emissive: new THREE.Color('#2b150b'),
      emissiveIntensity: 0.35,
      fog: false,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a44d,
      roughness: 0.35,
      metalness: 0.78,
      emissive: new THREE.Color('#6b4d18'),
      emissiveIntensity: 0.32,
      fog: false,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      map: this.edgeTex,
      roughness: 0.92,
      metalness: 0,
      emissive: new THREE.Color('#b09464'),
      emissiveIntensity: 0.38,
      fog: false,
    });

    // Center rounded leather spine
    this.spineMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, PAGE_H + COVER_PAD_Y * 2, COVER_T * 1.1),
      leatherMat
    );
    this.spineMesh.position.set(0, 0, -0.02);
    this.group.add(this.spineMesh);

    // Left cover wing (pivots around spine x=0)
    this.group.add(this.leftWing);
    const lCover = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_W + COVER_PAD_X, PAGE_H + COVER_PAD_Y * 2, COVER_T),
      leatherMat
    );
    lCover.position.set(-(PAGE_W + COVER_PAD_X) / 2, 0, -COVER_T / 2);
    this.leftWing.add(lCover);
    this.addCornerClasps(this.leftWing, -1, brassMat);

    // Right cover wing (pivots around spine x=0)
    this.group.add(this.rightWing);
    const rCover = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_W + COVER_PAD_X, PAGE_H + COVER_PAD_Y * 2, COVER_T),
      leatherMat
    );
    rCover.position.set((PAGE_W + COVER_PAD_X) / 2, 0, -COVER_T / 2);
    this.rightWing.add(rCover);
    this.addCornerClasps(this.rightWing, 1, brassMat);

    // Dynamic stacked page blocks (thickness changes with chapter progress!)
    this.leftStack = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W, PAGE_H, 1), edgeMat);
    this.leftWing.add(this.leftStack);

    this.rightStack = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W, PAGE_H, 1), edgeMat);
    this.rightWing.add(this.rightStack);

    // Subtle arched resting page planes sitting cleanly on top of left & right stacks
    const makeRestingPage = (side: 'left' | 'right') => {
      const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 16, 1);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const u = (x + PAGE_W / 2) / PAGE_W; // 0..1
        // Arch gently up away from the spine (subtle so flat ink HTML hugs the paper cleanly!)
        const spineU = side === 'left' ? 1 - u : u;
        const arch = Math.sin(spineU * Math.PI) * 0.010;
        pos.setZ(i, arch);
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        map: this.getRestTex(side, 'builds'),
        emissiveMap: this.getRestTex(side, 'builds'),
        emissive: new THREE.Color('#fff0d2'),
        emissiveIntensity: 0.56,
        roughness: 0.90,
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

    // Soft warm candle-lit reading light attached locally inside bookScene (zero bleed onto world, works at every hour!)
    this.bookHemi = new THREE.HemisphereLight(0xfff4df, 0x705131, 0.92);
    this.group.add(this.bookHemi);
    this.bookLight = new THREE.PointLight(0xffdfb0, 1.35, 6.0, 1.2);
    this.bookLight.position.set(-0.35, 0.55, 1.25);
    this.group.add(this.bookLight);

    // 5 colorful cloth bookmark ribbons peeking out of the top edge (matching the 5 chapters!)
    const ribbonColors = ['#3c8527', '#2e72a6', '#b0352d', '#d89b3c', '#7c624d'];
    ribbonColors.forEach((col, i) => {
      const rm = new THREE.Mesh(
        new THREE.BoxGeometry(0.056, 0.095, 0.008),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.34,
          roughness: 0.85,
          fog: false,
        })
      );
      rm.position.set(0.14 + i * 0.095, PAGE_H / 2 + 0.032, 0.008);
      this.rightWing.add(rm);
      this.ribbonMeshes.push(rm);
    });

    // Hanging crimson silk tassel ribbon emerging from the bottom center spine!
    const tasselMat = new THREE.MeshStandardMaterial({
      color: '#9e322c',
      emissive: '#6e1e19',
      emissiveIntensity: 0.32,
      roughness: 0.82,
      fog: false,
    });
    const tassel = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.145, 0.007), tasselMat);
    tassel.position.set(0, -(PAGE_H / 2 + 0.055), -0.002);
    this.group.add(tassel);

    // Real vertex-bent 3D turning page sheet (front & back faces back-to-back!)
    const segs = 22;
    this.flipFrontGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, segs, 1);
    this.flipFrontGeo.translate(PAGE_W / 2, 0, 0);
    this.flipFrontBaseX = new Float32Array(this.flipFrontGeo.attributes.position.count);
    for (let i = 0; i < this.flipFrontBaseX.length; i++) {
      this.flipFrontBaseX[i] = this.flipFrontGeo.attributes.position.getX(i);
    }

    this.flipBackGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, segs, 1);
    this.flipBackGeo.rotateY(Math.PI);
    this.flipBackGeo.translate(PAGE_W / 2, 0, 0);
    this.flipBackBaseX = new Float32Array(this.flipBackGeo.attributes.position.count);
    for (let i = 0; i < this.flipBackBaseX.length; i++) {
      this.flipBackBaseX[i] = this.flipBackGeo.attributes.position.getX(i);
    }

    const frontMat = new THREE.MeshStandardMaterial({
      map: this.getTurnTex('right', 'builds'),
      emissiveMap: this.getTurnTex('right', 'builds'),
      emissive: new THREE.Color('#fff0d2'),
      emissiveIntensity: 0.56,
      roughness: 0.88,
      metalness: 0,
      side: THREE.FrontSide,
      fog: false,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: this.getTurnTex('left', 'servers'),
      emissiveMap: this.getTurnTex('left', 'servers'),
      emissive: new THREE.Color('#fff0d2'),
      emissiveIntensity: 0.56,
      roughness: 0.88,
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

  private addCornerClasps(wing: THREE.Group, dir: 1 | -1, mat: THREE.Material) {
    const hw = PAGE_W + COVER_PAD_X;
    const hh = PAGE_H / 2 + COVER_PAD_Y;
    const s = 0.055;
    for (const sy of [-1, 1]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(s, s, COVER_T + 0.008), mat);
      clasp.position.set(dir * (hw - s / 2 + 0.004), sy * (hh - s / 2 + 0.004), -COVER_T / 2);
      wing.add(clasp);
    }
  }

  private getRestTex(side: 'left' | 'right', ch: BookChapter): THREE.CanvasTexture {
    const k = `${side}:${ch}`;
    let tex = this.restTexCache.get(k);
    if (!tex) {
      tex = new THREE.CanvasTexture(makeParchmentCanvas(side, ch, false));
      tex.colorSpace = THREE.SRGBColorSpace;
      this.restTexCache.set(k, tex);
    }
    return tex;
  }

  private getTurnTex(side: 'left' | 'right', ch: BookChapter): THREE.CanvasTexture {
    const k = `${side}:${ch}`;
    let tex = this.turnTexCache.get(k);
    if (!tex) {
      tex = new THREE.CanvasTexture(makeParchmentCanvas(side, ch, true));
      tex.colorSpace = THREE.SRGBColorSpace;
      this.turnTexCache.set(k, tex);
    }
    return tex;
  }

  private applyRestChapter(ch: BookChapter) {
    const lMat = this.leftPage.material as THREE.MeshStandardMaterial;
    const rMat = this.rightPage.material as THREE.MeshStandardMaterial;
    const lt = this.getRestTex('left', ch);
    const rt = this.getRestTex('right', ch);
    lMat.map = lMat.emissiveMap = lt;
    rMat.map = rMat.emissiveMap = rt;
    lMat.needsUpdate = true;
    rMat.needsUpdate = true;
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
      const i0 = CHAPTER_ORDER.indexOf(this.activeChapter);
      const i1 = CHAPTER_ORDER.indexOf(next);
      const dir: 1 | -1 = i1 >= i0 ? 1 : -1;
      this.startFlip(this.activeChapter, next, dir);
    }
  }

  startFlip(fromCh: BookChapter, toCh: BookChapter, dir: 1 | -1) {
    this.pendingChapter = toCh;
    this.flipDir = dir;
    this.flipT = 0;
    this.flipping = true;
    this.settleFade = 0;

    const fMat = this.flipFront.material as THREE.MeshStandardMaterial;
    const bMat = this.flipBack.material as THREE.MeshStandardMaterial;

    if (dir === 1) {
      // Forward: turning leaf lifts from right page -> reveals new right page underneath!
      fMat.map = fMat.emissiveMap = this.getTurnTex('right', fromCh);
      bMat.map = bMat.emissiveMap = this.getTurnTex('left', toCh);
      const rMat = this.rightPage.material as THREE.MeshStandardMaterial;
      rMat.map = rMat.emissiveMap = this.getRestTex('right', toCh);
      rMat.needsUpdate = true;
    } else {
      // Backward: turning leaf lifts from left page -> reveals new left page underneath!
      fMat.map = fMat.emissiveMap = this.getTurnTex('right', toCh);
      bMat.map = bMat.emissiveMap = this.getTurnTex('left', fromCh);
      const lMat = this.leftPage.material as THREE.MeshStandardMaterial;
      lMat.map = lMat.emissiveMap = this.getRestTex('left', toCh);
      lMat.needsUpdate = true;
    }
    fMat.needsUpdate = true;
    bMat.needsUpdate = true;
    this.flipGroup.visible = true;
  }

  triggerMiniFlip(dir: 1 | -1) {
    if (!this.isOpen || this.flipping) return;
    this.startFlip(this.activeChapter, this.activeChapter, dir);
  }

  private deformFlipLeaf(progress: number, stackOffsetZ: number) {
    // Smooth S-curve with snappy launch & soft paper settle
    const eased = progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    const angle = eased * Math.PI; // 0 = flat right, PI = flat left
    // Outer edge trails behind spine pull direction for natural paper drag
    const curlAmp = -this.flipDir * Math.sin(eased * Math.PI) * 0.26;

    const deform = (geo: THREE.PlaneGeometry, baseX: Float32Array, zBias: number) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = baseX[i];
        const u = bx / PAGE_W; // 0 at spine, 1 at outer edge
        // Hinged arc around spine + natural trailing curl + gentle normal separation (zero Z-fighting!)
        const theta = angle + curlAmp * u;
        const nx = Math.cos(theta) * bx - Math.sin(theta) * zBias;
        const nz = Math.sin(theta) * bx + Math.cos(theta) * zBias + stackOffsetZ + Math.sin(u * Math.PI) * 0.015;
        pos.setX(i, nx);
        pos.setZ(i, nz);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };

    deform(this.flipFrontGeo, this.flipFrontBaseX, 0.0025);
    deform(this.flipBackGeo, this.flipBackBaseX, -0.0025);
  }

  snapToTarget(camera: THREE.PerspectiveCamera, vw: number, vh: number): BookFrameInfo {
    this.openAmt = this.isOpen ? 1 : 0;
    this.flipping = false;
    this.flipGroup.visible = false;
    this.settleFade = 1;
    this.activeChapter = this.pendingChapter;
    if (this.isOpen) this.applyRestChapter(this.activeChapter);
    const isWard = this.isOpen && this.pendingChapter === 'wardrobe';
    const focalPx = (vh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const baseZ = isWard ? -1.72 : -1.48;
    const baseW = (SPREAD_W / Math.abs(baseZ)) * focalPx;
    const fitScale = Math.min(1.08, Math.max(0.72, ((isWard ? 0.56 : 0.78) * vw) / Math.max(1, baseW)));
    this.curX = isWard ? -0.35 : 0.0;
    this.curY = this.isOpen ? 0.015 : -1.55;
    this.curZ = this.isOpen ? baseZ : -1.42;
    this.curRotY = isWard ? 0.14 : 0.0;
    this.curRotX = this.isOpen ? -0.025 : 0.62;
    this.curScale = this.isOpen ? fitScale : 0.88;
    return this.update(0.016, camera, vw, vh);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, vw: number, vh: number): BookFrameInfo {
    const kOpen = 1 - Math.exp(-7.5 * dt);
    const kMove = 1 - Math.exp(-6.2 * dt);

    const tgtOpen = this.isOpen ? 1 : 0;
    this.openAmt += (tgtOpen - this.openAmt) * kOpen;

    // Fit cleanly on narrow or wide screens; on Wardrobe slide book left so Steve stands unobstructed on right!
    const isWard = this.isOpen && this.pendingChapter === 'wardrobe';
    const focalPx = (vh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const baseZ = isWard ? -1.72 : -1.48;
    const baseW = (SPREAD_W / Math.abs(baseZ)) * focalPx;
    const baseH = (SPREAD_H / Math.abs(baseZ)) * focalPx;
    // Clamp by both viewport width AND height (clearing TopNav 44px + Dock 54px + leather cover lip!)
    const maxWFrac = isWard ? 0.56 : 0.82;
    const fitScale = Math.min(
      1.10,
      Math.max(0.68, Math.min((vw * maxWFrac) / Math.max(1, baseW), (vh * 0.70) / Math.max(1, baseH)))
    );

    const tgtX = isWard ? -0.35 : 0.0;
    const tgtY = this.isOpen ? 0.015 : -1.55;
    const tgtZ = this.isOpen ? baseZ : -1.42;
    const tgtRotY = isWard ? 0.14 : 0.0;
    const tgtRotX = this.isOpen ? -0.025 : 0.62;
    const tgtScale = this.isOpen ? fitScale : 0.88;

    this.curX += (tgtX - this.curX) * kMove;
    this.curY += (tgtY - this.curY) * kMove;
    this.curZ += (tgtZ - this.curZ) * kMove;
    this.curRotY += (tgtRotY - this.curRotY) * kMove;
    this.curRotX += (tgtRotX - this.curRotX) * kMove;
    this.curScale += (tgtScale - this.curScale) * kMove;

    this.group.visible = this.openAmt > 0.015;
    if (!this.group.visible) {
      return { leftPx: vw / 2, topPx: vh / 2, widthPx: 0, heightPx: 0, rotYDeg: 0, opacity: 0, interactive: false, perspPx: 900 };
    }

    // Place book directly in camera space (tracks camera smoothly with zero lag & zero drift)
    this.group.position.set(this.curX, this.curY, this.curZ).applyQuaternion(camera.quaternion).add(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.group.rotateY(this.curRotY);
    this.group.rotateX(this.curRotX);
    this.group.scale.setScalar(this.curScale);

    // Swing covers open smoothly when lifting from Home
    const closedAngle = (1 - this.openAmt) * (Math.PI * 0.46);
    this.leftWing.rotation.y = closedAngle;
    this.rightWing.rotation.y = -closedAngle;

    // Dynamic page-stack thickness reflecting active chapter position
    const chIdx = CHAPTER_ORDER.indexOf(this.pendingChapter);
    const ratio = chIdx / Math.max(1, CHAPTER_ORDER.length - 1);
    const lThick = 0.014 + ratio * (MAX_STACK_T - 0.014);
    const rThick = 0.014 + (1 - ratio) * (MAX_STACK_T - 0.014);
    this.leftStack.scale.z = lThick;
    this.leftStack.position.set(-PAGE_W / 2, 0, lThick / 2);
    this.rightStack.scale.z = rThick;
    this.rightStack.position.set(PAGE_W / 2, 0, rThick / 2);
    this.leftPage.position.z = lThick + 0.002;
    this.rightPage.position.z = rThick + 0.002;

    // Pull active chapter's cloth bookmark ribbon slightly higher!
    for (let i = 0; i < this.ribbonMeshes.length; i++) {
      const targetRibY = PAGE_H / 2 + (i === chIdx ? 0.056 : 0.028);
      this.ribbonMeshes[i].position.y += (targetRibY - this.ribbonMeshes[i].position.y) * Math.min(1, 10 * dt);
    }

    // Update curved 3D page flip
    if (this.flipping) {
      this.flipT += dt / this.flipDuration;
      if (this.flipT >= 1) {
        this.flipping = false;
        this.flipGroup.visible = false;
        this.activeChapter = this.pendingChapter;
        this.applyRestChapter(this.activeChapter);
      } else {
        const progress = this.flipDir === 1 ? this.flipT : 1 - this.flipT;
        this.deformFlipLeaf(progress, Math.max(lThick, rThick) + 0.005);
      }
    } else {
      this.settleFade += (1 - this.settleFade) * Math.min(1, 10 * dt);
    }

    // Project exact open spread bounds to screen pixels so ink-on-parchment HTML aligns corner-to-corner!
    this.group.updateMatrixWorld(true);
    const pageZ = Math.max(lThick, rThick) + 0.012;
    this.tmpCamInv.copy(camera.quaternion).invert();

    const toScreen = (lx: number, ly: number, lz: number, out: THREE.Vector3) => {
      out.set(lx, ly, lz).applyMatrix4(this.group.matrixWorld).sub(camera.position).applyQuaternion(this.tmpCamInv);
      return out;
    };

    toScreen(0, 0, pageZ, this.tmpC);
    const zC = Math.max(0.2, -this.tmpC.z);
    const cx = vw / 2 + (this.tmpC.x / zC) * focalPx;
    const cy = vh / 2 - (this.tmpC.y / zC) * focalPx;

    toScreen(-PAGE_W, PAGE_H / 2, pageZ, this.tmpTL);
    toScreen(PAGE_W, PAGE_H / 2, pageZ, this.tmpTR);
    toScreen(-PAGE_W, -PAGE_H / 2, pageZ, this.tmpBL);

    const wWorld = SPREAD_W * this.curScale;
    const hWorld = SPREAD_H * this.curScale;
    const widthPx = (wWorld / zC) * focalPx;
    const heightPx = (hWorld / zC) * focalPx;

    const settledOpacity = this.isOpen && !this.flipping
      ? Math.max(0, Math.min(1, (this.openAmt - 0.55) / 0.42)) * this.settleFade
      : 0;

    return {
      leftPx: cx,
      topPx: cy,
      widthPx,
      heightPx,
      rotYDeg: this.curRotY * (180 / Math.PI),
      opacity: settledOpacity,
      interactive: settledOpacity > 0.65,
      perspPx: focalPx,
    };
  }

  dispose() {
    this.leatherTex.dispose();
    this.edgeTex.dispose();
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
