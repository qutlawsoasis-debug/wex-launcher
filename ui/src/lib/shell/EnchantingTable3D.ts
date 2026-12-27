/**
 * EnchantingTable3D — Authentic vanilla Minecraft Enchanting Table
 * (16x12x16 obsidian/diamond/crimson-cloth block + floating Standard Galactic
 * rune glyphs). On hover, real dynamic lights gently brighten the pedestal,
 * surrounding cobblestone, grass, player, and peek-open book — zero fake
 * sparkles, decals, or rotating stickers.
 */
import * as THREE from 'three';

function makePixelTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  draw(c);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function loadVanillaTex(url: string, maxAniso: number): THREE.Texture {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeDiamondEmissiveTex(kind: 'top' | 'side'): THREE.CanvasTexture {
  return makePixelTexture(16, 16, (c) => {
    c.fillStyle = '#000000';
    c.fillRect(0, 0, 16, 16);
    c.fillStyle = '#4be5f2';
    if (kind === 'top') {
      c.fillRect(0, 0, 3, 3);
      c.fillRect(13, 0, 3, 3);
      c.fillRect(0, 13, 3, 3);
      c.fillRect(13, 13, 3, 3);
    } else {
      c.fillRect(0, 4, 3, 4);
      c.fillRect(13, 4, 3, 4);
      c.fillRect(1, 5, 2, 2);
      c.fillRect(13, 5, 2, 2);
    }
  });
}

function makeContactShadowTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 18, 64, 64, 62);
  g.addColorStop(0, 'rgba(6, 5, 8, 0.52)');
  g.addColorStop(0.58, 'rgba(6, 5, 8, 0.24)');
  g.addColorStop(1, 'rgba(6, 5, 8, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RuneParticle {
  sprite: THREE.Sprite;
  angle: number;
  radius: number;
  heightPhase: number;
  speed: number;
}

export class EnchantingTable3D {
  readonly group = new THREE.Group();

  private tableGlow: THREE.PointLight;
  private bookLight: THREE.PointLight;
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

