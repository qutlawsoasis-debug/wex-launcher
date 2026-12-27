/**
 * EnchantingTable3D — Authentic vanilla Minecraft 1.21.1 Enchanting Table using
 * the official Mojang textures extracted straight from 1.21.1.jar:
 *   - /textures/enchant/enchanting_table_top.png    (16x16)
 *   - /textures/enchant/enchanting_table_side.png   (16x16, UV-cropped to rows 4..16 per model JSON)
 *   - /textures/enchant/enchanting_table_bottom.png (16x16)
 *   - /textures/enchant/ascii_sga.png               (128x128 Standard Galactic Alphabet font sheet)
 *
 * ZERO duplicate mini-book inside this class! The single articulated floating
 * Book3D lives directly above this table's top anchor (getBookAnchor).
 */
import * as THREE from 'three';

function makeCyanEmissiveMask(img: HTMLImageElement, cropBottomPx?: number): THREE.CanvasTexture {
  const w = img.naturalWidth || 16;
  const h = img.naturalHeight || 16;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.drawImage(img, 0, 0, w, h);
  const id = c.getImageData(0, 0, w, h);
  const d = id.data;
  const startRow = cropBottomPx ? h - cropBottomPx : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const a = d[i + 3];
      const isDiamond = y >= startRow && a > 128 && g > 135 && b > 135 && r < 155;
      if (isDiamond) {
        d[i] = Math.round(r * 0.45);
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      } else {
        d[i] = d[i + 1] = d[i + 2] = 0;
        d[i + 3] = 255;
      }
    }
  }
  c.putImageData(id, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeContactShadowTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 8, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.56)');
  g.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeArcaneFloorTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0.0, 'rgba(130, 238, 255, 0.72)');
  g.addColorStop(0.22, 'rgba(98, 186, 255, 0.42)');
  g.addColorStop(0.48, 'rgba(128, 96, 238, 0.22)');
  g.addColorStop(0.76, 'rgba(66, 72, 182, 0.08)');
  g.addColorStop(1.0, 'rgba(40, 46, 130, 0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeArcaneSigilTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.translate(128, 128);
  // Very soft feathered arcane rune circle (zero sharp sticker ring!)
  const ringG = c.createRadialGradient(0, 0, 62, 0, 0, 108);
  ringG.addColorStop(0.0, 'rgba(140, 230, 255, 0)');
  ringG.addColorStop(0.36, 'rgba(124, 212, 255, 0.36)');
  ringG.addColorStop(0.54, 'rgba(166, 140, 255, 0.42)');
  ringG.addColorStop(0.74, 'rgba(104, 148, 255, 0.14)');
  ringG.addColorStop(1.0, 'rgba(80, 96, 220, 0)');
  c.fillStyle = ringG;
  c.beginPath();
  c.arc(0, 0, 108, 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = 'rgba(196, 240, 255, 0.58)';
  c.lineWidth = 1.6;
  c.setLineDash([7, 9]);
  c.beginPath();
  c.arc(0, 0, 86, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);

  // Delicate Standard-Galactic-inspired glyph ticks around orbit
  const glyphs = ['ᔑ', 'リ', 'ᓵ', 'ℸ', '⎓', 'ᒷ', '∷', '∷', '⋮', '⊣', '⍊', '∴'];
  c.fillStyle = 'rgba(218, 244, 255, 0.72)';
  c.font = 'bold 13px monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < glyphs.length; i++) {
    const a = (i / glyphs.length) * Math.PI * 2;
    c.save();
    c.rotate(a);
    c.fillText(glyphs[i], 0, -92);
    c.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeLightShaftTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 192;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 192, 0, 0);
  g.addColorStop(0.0, 'rgba(128, 232, 255, 0.58)');
  g.addColorStop(0.35, 'rgba(154, 152, 255, 0.28)');
  g.addColorStop(0.75, 'rgba(182, 134, 255, 0.08)');
  g.addColorStop(1.0, 'rgba(182, 134, 255, 0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 192);
  // Feather horizontal edges seamlessly
  c.globalCompositeOperation = 'destination-in';
  const hg = c.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0.0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.28, 'rgba(0,0,0,0.85)');
  hg.addColorStop(0.5, 'rgba(0,0,0,1)');
  hg.addColorStop(0.72, 'rgba(0,0,0,0.85)');
  hg.addColorStop(1.0, 'rgba(0,0,0,0)');
  c.fillStyle = hg;
  c.fillRect(0, 0, 128, 192);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeMoteTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 32;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(16, 16, 0.5, 16, 16, 15);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.28, 'rgba(170, 232, 255, 0.8)');
  g.addColorStop(0.65, 'rgba(166, 124, 255, 0.25)');
  g.addColorStop(1.0, 'rgba(140, 100, 255, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RuneParticle {
  sprite: THREE.Sprite;
  angle: number;
  radius: number;
  speed: number;
  heightPhase: number;
}

