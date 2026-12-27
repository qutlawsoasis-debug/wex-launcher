/**
 * WexSign3D — Authentic Minecraft medieval guild signboard built using the
 * EXACT Mojang block textures extracted straight from wex_scene.glb (spruce_log,
 * mossy_cobblestone, cobblestone, smooth_stone, dark_oak_planks, spruce_planks,
 * lantern) plus a finely engraved gilded serif "WEX" wooden plaque and two
 * gently swaying iron lanterns with warm ambient wash.
 */
import * as THREE from 'three';

export interface WexSceneTextures {
  spruceLog?: THREE.Texture | null;
  spruceLogTop?: THREE.Texture | null;
  sprucePlanks?: THREE.Texture | null;
  darkOakPlanks?: THREE.Texture | null;
  cobble?: THREE.Texture | null;
  mossyCobble?: THREE.Texture | null;
  smoothStone?: THREE.Texture | null;
  lantern?: THREE.Texture | null;
  glowstone?: THREE.Texture | null;
}

function makeFallbackTex(hex: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 16;
  cv.height = 16;
  const c = cv.getContext('2d')!;
  c.fillStyle = hex;
  c.fillRect(0, 0, 16, 16);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  return t;
}

function clonePixelTex(src: THREE.Texture | null | undefined, fallbackHex: string, rx = 1, ry = 1): { tex: THREE.Texture; owned: boolean } {
  if (!src) return { tex: makeFallbackTex(fallbackHex), owned: true };
  const t = src.clone();
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return { tex: t, owned: true };
}

