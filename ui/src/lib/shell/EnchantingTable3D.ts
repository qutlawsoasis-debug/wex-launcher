/**
 * EnchantingTable3D — Authentic vanilla Minecraft Enchanting Table placed next
 * to the player on the stone plaza:
 *   - 16x12x16 pixel-crisp obsidian base with inlaid cyan diamond corners,
 *     draped crimson cloth, and gold trim
 *   - Articulated floating vanilla Enchanting Book hovering above the pedestal:
 *     by default closed & gently rotating in mid-air; when opening a tome
 *     section, it turns smoothly toward the camera, lifts up, and unfolds open
 *     just like approaching an enchanting table in Minecraft
 *   - Drifting arcane Standard Galactic Alphabet glyph particles + subtle glow
 */
import * as THREE from 'three';

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makePixelCanvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  draw(c);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function paintObsidian(c: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, seed: number) {
  const palette = ['#0f0a18', '#150d22', '#1d1230', '#27173f', '#341e52'];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = hash2(x, y, seed);
      const idx = r < 0.25 ? 0 : r < 0.56 ? 1 : r < 0.80 ? 2 : r < 0.93 ? 3 : 4;
      c.fillStyle = palette[idx];
      c.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function makeTableTopTex(): THREE.CanvasTexture {
  return makePixelCanvas(16, 16, (c) => {
    paintObsidian(c, 0, 0, 16, 16, 11);

    // Recessed dark obsidian center framing the crimson cloth
    c.fillStyle = '#090610';
    c.fillRect(2, 2, 12, 12);

    // Draped crimson velvet cloth
    for (let y = 3; y < 13; y++) {
      for (let x = 3; x < 13; x++) {
        const r = hash2(x, y, 37);
        c.fillStyle = r > 0.65 ? '#9c2028' : r > 0.28 ? '#81171f' : '#651017';
        c.fillRect(x, y, 1, 1);
      }
    }

    // Gold inner embroidered trim & central arcane diamond rune
    c.fillStyle = '#d9b148';
    c.fillRect(3, 3, 10, 1);
    c.fillRect(3, 12, 10, 1);
    c.fillRect(3, 3, 1, 10);
    c.fillRect(12, 3, 1, 10);

    // Four glowing cyan-aqua diamond corner gems inlaid into the obsidian
    const corners: Array<[number, number]> = [
      [0, 0],
      [13, 0],
      [0, 13],
      [13, 13],
    ];
    for (const [cx, cy] of corners) {
      c.fillStyle = '#1b8a8f';
      c.fillRect(cx, cy, 3, 3);
      c.fillStyle = '#4be3df';
      c.fillRect(cx + 1, cy + 1, 1, 1);
      c.fillStyle = '#9ffbf8';
      if (cx === 0 && cy === 0) c.fillRect(cx + 1, cy, 1, 1);
      if (cx === 13 && cy === 0) c.fillRect(cx + 1, cy, 1, 1);
      if (cx === 0 && cy === 13) c.fillRect(cx + 1, cy + 2, 1, 1);
      if (cx === 13 && cy === 13) c.fillRect(cx + 1, cy + 2, 1, 1);
    }

    // Subtle lapis-cyan rune center motif on the cloth
    c.fillStyle = '#38d8db';
    c.fillRect(7, 6, 2, 4);
    c.fillRect(6, 7, 4, 2);
    c.fillStyle = '#aefaf7';
    c.fillRect(7, 7, 2, 2);
  });
}

function makeTableSideTex(): THREE.CanvasTexture {
  return makePixelCanvas(16, 12, (c) => {
    paintObsidian(c, 0, 0, 16, 12, 23);

    // Top 4 pixels: draped crimson cloth overhang + gold tassels
    for (let y = 0; y < 3; y++) {
      for (let x = 2; x < 14; x++) {
        const r = hash2(x, y, 59);
        c.fillStyle = r > 0.6 ? '#991e26' : r > 0.25 ? '#7c141c' : '#5e0d14';
        c.fillRect(x, y, 1, 1);
      }
    }
    // Center drape dip
    for (let x = 5; x < 11; x++) {
      c.fillStyle = '#7e161e';
      c.fillRect(x, 3, 1, 1);
    }
    c.fillStyle = '#dfb54c';
    c.fillRect(2, 2, 2, 1);
    c.fillRect(12, 2, 2, 1);
    c.fillRect(6, 4, 4, 1);

    // Cyan diamond side corner inlays at top corners
    c.fillStyle = '#249ca1';
    c.fillRect(0, 0, 2, 2);
    c.fillRect(14, 0, 2, 2);
    c.fillStyle = '#65f1ed';
    c.fillRect(0, 0, 1, 1);
    c.fillRect(15, 0, 1, 1);
  });
}

function makeBookCoverTex(): THREE.CanvasTexture {
  return makePixelCanvas(16, 20, (c) => {
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 16; x++) {
        const r = hash2(x, y, 89);
        c.fillStyle = r > 0.6 ? '#8f251e' : r > 0.28 ? '#721b15' : '#59130e';
        c.fillRect(x, y, 1, 1);
      }
    }
    // Gold border trim & central clasp emblem
    c.fillStyle = '#e0b44c';
    c.fillRect(1, 1, 14, 1);
    c.fillRect(1, 18, 14, 1);
    c.fillRect(13, 1, 1, 18);
    c.fillRect(1, 8, 3, 4);
    c.fillStyle = '#fff0b2';
    c.fillRect(13, 9, 2, 2);
  });
}

