/**
 * WexSign3D — Hand-crafted medieval Minecraft voxel "WEX" monument seated on
 * the village grounds with carved stone-brick plinth, spruce corner pillars,
 * hanging iron lanterns, gilded voxel letters & warm lantern illumination.
 */
import * as THREE from 'three';

const LETTER_W = ['#...#', '#...#', '#.#.#', '#.#.#', '.#.#.'];
const LETTER_E = ['####', '#...', '###.', '#...', '####'];
const LETTER_X = ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'];

function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePixelTex(size: number, draw: (c: CanvasRenderingContext2D, r: () => number) => void, seed: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const c = cv.getContext('2d')!;
  draw(c, rng(seed));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeStoneBrickTex(): THREE.CanvasTexture {
  return makePixelTex(
    16,
    (c, r) => {
      c.fillStyle = '#5c5e60';
      c.fillRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isMortar = y === 0 || y === 8 || (y < 8 && x === 0) || (y >= 8 && x === 8);
          if (isMortar) {
            c.fillStyle = '#3c3d40';
          } else {
            const v = 96 + Math.floor((r() - 0.5) * 30);
            const mossy = r() < 0.08;
            c.fillStyle = mossy ? `rgb(${v - 20}, ${v + 8}, ${v - 26})` : `rgb(${v}, ${v + 1}, ${v + 4})`;
          }
          c.fillRect(x, y, 1, 1);
        }
      }
    },
    101
  );
}

function makeSpruceTex(): THREE.CanvasTexture {
  return makePixelTex(
    16,
    (c, r) => {
      for (let y = 0; y < 16; y++) {
        const band = y % 4 === 0 ? -12 : 0;
        for (let x = 0; x < 16; x++) {
          const n = Math.floor((r() - 0.5) * 14) + band;
          const R = THREE.MathUtils.clamp(74 + n, 24, 140);
          const G = THREE.MathUtils.clamp(49 + Math.floor(n * 0.7), 16, 100);
          const B = THREE.MathUtils.clamp(31 + Math.floor(n * 0.5), 10, 72);
          c.fillStyle = `rgb(${R},${G},${B})`;
          c.fillRect(x, y, 1, 1);
        }
      }
    },
    202
  );
}

function makeGildedLetterTex(): THREE.CanvasTexture {
  return makePixelTex(
    8,
    (c, r) => {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const edge = x === 0 || y === 0 || x === 7 || y === 7;
          const shade = edge ? -26 : (7 - y) * 3 + Math.floor((r() - 0.5) * 18);
          const R = THREE.MathUtils.clamp(242 + shade, 165, 255);
          const G = THREE.MathUtils.clamp(196 + Math.floor(shade * 0.9), 118, 236);
          const B = THREE.MathUtils.clamp(98 + Math.floor(shade * 0.75), 44, 160);
          c.fillStyle = `rgb(${R},${G},${B})`;
          c.fillRect(x, y, 1, 1);
        }
      }
    },
    303
  );
}

function makeLanternCoreTex(): THREE.CanvasTexture {
  return makePixelTex(
    8,
    (c) => {
      c.fillStyle = '#ffbe62';
      c.fillRect(0, 0, 8, 8);
      c.fillStyle = '#ffe5a3';
      c.fillRect(1, 1, 6, 6);
      c.fillStyle = '#fff9df';
      c.fillRect(2, 2, 4, 4);
    },
    404
  );
}

function makeSoftShadowTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 32, 8, 64, 32, 62);
  g.addColorStop(0, 'rgba(8, 6, 4, 0.55)');
  g.addColorStop(0.65, 'rgba(8, 6, 4, 0.24)');
  g.addColorStop(1, 'rgba(8, 6, 4, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WexSign3D {
  readonly group = new THREE.Group();
  private letterMat: THREE.MeshStandardMaterial;
  private lanternCoreMat: THREE.MeshStandardMaterial;
  private lanternLight: THREE.PointLight;
  private rimLight: THREE.PointLight;
  private lanterns: THREE.Group[] = [];
  private haloSprites: THREE.Sprite[] = [];
  private ownedTextures: THREE.Texture[] = [];

  constructor(glowTex: THREE.CanvasTexture) {
    const stoneTex = makeStoneBrickTex();
    const spruceTex = makeSpruceTex();
    const goldTex = makeGildedLetterTex();
    const flameTex = makeLanternCoreTex();
    const shadowTex = makeSoftShadowTex();
    this.ownedTextures.push(stoneTex, spruceTex, goldTex, flameTex, shadowTex);

    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.94, metalness: 0 });
    const stoneDarkMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x8a8b90, roughness: 0.96, metalness: 0 });
    const spruceMat = new THREE.MeshStandardMaterial({ map: spruceTex, roughness: 0.92, metalness: 0 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.62, metalness: 0.72 });

    this.letterMat = new THREE.MeshStandardMaterial({
      map: goldTex,
      emissiveMap: goldTex,
      emissive: new THREE.Color(0xffb852),
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.35,
    });

    this.lanternCoreMat = new THREE.MeshStandardMaterial({
      map: flameTex,
      emissiveMap: flameTex,
      emissive: new THREE.Color(0xffc76e),
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });

    // Soft grounding contact shadow underneath the stone plinth
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 2.2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.015;
    this.group.add(sh);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    // Stepped carved stone-brick base plinth (real Minecraft monument silhouette)
    addBox(4.9, 0.28, 1.12, 0, 0.14, 0, stoneDarkMat);
    addBox(4.5, 0.24, 0.86, 0, 0.40, 0, stoneMat);

    // Stout flanking spruce pillars with chiseled stone caps & base collars
    for (const sx of [-2.12, 2.12]) {
      addBox(0.50, 0.22, 0.62, sx, 0.62, 0, stoneDarkMat);
      addBox(0.36, 1.88, 0.36, sx, 1.66, 0, spruceMat);
      addBox(0.46, 0.18, 0.46, sx, 2.66, 0, stoneMat);
      addBox(0.32, 0.12, 0.32, sx, 2.81, 0, stoneDarkMat);
      // Small wrought-iron horizontal arm holding hanging lantern outside pillar
      const armDir = sx < 0 ? -1 : 1;
      addBox(0.44, 0.07, 0.07, sx + armDir * 0.28, 2.38, 0.16, ironMat);
      addBox(0.06, 0.16, 0.06, sx + armDir * 0.46, 2.27, 0.16, ironMat);

      // Hanging voxel Minecraft lantern
      const lant = new THREE.Group();
      lant.position.set(sx + armDir * 0.46, 2.22, 0.16);
      const lCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.28), ironMat);
      lCap.position.y = -0.05;
      const lTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.18), ironMat);
      lTop.position.y = 0.0;
      const lCore = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), this.lanternCoreMat);
      lCore.position.y = -0.22;
      const lBot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.28), ironMat);
      lBot.position.y = -0.38;
      lant.add(lCap, lTop, lCore, lBot);
      this.group.add(lant);
      this.lanterns.push(lant);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffcb80,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.set(sx + armDir * 0.46, 2.0, 0.16);
      halo.scale.set(2.1, 2.1, 1);
      this.group.add(halo);
      this.haloSprites.push(halo);
    }

    // Recessed dark-spruce signboard backing framed by top & bottom stone-timber beams
    addBox(3.92, 0.18, 0.42, 0, 0.64, 0, spruceMat);
    addBox(3.92, 1.38, 0.22, 0, 1.42, -0.08, spruceMat);
    addBox(4.06, 0.20, 0.46, 0, 2.18, 0, stoneMat);
    // Subtle dark pitched oak crest cap over the center
    addBox(2.5, 0.14, 0.50, 0, 2.34, 0, spruceMat);
    addBox(1.2, 0.12, 0.54, 0, 2.46, 0, stoneDarkMat);
    // Corner iron rivets on frame
    for (const rx of [-1.84, 1.84]) {
      for (const ry of [0.80, 2.04]) {
        addBox(0.10, 0.10, 0.12, rx, ry, 0.04, ironMat);
      }
    }

    // Chunky gilded 3D voxel letters "W E X" (16x5 voxel grid, crisp pixel art!)
    const letters = [LETTER_W, LETTER_E, LETTER_X];
    const vox = 0.21;
    const totalCols = 5 + 1 + 4 + 1 + 5; // 16
    const startX = -((totalCols - 1) * vox) / 2;
    const baseY = 1.42 - ((5 - 1) * vox) / 2;
    const voxGeo = new THREE.BoxGeometry(vox * 0.96, vox * 0.96, 0.16);
    const backGeo = new THREE.BoxGeometry(vox * 1.02, vox * 1.02, 0.09);

    let colOffset = 0;
    for (const grid of letters) {
      const cols = grid[0].length;
      for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < cols; col++) {
          if (grid[row][col] !== '#') continue;
          const x = startX + (colOffset + col) * vox;
          const y = baseY + (4 - row) * vox;
          const shadowBack = new THREE.Mesh(backGeo, ironMat);
          shadowBack.position.set(x, y, 0.055);
          this.group.add(shadowBack);

          const block = new THREE.Mesh(voxGeo, this.letterMat);
          block.position.set(x, y, 0.125);
          block.castShadow = true;
          block.receiveShadow = true;
          this.group.add(block);
        }
      }
      colOffset += cols + 1;
    }

    // Warm golden wash light bathing the gilded letters & cobblestone/grass below
    this.lanternLight = new THREE.PointLight(0xffbc68, 2.8, 12, 1.5);
    this.lanternLight.position.set(0, 1.8, 1.65);
    this.group.add(this.lanternLight);

    // Subtle secondary rim so the monument reads cleanly from afar at night
    this.rimLight = new THREE.PointLight(0xffd796, 1.4, 8, 1.6);
    this.rimLight.position.set(0, 1.1, -1.0);
    this.group.add(this.rimLight);
  }

  update(t: number, lanternFactor: number) {
    const lf = Math.max(0.08, lanternFactor);
    const pulse = 0.94 + Math.sin(t * 3.1) * 0.04 + Math.cos(t * 5.7) * 0.02;
    this.letterMat.emissiveIntensity = THREE.MathUtils.lerp(0.16, 0.92, Math.min(1, lf)) * pulse;
    this.lanternCoreMat.emissiveIntensity = THREE.MathUtils.lerp(0.85, 2.75, Math.min(1, lf)) * pulse;
    this.lanternLight.intensity = 3.2 * lf * pulse;
    this.rimLight.intensity = 1.5 * lf * pulse;

    for (let i = 0; i < this.lanterns.length; i++) {
      this.lanterns[i].rotation.z = Math.sin(t * 1.35 + i * 2.1) * 0.045;
      const hm = this.haloSprites[i].material as THREE.SpriteMaterial;
      hm.opacity = 0.44 * Math.min(1.15, lf) * pulse;
      const sc = 1.9 + Math.min(1, lf) * 0.85 * pulse;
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