function makeCarvedPlaqueTextures(darkOakTex: THREE.Texture | null | undefined, maxAniso: number) {
  const W = 1024;
  const H = 384;
  const diffCv = document.createElement('canvas');
  diffCv.width = W;
  diffCv.height = H;
  const d = diffCv.getContext('2d')!;

  const emCv = document.createElement('canvas');
  emCv.width = W;
  emCv.height = H;
  const em = emCv.getContext('2d')!;
  em.fillStyle = '#000000';
  em.fillRect(0, 0, W, H);

  // Tile actual Mojang dark_oak_planks across the signboard surface if available!
  d.imageSmoothingEnabled = false;
  const img = darkOakTex?.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (img && ('width' in img ? img.width > 0 : false)) {
    const tile = 128;
    for (let y = 0; y < H; y += tile) {
      for (let x = 0; x < W; x += tile) {
        d.drawImage(img, x, y, tile, tile);
      }
    }
    // Slight rich dark stain so gold leaf pops warmly without looking flat
    d.fillStyle = 'rgba(20, 12, 6, 0.34)';
    d.fillRect(0, 0, W, H);
  } else {
    d.fillStyle = '#3b2615';
    d.fillRect(0, 0, W, H);
    d.strokeStyle = 'rgba(18, 10, 4, 0.45)';
    d.lineWidth = 4;
    for (let y = 64; y < H; y += 64) {
      d.beginPath(); d.moveTo(0, y); d.lineTo(W, y); d.stroke();
    }
  }
  d.imageSmoothingEnabled = true;

  // Warm edge vignette + wrought-iron border frame & corner rivets
  const vg = d.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, W * 0.56);
  vg.addColorStop(0, 'rgba(255, 204, 126, 0.08)');
  vg.addColorStop(0.75, 'rgba(14, 8, 4, 0.08)');
  vg.addColorStop(1, 'rgba(8, 5, 2, 0.52)');
  d.fillStyle = vg;
  d.fillRect(0, 0, W, H);

  // Carved inner gold filigree border
  d.strokeStyle = 'rgba(218, 174, 96, 0.55)';
  d.lineWidth = 4;
  d.strokeRect(28, 28, W - 56, H - 56);
  d.strokeStyle = 'rgba(24, 14, 6, 0.65)';
  d.lineWidth = 2;
  d.strokeRect(34, 34, W - 70, H - 70);

  // Corner iron rivets
  const drawRivet = (rx: number, ry: number) => {
    d.fillStyle = '#202226';
    d.beginPath(); d.arc(rx, ry, 11, 0, Math.PI * 2); d.fill();
    d.fillStyle = '#6e737d';
    d.beginPath(); d.arc(rx - 3, ry - 3, 4, 0, Math.PI * 2); d.fill();
  };
  drawRivet(52, 52); drawRivet(W - 52, 52); drawRivet(52, H - 52); drawRivet(W - 52, H - 52);

  // Subtle decorative engraved horizontal flourishes above & below lettering
  const drawFlourish = (fy: number) => {
    d.strokeStyle = 'rgba(222, 178, 98, 0.58)';
    d.lineWidth = 2.5;
    d.beginPath(); d.moveTo(220, fy); d.lineTo(W / 2 - 28, fy); d.stroke();
    d.beginPath(); d.moveTo(W / 2 + 28, fy); d.lineTo(W - 220, fy); d.stroke();
    d.fillStyle = '#e7be6d';
    d.beginPath();
    d.moveTo(W / 2, fy - 9); d.lineTo(W / 2 + 11, fy); d.lineTo(W / 2, fy + 9); d.lineTo(W / 2 - 11, fy);
    d.closePath(); d.fill();
  };
  drawFlourish(82);
  drawFlourish(H - 82);

  // Engraved gilded serif "W E X" (real medieval guild lettering — crisp, timeless, zero blocky neon!)
  const font = "700 176px Georgia, Cambria, 'Palatino Linotype', 'Times New Roman', serif";
  const drawSpaced = (ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, gap: number) => {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    let x = cx - total / 2;
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], x + widths[i] / 2, cy);
      x += widths[i] + gap;
    }
  };

  // Deep chiseled shadow groove behind gold leaf
  d.fillStyle = 'rgba(12, 6, 2, 0.85)';
  drawSpaced(d, 'WEX', W / 2 + 4, H / 2 + 9, 44);
  d.fillStyle = 'rgba(32, 18, 6, 0.90)';
  drawSpaced(d, 'WEX', W / 2, H / 2 + 5, 44);

  // Brushed gold leaf face gradient
  const gg = d.createLinearGradient(0, 95, 0, H - 95);
  gg.addColorStop(0.0, '#fbf0c6');
  gg.addColorStop(0.32, '#edd086');
  gg.addColorStop(0.66, '#ca9845');
  gg.addColorStop(1.0, '#8d6122');
  d.fillStyle = gg;
  drawSpaced(d, 'WEX', W / 2, H / 2 + 4, 44);

  // Subtle carved rim bevel along top strokes
  d.strokeStyle = 'rgba(255, 246, 210, 0.25)';
  d.lineWidth = 2;

  // Emissive mask ONLY on the gilded inscription + tiny diamond flourishes (gentle candlelight reflection!)
  em.fillStyle = '#d9a452';
  drawSpaced(em, 'WEX', W / 2, H / 2 + 4, 44);
  em.fillStyle = '#9c7232';
  em.beginPath();
  em.moveTo(W / 2, 73); em.lineTo(W / 2 + 11, 82); em.lineTo(W / 2, 91); em.lineTo(W / 2 - 11, 82);
  em.closePath(); em.fill();
  em.beginPath();
  em.moveTo(W / 2, H - 91); em.lineTo(W / 2 + 11, H - 82); em.lineTo(W / 2, H - 73); em.lineTo(W / 2 - 11, H - 82);
  em.closePath(); em.fill();

  const map = new THREE.CanvasTexture(diffCv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = maxAniso;

  const emissiveMap = new THREE.CanvasTexture(emCv);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.minFilter = THREE.LinearMipmapLinearFilter;
  emissiveMap.magFilter = THREE.LinearFilter;
  emissiveMap.anisotropy = maxAniso;

  return { map, emissiveMap };
}

function makeSoftShadowTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 32, 8, 64, 32, 62);
  g.addColorStop(0, 'rgba(6, 5, 4, 0.56)');
  g.addColorStop(0.65, 'rgba(6, 5, 4, 0.24)');
  g.addColorStop(1, 'rgba(6, 5, 4, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WexSign3D {
  readonly group = new THREE.Group();
  private plaqueMat: THREE.MeshStandardMaterial;
  private lanternCoreMat: THREE.MeshStandardMaterial;
  private lanternLight: THREE.PointLight;
  private lanterns: THREE.Group[] = [];
  private haloSprites: THREE.Sprite[] = [];
  private ownedTextures: THREE.Texture[] = [];

  constructor(src: WexSceneTextures, glowTex: THREE.CanvasTexture, maxAniso = 8) {
    const log = clonePixelTex(src.spruceLog, '#3d2a1b', 1, 2);
    const logTop = clonePixelTex(src.spruceLogTop, '#5e432c', 1, 1);
    const spruceP = clonePixelTex(src.sprucePlanks, '#6a4b2c', 4, 1);
    const darkOak = clonePixelTex(src.darkOakPlanks, '#3b2615', 3, 1);
    const cobble = clonePixelTex(src.cobble, '#6e6f72', 3, 1);
    const mossy = clonePixelTex(src.mossyCobble, '#5d6858', 4, 1);
    const smooth = clonePixelTex(src.smoothStone, '#8d8e91', 1, 1);
    const shadowTex = makeSoftShadowTex();
    const plaque = makeCarvedPlaqueTextures(src.darkOakPlanks, maxAniso);

    this.ownedTextures.push(
      log.tex, logTop.tex, spruceP.tex, darkOak.tex, cobble.tex, mossy.tex, smooth.tex,
      shadowTex, plaque.map, plaque.emissiveMap
    );

    const logSideMat = new THREE.MeshStandardMaterial({ map: log.tex, roughness: 0.94, metalness: 0 });
    const logTopMat = new THREE.MeshStandardMaterial({ map: logTop.tex, roughness: 0.94, metalness: 0 });
    const logMats = [logSideMat, logSideMat, logTopMat, logTopMat, logSideMat, logSideMat];
    const spruceMat = new THREE.MeshStandardMaterial({ map: spruceP.tex, roughness: 0.92, metalness: 0 });
    const darkOakMat = new THREE.MeshStandardMaterial({ map: darkOak.tex, roughness: 0.92, metalness: 0 });
    const cobbleMat = new THREE.MeshStandardMaterial({ map: cobble.tex, roughness: 0.95, metalness: 0 });
    const mossyMat = new THREE.MeshStandardMaterial({ map: mossy.tex, roughness: 0.95, metalness: 0 });
    const smoothMat = new THREE.MeshStandardMaterial({ map: smooth.tex, roughness: 0.90, metalness: 0 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.58, metalness: 0.72 });

    this.plaqueMat = new THREE.MeshStandardMaterial({
      map: plaque.map,
      emissiveMap: plaque.emissiveMap,
      emissive: new THREE.Color(0xffcc75),
      emissiveIntensity: 0.34,
      roughness: 0.72,
      metalness: 0.14,
    });

    this.lanternCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffda94,
      emissive: new THREE.Color(0xffc364),
      emissiveIntensity: 2.1,
      roughness: 0.35,
    });

    // Soft grounding contact shadow under the cobblestone base
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 2.3),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.015;
    this.group.add(sh);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material | THREE.Material[]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    // Authentic Minecraft stepped mossy cobblestone plinth (half-block proportions matching world texel scale!)
    addBox(4.8, 0.25, 1.15, 0, 0.125, 0, mossyMat);
    addBox(4.4, 0.25, 0.85, 0, 0.375, 0, cobbleMat);

    // Two real full-grain spruce_log pillars + smooth stone caps & iron lantern brackets
    for (const sx of [-2.0, 2.0]) {
      addBox(0.56, 0.35, 0.62, sx, 0.675, 0, cobbleMat);
      addBox(0.46, 2.05, 0.46, sx, 1.875, 0, logMats);
      addBox(0.58, 0.18, 0.58, sx, 2.98, 0, smoothMat);

      // Wrought-iron overhanging arm with chain + authentic Minecraft lantern
      const dir = sx < 0 ? -1 : 1;
      addBox(0.46, 0.08, 0.08, sx + dir * 0.30, 2.66, 0.24, ironMat);
      addBox(0.06, 0.16, 0.06, sx + dir * 0.50, 2.55, 0.24, ironMat);

      const lant = new THREE.Group();
      lant.position.set(sx + dir * 0.50, 2.50, 0.24);
      const lTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.18), ironMat);
      lTop.position.y = -0.04;
      const lRimT = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.06, 0.30), ironMat);
      lRimT.position.y = -0.10;
      const lCore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), this.lanternCoreMat);
      lCore.position.y = -0.26;
      const lRimB = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.07, 0.30), ironMat);
      lRimB.position.y = -0.42;
      lant.add(lTop, lRimT, lCore, lRimB);
      this.group.add(lant);
      this.lanterns.push(lant);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffc876,
          transparent: true,
          opacity: 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.set(sx + dir * 0.50, 2.26, 0.24);
      halo.scale.set(2.2, 2.2, 1);
      this.group.add(halo);
      this.haloSprites.push(halo);
    }

    // Overhanging medieval spruce plank eaves beam + stepped ridge (classic taiga village sign!)
    addBox(4.65, 0.20, 0.72, 0, 2.74, 0, spruceMat);
    const roofF = addBox(4.78, 0.14, 0.56, 0, 2.86, 0.24, darkOakMat);
    roofF.rotation.x = 0.24;
    const roofB = addBox(4.78, 0.14, 0.56, 0, 2.86, -0.24, darkOakMat);
    roofB.rotation.x = -0.24;
    addBox(4.84, 0.14, 0.24, 0, 2.95, 0, smoothMat);

    // Iron chains suspending the carved oak guild plaque beneath the top beam
    for (const cx of [-1.25, 1.25]) {
      addBox(0.08, 0.32, 0.08, cx, 2.50, 0.04, ironMat);
      addBox(0.12, 0.12, 0.20, cx, 2.34, 0.04, ironMat);
    }

    // Carved dark-oak wooden guild signboard with gilded serif "WEX" plaque on front & back
    const boardMats = [darkOakMat, darkOakMat, darkOakMat, darkOakMat, this.plaqueMat, this.plaqueMat];
    addBox(3.52, 1.32, 0.16, 0, 1.70, 0.04, boardMats);
    // Subtle raised oak trim molding around the hanging plaque
    addBox(3.62, 0.11, 0.22, 0, 2.35, 0.04, spruceMat);
    addBox(3.62, 0.11, 0.22, 0, 1.05, 0.04, spruceMat);
    addBox(0.11, 1.40, 0.22, -1.76, 1.70, 0.04, spruceMat);
    addBox(0.11, 1.40, 0.22, 1.76, 1.70, 0.04, spruceMat);

    // Warm golden candlelight wash across the engraved wood & cobblestone base
    this.lanternLight = new THREE.PointLight(0xffbd6e, 3.0, 12, 1.45);
    this.lanternLight.position.set(0, 1.95, 1.75);
    this.group.add(this.lanternLight);
  }

  update(t: number, lanternFactor: number) {
    const lf = Math.max(0.10, lanternFactor);
    const pulse = 0.94 + Math.sin(t * 2.9) * 0.04 + Math.cos(t * 5.1) * 0.02;
    this.plaqueMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.68, Math.min(1, lf)) * pulse;
    this.lanternCoreMat.emissiveIntensity = THREE.MathUtils.lerp(0.75, 2.65, Math.min(1, lf)) * pulse;
    this.lanternLight.intensity = 3.2 * lf * pulse;

    for (let i = 0; i < this.lanterns.length; i++) {
      this.lanterns[i].rotation.z = Math.sin(t * 1.25 + i * 2.1) * 0.04;
      const hm = this.haloSprites[i].material as THREE.SpriteMaterial;
      hm.opacity = 0.42 * Math.min(1.15, lf) * pulse;
      const sc = 1.95 + Math.min(1, lf) * 0.8 * pulse;
      this.haloSprites[i].scale.set(sc, sc, 1);
    }
  }

  dispose() {
    this.ownedTextures.forEach((t) => t.dispose());
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m instanceof THREE.Material) m.dispose();
      }
    });
  }
}