function makeBookPagesTex(): THREE.CanvasTexture {
  return makePixelCanvas(16, 20, (c) => {
    c.fillStyle = '#ead9b3';
    c.fillRect(0, 0, 16, 20);
    for (let y = 2; y < 18; y += 2) {
      c.fillStyle = 'rgba(92, 58, 28, 0.35)';
      const len = 6 + ((y * 7) % 6);
      c.fillRect(2, y, len, 1);
    }
    c.fillStyle = '#cbb384';
    c.fillRect(0, 0, 1, 20);
    c.fillRect(15, 0, 1, 20);
  });
}

function makeRuneGlyphTexture(seed: number): THREE.CanvasTexture {
  return makePixelCanvas(8, 8, (c) => {
    c.clearRect(0, 0, 8, 8);
    // Symmetric / blocky Standard Galactic Alphabet style pixel glyph
    for (let y = 1; y < 7; y++) {
      for (let x = 1; x < 7; x++) {
        const on = hash2(x, y, seed) > 0.56;
        if (on) {
          c.fillStyle = hash2(x + 3, y, seed) > 0.5 ? '#c7ffff' : '#63eef2';
          c.fillRect(x, y, 1, 1);
        }
      }
    }
  });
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

  private bookPivot = new THREE.Group();
  private bookTilt = new THREE.Group();
  private leftCoverPivot = new THREE.Group();
  private rightCoverPivot = new THREE.Group();
  private flipLeafPivot = new THREE.Group();
  private tableGlow: THREE.PointLight;

  private runes: RuneParticle[] = [];
  private textures: THREE.Texture[] = [];
  private targetOpen = false;
  private openAmt = 0;
  private idleSpin = 0.6;
  private clockT = 0;
  private flipPhase = 0;

  constructor(maxAniso = 8) {
    this.group.name = 'Wex_EnchantingTable';

    const topTex = makeTableTopTex();
    const sideTex = makeTableSideTex();
    const bottomTex = makePixelCanvas(16, 16, (c) => paintObsidian(c, 0, 0, 16, 16, 7));
    const coverTex = makeBookCoverTex();
    const pagesTex = makeBookPagesTex();
    this.textures.push(topTex, sideTex, bottomTex, coverTex, pagesTex);
    this.textures.forEach((t) => {
      t.anisotropy = Math.min(4, maxAniso);
    });

    const topMat = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.68,
      metalness: 0.12,
      emissive: new THREE.Color('#281828'),
      emissiveIntensity: 0.25,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: sideTex,
      roughness: 0.72,
      metalness: 0.08,
    });
    const bottomMat = new THREE.MeshStandardMaterial({
      map: bottomTex,
      roughness: 0.85,
      metalness: 0.05,
    });

    // Exact Minecraft Enchanting Table block: 16x12x16 px (1.0 x 0.75 x 1.0 m)
    const tableMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.75, 1.0),
      [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat]
    );
    tableMesh.position.y = 0.375;
    tableMesh.castShadow = true;
    tableMesh.receiveShadow = true;
    this.group.add(tableMesh);

    // Subtle soft cyan-violet enchanting light above the pedestal
    this.tableGlow = new THREE.PointLight(0x7be8ff, 0.75, 4.5, 1.8);
    this.tableGlow.position.set(0, 1.15, 0);
    this.group.add(this.tableGlow);

    // Articulated floating vanilla Minecraft book hovering above the table
    this.bookPivot.position.set(0, 1.08, 0);
    this.group.add(this.bookPivot);
    this.bookPivot.add(this.bookTilt);

    const coverMat = new THREE.MeshStandardMaterial({
      map: coverTex,
      roughness: 0.65,
      metalness: 0.08,
      emissive: new THREE.Color('#300c08'),
      emissiveIntensity: 0.18,
    });
    const pageMat = new THREE.MeshStandardMaterial({
      map: pagesTex,
      roughness: 0.88,
      metalness: 0,
      emissive: new THREE.Color('#ffeccf'),
      emissiveIntensity: 0.15,
    });
    const spineMat = new THREE.MeshStandardMaterial({
      color: '#5a140f',
      roughness: 0.70,
      metalness: 0.05,
    });

    const bw = 0.36;
    const bh = 0.46;
    const ct = 0.024;
    const pt = 0.042;

    const spineMesh = new THREE.Mesh(new THREE.BoxGeometry(0.052, bh, ct), spineMat);
    spineMesh.castShadow = true;
    this.bookTilt.add(spineMesh);

    // Left cover + left page block (pivots around spine x=0)
    this.bookTilt.add(this.leftCoverPivot);
    const lCov = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, ct), coverMat);
    lCov.position.set(-bw / 2, 0, -ct / 2);
    lCov.castShadow = true;
    const lPag = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.025, bh - 0.03, pt), pageMat);
    lPag.position.set(-(bw - 0.025) / 2, 0, pt / 2);
    this.leftCoverPivot.add(lCov, lPag);

    // Right cover + right page block
    this.bookTilt.add(this.rightCoverPivot);
    const rCov = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, ct), coverMat);
    rCov.position.set(bw / 2, 0, -ct / 2);
    rCov.castShadow = true;
    const rPag = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.025, bh - 0.03, pt), pageMat);
    rPag.position.set((bw - 0.025) / 2, 0, pt / 2);
    this.rightCoverPivot.add(rCov, rPag);

    // Single turning leaf inside the small book
    this.flipLeafPivot.position.set(0, 0, pt + 0.005);
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.03, bh - 0.035), pageMat);
    leaf.position.set((bw - 0.03) / 2, 0, 0);
    (leaf.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    this.flipLeafPivot.add(leaf);
    this.bookTilt.add(this.flipLeafPivot);

    // Drifting arcane SGA glyph sprites spiraling gently around the table
    for (let i = 0; i < 14; i++) {
      const rTex = makeRuneGlyphTexture(100 + i * 17);
      this.textures.push(rTex);
      const sMat = new THREE.SpriteMaterial({
        map: rTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(sMat);
      sp.scale.setScalar(0.08 + (i % 3) * 0.02);
      this.group.add(sp);
      this.runes.push({
        sprite: sp,
        angle: (i / 14) * Math.PI * 2,
        radius: 0.42 + (i % 4) * 0.14,
        speed: 0.35 + (i % 3) * 0.14,
        heightPhase: i * 0.73,
      });
    }
  }

  setOpen(open: boolean) {
    this.targetOpen = open;
  }

  update(dt: number, cameraPos: THREE.Vector3) {
    this.clockT += dt;

    const tgt = this.targetOpen ? 1 : 0;
    const speed = this.targetOpen ? 6.4 : 4.2;
    this.openAmt += (tgt - this.openAmt) * Math.min(1, speed * dt);

    // Continuous idle spin when closed; turns cleanly toward camera when opening (vanilla MC behavior)
    this.idleSpin = (this.idleSpin + dt * 0.85 * (1 - this.openAmt * 0.88)) % (Math.PI * 2);

    const worldTablePos = new THREE.Vector3();
    this.group.getWorldPosition(worldTablePos);
    const camYaw = Math.atan2(cameraPos.x - worldTablePos.x, cameraPos.z - worldTablePos.z);

    // Shortest angular interpolation from idleSpin to camYaw
    let diff = ((camYaw - this.idleSpin + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.bookPivot.rotation.y = this.idleSpin + diff * this.openAmt;

    // Vanilla bobbing hover + extra lift when opening
    const bob = Math.sin(this.clockT * 2.2) * (0.036 * (1 - this.openAmt * 0.5));
    this.bookPivot.position.y = 1.07 + bob + this.openAmt * 0.24;

    // Closed book lies gently tilted horizontal (+1.18 rad), unfolds upright toward viewer when open (-0.28 rad)
    this.bookTilt.rotation.x = THREE.MathUtils.lerp(-1.18, -0.26, this.openAmt);
    const sc = THREE.MathUtils.lerp(1.0, 1.32, this.openAmt);
    this.bookTilt.scale.setScalar(sc);

    // Covers stay nearly shut when idle spinning, spread wide open (~158°) like vanilla MC
    const wingClosed = Math.PI * 0.47;
    const wingOpen = 0.20;
    const wingAngle = THREE.MathUtils.lerp(wingClosed, wingOpen, this.openAmt);
    this.leftCoverPivot.rotation.y = wingAngle;
    this.rightCoverPivot.rotation.y = -wingAngle;

    // Gentle flutter on the tiny turning leaf when open
    if (this.openAmt > 0.25) {
      this.flipPhase = (this.flipPhase + dt * 1.4) % (Math.PI * 2);
      this.flipLeafPivot.visible = true;
      this.flipLeafPivot.rotation.y = Math.sin(this.flipPhase) * 0.35 - 0.15;
    } else {
      this.flipLeafPivot.visible = false;
    }

    this.tableGlow.intensity = THREE.MathUtils.lerp(0.65, 1.55, this.openAmt) + Math.sin(this.clockT * 3.1) * 0.10;

    // Update drifting SGA runes
    for (const r of this.runes) {
      r.angle += dt * r.speed * (1 + this.openAmt * 0.8);
      const rad = r.radius * THREE.MathUtils.lerp(1.0, 1.24, this.openAmt);
      const hy = 0.86 + ((this.clockT * 0.22 + r.heightPhase) % 0.85);
      r.sprite.position.set(Math.cos(r.angle) * rad, hy, Math.sin(r.angle) * rad);
      const fade = Math.sin((((this.clockT * 0.22 + r.heightPhase) % 0.85) / 0.85) * Math.PI);
      const mat = r.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.max(0, fade) * THREE.MathUtils.lerp(0.45, 0.82, this.openAmt);
    }
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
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
