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
  private topMat: THREE.MeshStandardMaterial;
  private sideMat: THREE.MeshStandardMaterial;
  private bottomMat: THREE.MeshStandardMaterial;
  private runes: RuneParticle[] = [];
  private ownedTextures: THREE.Texture[] = [];
  private targetOpen = false;
  private openAmt = 0;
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

    // Soft cyan enchanting light hugging the pedestal diamonds
    this.tableGlow = new THREE.PointLight(0x6fe8ff, 0.65, 4.2, 1.8);
    this.tableGlow.position.set(0, 1.05, 0);
    this.group.add(this.tableGlow);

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

  update(dt: number) {
    this.clockT += dt;
    const tgt = this.targetOpen ? 1 : 0;
    this.openAmt += (tgt - this.openAmt) * Math.min(1, 5.8 * dt);

    const pulse = Math.sin(this.clockT * 2.8) * 0.08;
    this.topMat.emissiveIntensity = THREE.MathUtils.lerp(0.36, 0.68, this.openAmt) + pulse * 0.4;
    this.sideMat.emissiveIntensity = THREE.MathUtils.lerp(0.30, 0.56, this.openAmt) + pulse * 0.35;
    this.tableGlow.intensity = THREE.MathUtils.lerp(0.45, 1.05, this.openAmt) + pulse;

    for (const r of this.runes) {
      r.angle += dt * r.speed * (1 + this.openAmt * 0.75);
      const rad = r.radius * THREE.MathUtils.lerp(1.0, 1.32, this.openAmt);
      const cycle = (this.clockT * 0.20 + r.heightPhase) % 0.92;
      const hy = 0.82 + cycle;
      r.sprite.position.set(Math.cos(r.angle) * rad, hy, Math.sin(r.angle) * rad);
      const fade = Math.sin((cycle / 0.92) * Math.PI);
      const mat = r.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.max(0, fade) * THREE.MathUtils.lerp(0.52, 0.88, this.openAmt);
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
