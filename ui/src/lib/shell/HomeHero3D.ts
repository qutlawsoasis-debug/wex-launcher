/**
 * HomeHero3D — Physical diegetic 3D world-space hero anchored permanently in
 * front of Cam_Home inside the Minecraft village scene.
 *
 * Unlike a flat HTML overlay that abruptly disappears on click, this mesh stays
 * bolted in 3D space at all times: when the user clicks the Enchanting Table
 * (or any Dock tab), the camera smoothly glides right past the floating version
 * selector, digits, status line, and Play button — zero jarring pop-out!
 */
import * as THREE from 'three';
import { builds, type Build } from './builds.svelte';
import { launch } from './launch.svelte';
import { network } from '../design/network.svelte';
import { router } from './router.svelte';
import { toasts } from './toast.svelte';
import { formatError } from '../design/errors';
import { i18n, t, tn } from '../i18n';

const CW = 1024;
const CH = 560;
const FONT = "'Onest Variable', 'Onest', 'Segoe UI', system-ui, sans-serif";

interface HitBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

function easeOutQuint(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3.2);
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export class HomeHero3D {
  readonly mesh: THREE.Mesh;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private hits: HitBox[] = [];
  private hoverId: string | null = null;
  private pressedId: string | null = null;
  private unsubs: Array<() => void> = [];
  private disposed = false;

  // Signature tracking for dirty redraws
  private lastSig = '';
  private lastLang = i18n.locale;

  // Smooth odometer & sliding underline animation state
  private prevVerText = '';
  private curVerText = '';
  private verAnimT = 1;
  private verDir: 1 | -1 = 1;
  private indFromX = 0;
  private indFromW = 0;
  private indCurX = 0;
  private indCurW = 0;
  private indTgtX = 0;
  private indTgtW = 0;
  private indAnimT = 1;
  private indReady = false;
  private clockT = 0;
  private dirty = true;

  // Optional tab layout measurements cached for smooth underline interpolation
  private tabRects = new Map<string, { x: number; w: number }>();

  constructor(camera: THREE.PerspectiveCamera, maxAniso = 8, useMipmaps = true) {
    this.camera = camera;
    this.canvas = document.createElement('canvas');
    this.canvas.width = CW;
    this.canvas.height = CH;
    this.ctx = this.canvas.getContext('2d')!;

    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = useMipmaps;
    this.tex.anisotropy = useMipmaps ? Math.max(1, maxAniso) : 1;

    const geo = new THREE.PlaneGeometry(1, CH / CW);
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'Wex_HomeHero3D';
    this.mesh.renderOrder = 5;
    this.mesh.visible = true;

    this.bindEvents();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!this.disposed) this.dirty = true;
      });
    }
    this.redraw();
  }

  /** Anchors the floating hero permanently in 3D world space facing Cam_Home. */
  setAnchor(camPos: THREE.Vector3, camQuat: THREE.Quaternion, fovDeg: number, enchantPos?: THREE.Vector3) {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat).normalize();
    const refDist = enchantPos ? camPos.distanceTo(enchantPos) : 26;
    const dist = Math.min(12.0, Math.max(6.5, refDist * 0.44));
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
    const planeH = visH * 0.48;
    const planeW = planeH * (CW / CH);

    this.mesh.position.copy(camPos).addScaledVector(fwd, dist);
    this.mesh.quaternion.copy(camQuat);
    this.mesh.scale.set(planeW, planeW, 1);
    this.mesh.updateMatrixWorld(true);
  }

  private getActiveBuild(): Build | null {
    return builds.list.find((b) => b.id === builds.selectedId) ?? builds.list[0] ?? null;
  }

  private getStatusLine(activeBuild: Build | null): string {
    if (!activeBuild) return '';
    if (!activeBuild.installed) return t('home.not_installed_short');
    const parts: string[] = [];
    if (activeBuild.mods !== null) parts.push(tn('shell.mods', activeBuild.mods));
    parts.push('Fabric');
    if (activeBuild.java !== null) parts.push(`Java ${activeBuild.java}`);
    return parts.join(' · ');
  }

  private getCanPlay(activeBuild: Build | null): boolean {
    if (launch.phase !== 'idle') return true;
    if (!builds.loaded) return false;
    if (!activeBuild) return true;
    if (!activeBuild.installed && !network.isOnline) return false;
    return true;
  }

  private async chooseVersion(b: Build) {
    if (launch.busy || b.id === builds.selectedId) return;
    const prev = this.curVerText || builds.selectedId;
    const i0 = builds.list.findIndex((x) => x.id === builds.selectedId);
    const i1 = builds.list.findIndex((x) => x.id === b.id);
    this.verDir = i1 >= i0 ? 1 : -1;
    this.prevVerText = prev;
    this.curVerText = b.id;
    const reduced =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.reduceMotion === 'true';
    this.verAnimT = reduced ? 1 : 0;
    this.dirty = true;
    try {
      await builds.select(b.id);
    } catch (e) {
      toasts.show(t('shell.select_failed'), formatError(e, 'settings').description);
    }
    this.dirty = true;
  }

  private primaryAction() {
    const activeBuild = this.getActiveBuild();
    if (launch.phase === 'idle') {
      if (!activeBuild) {
        void builds.load();
        return;
      }
      void launch.start();
    } else if (launch.phase === 'launching') {
      void launch.cancel();
    } else {
      void launch.stop();
    }
  }

  private isBlocked(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '.dock, .chrome, .winctl, .sheet-scrim, .sheet-card, .modal, .cmd-bg, .toast, .update-slot-float, .enchant-hotspot, .deeplink-scrim'
      )
    );
  }

  private raycastHit(clientX: number, clientY: number): HitBox | null {
    if (router.route !== 'home') return null;
    this.ndc.x = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.ndc.y = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const res = this.raycaster.intersectObject(this.mesh, false);
    if (!res.length || !res[0].uv) return null;
    const px = res[0].uv.x * CW;
    const py = (1 - res[0].uv.y) * CH;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) {
        return h;
      }
    }
    return null;
  }

  private bindEvents() {
    const onMove = (e: PointerEvent) => {
      if (router.route !== 'home' || this.isBlocked(e.target)) {
        if (this.hoverId) {
          this.hoverId = null;
          this.dirty = true;
          if (document.body.style.cursor === 'pointer') document.body.style.cursor = '';
        }
        return;
      }
      const hit = this.raycastHit(e.clientX, e.clientY);
      const nextId = hit?.id ?? null;
      if (nextId !== this.hoverId) {
        this.hoverId = nextId;
        this.dirty = true;
      }
      document.body.style.cursor = hit ? 'pointer' : '';
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || router.route !== 'home' || this.isBlocked(e.target)) return;
      const hit = this.raycastHit(e.clientX, e.clientY);
      if (!hit) return;
      e.stopPropagation();
      this.pressedId = hit.id;
      this.dirty = true;
      hit.onClick();
    };

    const onUp = () => {
      if (this.pressedId) {
        this.pressedId = null;
        this.dirty = true;
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, { passive: true });
    this.unsubs.push(() => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp);
      if (document.body.style.cursor === 'pointer') document.body.style.cursor = '';
    });
  }

  update(dt: number): boolean {
    const reduced =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.reduceMotion === 'true';

    this.clockT += dt;
    if (i18n.locale !== this.lastLang) {
      this.lastLang = i18n.locale;
      this.dirty = true;
    }

    const activeBuild = this.getActiveBuild();
    const displayVer = activeBuild ? activeBuild.id : builds.loaded ? 'Wex' : '';
    if (displayVer && displayVer !== this.curVerText) {
      if (this.curVerText) {
        const i0 = builds.list.findIndex((x) => x.id === this.curVerText);
        const i1 = builds.list.findIndex((x) => x.id === displayVer);
        this.verDir = i1 >= i0 ? 1 : -1;
        this.prevVerText = this.curVerText;
        this.verAnimT = reduced ? 1 : 0;
      }
      this.curVerText = displayVer;
      this.dirty = true;
    }

    const sig = [
      displayVer,
      builds.list.map((b) => `${b.id}:${b.installed ? 1 : 0}:${b.mods ?? -1}:${b.java ?? -1}`).join(','),
      builds.loaded ? 1 : 0,
      network.isOnline ? 1 : 0,
      launch.phase,
      launch.stage ?? '',
      Math.round(launch.percent ?? -1),
      launch.version ?? '',
      router.route === 'home' ? 1 : 0,
    ].join('|');
    if (sig !== this.lastSig) {
      this.lastSig = sig;
      this.dirty = true;
    }

    if (this.verAnimT < 1) {
      this.verAnimT = reduced ? 1 : Math.min(1, this.verAnimT + dt / 0.42);
      this.dirty = true;
    }
    if (this.indAnimT < 1) {
      this.indAnimT = reduced ? 1 : Math.min(1, this.indAnimT + dt / 0.36);
      const e = easeOutQuint(this.indAnimT);
      this.indCurX = this.indFromX + (this.indTgtX - this.indFromX) * e;
      this.indCurW = this.indFromW + (this.indTgtW - this.indFromW) * e;
      this.dirty = true;
    }
    if (launch.phase === 'launching' && launch.percent === null && !reduced) {
      this.dirty = true;
    }

    if (!this.dirty) return false;
    this.dirty = false;
    this.redraw();
    return true;
  }

  private redraw() {
    const c = this.ctx;
    c.clearRect(0, 0, CW, CH);
    this.hits = [];

    const activeBuild = this.getActiveBuild();
    const displayVer = activeBuild ? activeBuild.id : builds.loaded ? 'Wex' : '';
    const statusLine = this.getStatusLine(activeBuild);
    const canPlay = this.getCanPlay(activeBuild);
    const interactive = router.route === 'home';

    // 1. Version selector tabs + sliding golden underline
    if (builds.list.length > 1) {
      const gap = 36;
      c.font = `600 26px ${FONT}`;
      const widths = builds.list.map((b) => Math.ceil(c.measureText(b.id).width));
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (builds.list.length - 1);
      let tx = CW / 2 - totalW / 2;
      const tabY = 82;
      this.tabRects.clear();

      builds.list.forEach((b, i) => {
        const bw = widths[i];
        const active = b.id === builds.selectedId;
        const hov = this.hoverId === `ver:${b.id}` && !launch.busy;
        this.tabRects.set(b.id, { x: tx, w: bw });

        c.save();
        c.font = `${active ? '700' : '500'} 26px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.shadowColor = 'rgba(0, 0, 0, 0.78)';
        c.shadowBlur = 12;
        c.shadowOffsetY = 2;
        c.fillStyle = active ? '#faf6ee' : hov ? '#fff8eb' : 'rgba(255, 250, 240, 0.72)';
        c.fillText(b.id, tx + bw / 2, tabY);
        c.restore();

        if (interactive && !launch.busy) {
          this.hits.push({
            id: `ver:${b.id}`,
            x: tx - 14,
            y: tabY - 24,
            w: bw + 28,
            h: 48,
            onClick: () => void this.chooseVersion(b),
          });
        }
        tx += bw + gap;
      });

      const actRect = this.tabRects.get(builds.selectedId);
      if (actRect) {
        if (!this.indReady) {
          this.indCurX = this.indFromX = this.indTgtX = actRect.x;
          this.indCurW = this.indFromW = this.indTgtW = actRect.w;
          this.indAnimT = 1;
          this.indReady = true;
        } else if (Math.abs(actRect.x - this.indTgtX) > 0.5 || Math.abs(actRect.w - this.indTgtW) > 0.5) {
          this.indFromX = this.indCurX;
          this.indFromW = this.indCurW;
          this.indTgtX = actRect.x;
          this.indTgtW = actRect.w;
          const reduced =
            typeof document !== 'undefined' &&
            document.documentElement.dataset.reduceMotion === 'true';
          if (reduced) {
            this.indCurX = actRect.x;
            this.indCurW = actRect.w;
            this.indAnimT = 1;
          } else {
            this.indAnimT = 0;
          }
        }
        c.save();
        const ig = c.createLinearGradient(this.indCurX, 0, this.indCurX + this.indCurW, 0);
        ig.addColorStop(0, '#e6aa52');
        ig.addColorStop(1, '#f5cf84');
        c.shadowColor = 'rgba(230, 170, 82, 0.55)';
        c.shadowBlur = 12;
        c.fillStyle = ig;
        rr(c, this.indCurX, tabY + 22, this.indCurW, 4, 2);
        c.fill();
        c.restore();
      }
    }

    // 2. Hero version digits with dual-digit smooth odometer roll
    if (displayVer) {
      const cy = 224;
      const fs = 178;
      c.font = `700 ${fs}px ${FONT}`;
      const chars = displayVer.split('');
      const track = 2;
      const charWidths = chars.map((ch, idx) => {
        const prev = this.prevVerText[idx];
        const wCur = c.measureText(ch).width;
        const wOld = prev ? c.measureText(prev).width : wCur;
        return Math.max(wCur, wOld) + track;
      });
      const totalW = charWidths.reduce((a, b) => a + b, 0);
      let dx = CW / 2 - totalW / 2;
      const anim = this.verAnimT < 1 && this.prevVerText !== '' && this.prevVerText !== displayVer;
      const e = easeOutQuint(this.verAnimT);
      const slotH = 196;

      chars.forEach((ch, idx) => {
        const sw = charWidths[idx];
        const oldCh = this.prevVerText[idx] ?? '';
        const changed = anim && oldCh !== ch;
        c.save();
        c.font = `700 ${fs}px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f5f1e6';
        c.shadowColor = 'rgba(0, 0, 0, 0.58)';
        c.shadowBlur = 22;
        c.shadowOffsetY = 6;
        if (changed) {
          c.beginPath();
          c.rect(dx - 6, cy - slotH / 2, sw + 12, slotH);
          c.clip();
          const travel = slotH * 0.72 * this.verDir;
          c.globalAlpha = Math.max(0, 1 - e * 1.15);
          if (oldCh) c.fillText(oldCh, dx + sw / 2, cy - e * travel);
          c.globalAlpha = Math.min(1, e * 1.15);
          c.fillText(ch, dx + sw / 2, cy + (1 - e) * travel);
        } else {
          c.fillText(ch, dx + sw / 2, cy);
        }
        c.restore();
        dx += sw;
      });
    }

    // 3. Status dot + line
    if (statusLine) {
      const sy = 344;
      c.font = `500 28px ${FONT}`;
      const tw = c.measureText(statusLine).width;
      const dotR = 7;
      const gap = 14;
      const sx = CW / 2 - (dotR * 2 + gap + tw) / 2;

      c.save();
      c.fillStyle = activeBuild?.installed ? '#4ade80' : '#f5a623';
      c.shadowColor = activeBuild?.installed ? 'rgba(74, 222, 128, 0.55)' : 'rgba(245, 166, 35, 0.55)';
      c.shadowBlur = 10;
      c.beginPath();
      c.arc(sx + dotR, sy, dotR, 0, Math.PI * 2);
      c.fill();
      c.restore();

      c.save();
      c.font = `500 28px ${FONT}`;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = '#f5f1e6';
      c.shadowColor = 'rgba(0, 0, 0, 0.76)';
      c.shadowBlur = 12;
      c.shadowOffsetY = 2;
      c.fillText(statusLine, sx + dotR * 2 + gap, sy + 1);
      c.restore();
    }

    // 4. Tactile Minecraft green primary CTA button
    const btnLabel =
      !activeBuild && builds.loaded
        ? t('common.retry')
        : launch.phase === 'idle'
          ? activeBuild && !activeBuild.installed
            ? t('home.download_and_play')
            : t('shell.play')
          : launch.phase === 'launching'
            ? t('shell.cancel')
            : t('shell.stop');
    const showTri = Boolean(activeBuild || !builds.loaded) && launch.phase === 'idle';
    const isDanger = launch.phase === 'running';
    c.font = `700 30px ${FONT}`;
    const btnW = Math.max(352, Math.ceil(c.measureText(showTri ? `▸  ${btnLabel}` : btnLabel).width) + 96);
    const btnH = 82;
    const bx = CW / 2 - btnW / 2;
    const hov = this.hoverId === 'play' && canPlay;
    const prs = this.pressedId === 'play' && canPlay;
    const by = 398 + (prs ? 4 : hov ? -1 : 0);

    c.save();
    if (!canPlay) c.globalAlpha = 0.45;
    // Soft ambient drop shadow + solid Minecraft bottom bevel
    if (!prs) {
      c.fillStyle = 'rgba(0, 0, 0, 0.36)';
      rr(c, bx, by + 10, btnW, btnH, 10);
      c.fill();
      c.fillStyle = isDanger ? '#7f1d1d' : '#1f4b13';
      rr(c, bx, by + 7, btnW, btnH, 10);
      c.fill();
    }
    c.fillStyle = isDanger ? (hov ? '#ef4444' : '#dc2626') : hov ? '#489a30' : '#3c8527';
    rr(c, bx, by, btnW, btnH, 10);
    c.fill();
    c.strokeStyle = isDanger ? '#7f1d1d' : '#1d4412';
    c.lineWidth = 2.5;
    c.stroke();

    // Inner top sheen
    c.strokeStyle = isDanger ? 'rgba(255, 200, 200, 0.38)' : 'rgba(168, 236, 134, 0.48)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(bx + 12, by + 3);
    c.lineTo(bx + btnW - 12, by + 3);
    c.stroke();

    c.fillStyle = '#f7f4ec';
    c.font = `700 30px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0, 0, 0, 0.45)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 2;
    c.fillText(showTri ? `▸  ${btnLabel}` : btnLabel, CW / 2, by + btnH / 2 + 1);
    c.restore();

    if (interactive && canPlay) {
      this.hits.push({
        id: 'play',
        x: bx,
        y: 396,
        w: btnW,
        h: btnH + 10,
        onClick: () => this.primaryAction(),
      });
    }

    // 5. Launch progress bar when downloading / running
    if (launch.phase !== 'idle') {
      const pw = 420;
      const px = CW / 2 - pw / 2;
      const py = 504;
      c.fillStyle = 'rgba(255, 255, 255, 0.16)';
      rr(c, px, py, pw, 5, 3);
      c.fill();
      if (launch.percent === null) {
        const slide = ((this.clockT * 0.85) % 1) * (pw * 1.35) - pw * 0.35;
        const fx = Math.max(px, px + slide);
        const fw = Math.min(px + pw, px + slide + pw * 0.35) - fx;
        if (fw > 0) {
          c.fillStyle = '#f5f1e6';
          rr(c, fx, py, fw, 5, 3);
          c.fill();
        }
      } else {
        const fw = Math.max(8, (Math.max(0, Math.min(100, launch.percent)) / 100) * pw);
        c.fillStyle = '#f5f1e6';
        rr(c, px, py, fw, 5, 3);
        c.fill();
      }
      const pTxt =
        launch.phase === 'running'
          ? t('shell.build_name', { ver: launch.version ?? builds.selectedId })
          : `${launch.stage || '…'}${launch.percent !== null ? ` · ${Math.round(launch.percent)}%` : ''}`;
      c.save();
      c.font = `500 23px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'top';
      c.fillStyle = 'rgba(245, 241, 230, 0.88)';
      c.shadowColor = 'rgba(0, 0, 0, 0.72)';
      c.shadowBlur = 8;
      c.fillText(pTxt, CW / 2, py + 14);
      c.restore();
    }

    this.tex.needsUpdate = true;
  }

  dispose() {
    this.disposed = true;
    this.unsubs.forEach((fn) => fn());
    this.tex.dispose();
    this.mesh.geometry.dispose();
    if (this.mesh.material instanceof THREE.Material) this.mesh.material.dispose();
  }
}