export class EnchantingTable3D {
  readonly group = new THREE.Group();

  private tableGlow: THREE.PointLight;
  private bookUplight: THREE.PointLight;
  private floorAuraMat: THREE.MeshBasicMaterial;
  private sigilDisc: THREE.Mesh;
  private sigilMat: THREE.MeshBasicMaterial;
  private shaftMats: THREE.MeshBasicMaterial[] = [];
  private motes: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; angle: number; radius: number; phase: number; speed: number }> = [];
  private topMat: THREE.MeshStandardMaterial;
  private sideMat: THREE.MeshStandardMaterial;
  private bottomMat: THREE.MeshStandardMaterial;
  private runes: RuneParticle[] = [];
  private ownedTextures: THREE.Texture[] = [];
  private targetOpen = false;
  private openAmt = 0;
  private targetHover = false;
  private hoverAmt = 0;
  private clockT = 0;
  private disposed = false;

  constructor(maxAniso = 8) {
    this.group.name = 'Wex_EnchantingTable';
    const loader = new THREE.TextureLoader();

    const setupPixelTex = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.anisotropy = Math.min(4, maxAniso);
      tex.needsUpdate = true;
    };

    this.topMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.05,
      emissive: new THREE.Color('#7cfaf6'),
      emissiveIntensity: 0.55,
    });
    this.sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.04,
      emissive: new THREE.Color('#7cfaf6'),
      emissiveIntensity: 0.45,
    });
    this.bottomMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
    });

    loader.load('/textures/enchant/enchanting_table_top.png', (tex) => {
      if (this.disposed) {
        tex.dispose();
        return;
      }
      setupPixelTex(tex);
      this.ownedTextures.push(tex);
      this.topMat.map = tex;
      if (tex.image instanceof HTMLImageElement) {
        const em = makeCyanEmissiveMask(tex.image);
        this.ownedTextures.push(em);
        this.topMat.emissiveMap = em;
      }
      this.topMat.needsUpdate = true;
    });

    loader.load('/textures/enchant/enchanting_table_side.png', (tex) => {
      if (this.disposed) {
        tex.dispose();
        return;
      }
      setupPixelTex(tex);
      // Crop exact vanilla [0, 4, 16, 16] region (bottom 12 rows of 16px PNG; flipY=true -> v=0..0.75)
      tex.repeat.set(1, 12 / 16);
      tex.offset.set(0, 0);
      this.ownedTextures.push(tex);
      this.sideMat.map = tex;
      if (tex.image instanceof HTMLImageElement) {
        const em = makeCyanEmissiveMask(tex.image, 12);
        em.repeat.set(1, 12 / 16);
        em.offset.set(0, 0);
        this.ownedTextures.push(em);
        this.sideMat.emissiveMap = em;
      }
      this.sideMat.needsUpdate = true;
    });

    loader.load('/textures/enchant/enchanting_table_bottom.png', (tex) => {
      if (this.disposed) {
        tex.dispose();
        return;
      }
      setupPixelTex(tex);
      this.ownedTextures.push(tex);
      this.bottomMat.map = tex;
      this.bottomMat.needsUpdate = true;
    });

    // Exact Minecraft Enchanting Table block dimensions: 16 x 12 x 16 px (1.0 x 0.75 x 1.0 m)
    const tableMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.75, 1.0),
      [this.sideMat, this.sideMat, this.topMat, this.bottomMat, this.sideMat, this.sideMat]
    );
    tableMesh.position.y = 0.375;
    tableMesh.castShadow = true;
    tableMesh.receiveShadow = true;
    this.group.add(tableMesh);

    // Subtle soft contact shadow grounded flush on the stone plaza
    const shTex = makeContactShadowTex();
    this.ownedTextures.push(shTex);
    const shDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.52, 1.52),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false })
    );
    shDisc.rotation.x = -Math.PI / 2;
    shDisc.position.y = 0.012;
    this.group.add(shDisc);

    // Multi-layered arcane hover illumination: soft cyan/amethyst ground wash, rotating sigil,
    // delicate volumetric light shaft & rising sparkles illuminating the peek-open book!
    const auraTex = makeArcaneFloorTex();
    const sigilTex = makeArcaneSigilTex();
    const shaftTex = makeLightShaftTex();
    const moteTex = makeMoteTex();
    this.ownedTextures.push(auraTex, sigilTex, shaftTex, moteTex);

    this.floorAuraMat = new THREE.MeshBasicMaterial({
      map: auraTex,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const auraDisc = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 4.0), this.floorAuraMat);
    auraDisc.rotation.x = -Math.PI / 2;
    auraDisc.position.y = 0.02;
    this.group.add(auraDisc);

    this.sigilMat = new THREE.MeshBasicMaterial({
      map: sigilTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sigilDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), this.sigilMat);
    this.sigilDisc.rotation.x = -Math.PI / 2;
    this.sigilDisc.position.y = 0.028;
    this.group.add(this.sigilDisc);

    // Crossed translucent vertical enchanting light rays rising from the crimson cloth
    for (let i = 0; i < 3; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.85), sMat);
      ray.position.set(0, 1.62, 0);
      ray.rotation.y = (i / 3) * Math.PI;
      this.group.add(ray);
      this.shaftMats.push(sMat);
    }

    // Soft cyan/amethyst sparks drifting upward into the book on hover
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        map: moteTex,
        color: i % 3 === 0 ? 0xffe4a8 : i % 2 === 0 ? 0x8aeaff : 0xc0a0ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      const sz = 0.14 + (i % 4) * 0.045;
      sp.scale.set(sz, sz, 1);
      this.group.add(sp);
      this.motes.push({
        sp,
        mat,
        angle: (i / 14) * Math.PI * 2,
        radius: 0.36 + (i % 5) * 0.14,
        phase: i * 0.37,
        speed: 0.55 + (i % 3) * 0.28,
      });
    }

    // Dual sculpted enchanting lights: cool diamond rim + violet-blue uplight under the floating book
    this.tableGlow = new THREE.PointLight(0x63e4ff, 0.65, 5.8, 1.5);
    this.tableGlow.position.set(0, 0.92, 0);
    this.group.add(this.tableGlow);

    this.bookUplight = new THREE.PointLight(0xa48cff, 0, 5.2, 1.5);
    this.bookUplight.position.set(0, 1.72, 0.35);
    this.group.add(this.bookUplight);

    // Slice authentic vanilla Mojang Standard Galactic Alphabet runes from ascii_sga.png!
    loader.load('/textures/enchant/ascii_sga.png', (fontTex) => {
      if (this.disposed) {
        fontTex.dispose();
        return;
      }
      const img = fontTex.image as HTMLImageElement;
      fontTex.dispose();
      const glyphCoords: Array<[number, number]> = [];
      for (let col = 1; col <= 15; col++) glyphCoords.push([col, 4]);
      for (let col = 0; col <= 10; col++) glyphCoords.push([col, 5]);

      for (let i = 0; i < 16; i++) {
        const [gx, gy] = glyphCoords[(i * 3) % glyphCoords.length];
        const cv = document.createElement('canvas');
        cv.width = 8;
        cv.height = 8;
        const c = cv.getContext('2d')!;
        c.imageSmoothingEnabled = false;
        c.drawImage(img, gx * 8, gy * 8, 8, 8, 0, 0, 8, 8);
        // Tint pure white glyph pixels crisp arcane cyan-white
        const id = c.getImageData(0, 0, 8, 8);
        const d = id.data;
        for (let p = 0; p < d.length; p += 4) {
          if (d[p + 3] > 20) {
            d[p] = 175;
            d[p + 1] = 248;
            d[p + 2] = 255;
          }
        }
        c.putImageData(id, 0, 0);

        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        this.ownedTextures.push(tex);

        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            opacity: 0.65,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        sp.scale.setScalar(0.085 + (i % 3) * 0.022);
        this.group.add(sp);
        this.runes.push({
          sprite: sp,
          angle: (i / 16) * Math.PI * 2,
          radius: 0.44 + (i % 4) * 0.14,
          speed: 0.34 + (i % 3) * 0.12,
          heightPhase: i * 0.68,
        });
      }
    });
  }

  /** World-space position of the enchanting table top surface (0.75m above floor). */
  getTableTop(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return out.set(0, 0.75, 0).applyMatrix4(this.group.matrixWorld);
  }

  setOpen(open: boolean) {
    this.targetOpen = open;
  }

  setHover(hover: boolean) {
    this.targetHover = hover;
  }

  update(dt: number) {
    this.clockT += dt;
    const tgt = this.targetOpen ? 1 : 0;
    this.openAmt += (tgt - this.openAmt) * Math.min(1, 5.8 * dt);
    const hTgt = this.targetHover && !this.targetOpen ? 1 : 0;
    this.hoverAmt += (hTgt - this.hoverAmt) * Math.min(1, 6.2 * dt);

    const energy = Math.min(1, this.openAmt + this.hoverAmt * 0.95);
    const pulse = Math.sin(this.clockT * (2.6 + this.hoverAmt * 2.0)) * (0.08 + this.hoverAmt * 0.06);
    this.topMat.emissiveIntensity = THREE.MathUtils.lerp(0.36, 1.08, energy) + pulse * 0.45;
    this.sideMat.emissiveIntensity = THREE.MathUtils.lerp(0.30, 0.88, energy) + pulse * 0.35;
    this.tableGlow.intensity = THREE.MathUtils.lerp(0.45, 2.75, energy) + pulse * 1.1;
    this.bookUplight.intensity = THREE.MathUtils.lerp(0.0, 2.95, this.hoverAmt) + this.openAmt * 0.85 + pulse * 0.4;
    this.floorAuraMat.opacity = Math.max(0, THREE.MathUtils.lerp(0.06, 0.68, this.hoverAmt) + this.openAmt * 0.24 + pulse * 0.14);
    this.sigilMat.opacity = Math.max(0, this.hoverAmt * (0.48 + pulse * 0.4));
    this.sigilDisc.rotation.z = this.clockT * (0.28 + this.hoverAmt * 0.22);

    for (const sm of this.shaftMats) {
      sm.opacity = Math.max(0, this.hoverAmt * (0.24 + pulse * 0.18));
    }
    for (const m of this.motes) {
      m.angle += dt * m.speed * (0.65 + this.hoverAmt * 1.15);
      const cyc = (this.clockT * (0.34 + this.hoverAmt * 0.28) + m.phase) % 1.35;
      const rad = m.radius * (1 - cyc * 0.28);
      m.sp.position.set(Math.cos(m.angle) * rad, 0.82 + cyc, Math.sin(m.angle) * rad);
      const fade = Math.sin((cyc / 1.35) * Math.PI);
      m.mat.opacity = Math.max(0, fade) * this.hoverAmt * 0.82;
    }

    for (const r of this.runes) {
      r.angle += dt * r.speed * (1 + energy * 1.15);
      const rad = r.radius * THREE.MathUtils.lerp(1.0, 1.38, energy);
      const cycle = (this.clockT * (0.20 + this.hoverAmt * 0.14) + r.heightPhase) % 0.92;
      const hy = 0.82 + cycle * (1 + this.hoverAmt * 0.35);
      r.sprite.position.set(Math.cos(r.angle) * rad, hy, Math.sin(r.angle) * rad);
      const fade = Math.sin((cycle / 0.92) * Math.PI);
      const mat = r.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.max(0, fade) * THREE.MathUtils.lerp(0.50, 0.96, energy);
    }
  }

  dispose() {
    this.disposed = true;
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