  constructor(maxAniso = 8) {
    const topTex = loadVanillaTex('/models/enchanting_table_top.png', maxAniso);
    const sideTex = loadVanillaTex('/models/enchanting_table_side.png', maxAniso);
    const bottomTex = loadVanillaTex('/models/enchanting_table_bottom.png', maxAniso);
    const emTop = makeDiamondEmissiveTex('top');
    const emSide = makeDiamondEmissiveTex('side');
    this.ownedTextures.push(topTex, sideTex, bottomTex, emTop, emSide);

    const cropSide = (src: THREE.Texture): THREE.Texture => {
      const c = src.clone();
      c.repeat.set(1, 0.75);
      c.offset.set(0, 0);
      c.needsUpdate = true;
      return c;
    };
    const sideCropped = cropSide(sideTex);
    const emSideCropped = cropSide(emSide);
    this.ownedTextures.push(sideCropped, emSideCropped);

    this.topMat = new THREE.MeshStandardMaterial({
      map: topTex,
      emissiveMap: emTop,
      emissive: new THREE.Color('#70eeff'),
      emissiveIntensity: 0.42,
      roughness: 0.62,
      metalness: 0.14,
    });
    this.sideMat = new THREE.MeshStandardMaterial({
      map: sideCropped,
      emissiveMap: emSideCropped,
      emissive: new THREE.Color('#66e4ff'),
      emissiveIntensity: 0.34,
      roughness: 0.66,
      metalness: 0.12,
    });
    this.bottomMat = new THREE.MeshStandardMaterial({
      map: bottomTex,
      roughness: 0.85,
      metalness: 0.05,
    });

    const bodyH = 0.75;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, bodyH, 1.0),
      [this.sideMat, this.sideMat, this.topMat, this.bottomMat, this.sideMat, this.sideMat]
    );
    body.position.set(0, bodyH / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);

    // Subtle grounding contact shadow underneath the obsidian pedestal
    const shTex = makeContactShadowTex();
    this.ownedTextures.push(shTex);
    const shDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.62, 1.62),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false })
    );
    shDisc.rotation.x = -Math.PI / 2;
    shDisc.position.y = 0.012;
    this.group.add(shDisc);

    // Clean, realistic enchanting table illumination (pure PointLights illuminating real blocks!)
    this.tableGlow = new THREE.PointLight(0x6adfff, 0.55, 8.5, 1.65);
    this.tableGlow.position.set(0, 1.08, 0);
    this.group.add(this.tableGlow);

    // Gentle warm-pale fill light illuminating the underside of the floating peek-open book & nearby stone
    this.bookLight = new THREE.PointLight(0xd4ecff, 0.0, 6.2, 1.75);
    this.bookLight.position.set(0.32, 1.65, 0.28);
    this.group.add(this.bookLight);

    // Authentic vanilla floating Standard Galactic alphabet glyphs
    const runeChars = ['ᔑ', 'ʖ', 'ᓵ', '↸', 'ᒷ', '⎓', '⊣', '⍑', '╎', '⋮', 'ꖌ', 'ꖎ', 'ᒲ', 'リ', '𝙹', '!¡', 'ᑑ', '∷', 'ᓭ', 'ℸ', '⚍', '⍊', '∴', '̇/'];
    for (let i = 0; i < 16; i++) {
      const gTex = makePixelTexture(32, 32, (ctx) => {
        ctx.clearRect(0, 0, 32, 32);
        ctx.fillStyle = '#e7fbff';
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(runeChars[i % runeChars.length], 16, 16);
      });
      this.ownedTextures.push(gTex);
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: gTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      sp.scale.set(0.11, 0.11, 1);
      this.group.add(sp);
      this.runes.push({
        sprite: sp,
        angle: (i / 16) * Math.PI * 2,
        radius: 0.56 + (i % 3) * 0.15,
        heightPhase: (i * 0.19) % 1,
        speed: 0.28 + (i % 4) * 0.08,
      });
    }
  }

  getTableTop(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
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
    this.openAmt += (tgt - this.openAmt) * Math.min(1, 5.2 * dt);
    const hTgt = this.targetHover && !this.targetOpen ? 1 : 0;
    this.hoverAmt += (hTgt - this.hoverAmt) * Math.min(1, 5.8 * dt);

    const energy = Math.min(1, this.openAmt + this.hoverAmt);
    const pulse = Math.sin(this.clockT * 2.4) * 0.06;
    this.topMat.emissiveIntensity = THREE.MathUtils.lerp(0.36, 1.05, energy) + pulse * 0.35;
    this.sideMat.emissiveIntensity = THREE.MathUtils.lerp(0.30, 0.85, energy) + pulse * 0.30;
    // Strong, natural, clean light wrapping across cobblestone, grass, Steve & the book on hover
    this.tableGlow.intensity = THREE.MathUtils.lerp(0.55, 6.2, this.hoverAmt) + this.openAmt * 1.45 + pulse * 0.8;
    this.bookLight.intensity = THREE.MathUtils.lerp(0.0, 3.6, this.hoverAmt) + this.openAmt * 0.65;

    for (const r of this.runes) {
      r.angle += dt * r.speed * (1 + energy * 0.75);
      const rad = r.radius * THREE.MathUtils.lerp(1.0, 1.25, energy);
      const cycle = (this.clockT * (0.20 + this.hoverAmt * 0.08) + r.heightPhase) % 0.92;
      const hy = 0.82 + cycle;
      r.sprite.position.set(Math.cos(r.angle) * rad, hy, Math.sin(r.angle) * rad);
      const fade = Math.sin((cycle / 0.92) * Math.PI);
      const mat = r.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.max(0, fade) * THREE.MathUtils.lerp(0.50, 0.90, energy);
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
