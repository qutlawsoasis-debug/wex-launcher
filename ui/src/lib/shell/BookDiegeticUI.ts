/**
 * BookDiegeticUI — TRUE 3D diegetic menu renderer for Wex Launcher.
 *
 * Every single heading, paragraph, wax-seal button, cartouche stamp, checkbox,
 * search bar, slider, mod icon, skin portrait, cape swatch, and scrollbar is
 * rendered DIRECTLY onto Book3D's 1024x1280 curved WebGL CanvasTextures —
 * ZERO floating HTML divs pasted over the book!
 *
 * Interaction uses real 3D THREE.Raycaster UV hit-testing against the curved
 * leftPage/rightPage meshes plus the 5 swallowtail bookmark ribbons at the top.
 * Text input routes through one hidden zero-size native <input> so Russian &
 * English keyboards, IME, selection, paste, and caret rendering work seamlessly
 * straight inside the 3D parchment texture.
 */

import * as THREE from 'three';
import { makeParchmentCanvas, type BookChapter, type Book3D } from './Book3D';
import { builds, type LauncherSettings } from './builds.svelte';
import { build, BUILD_TABS, type BuildTab, type ModEntry } from '../pages/build/build.svelte';
import { launch } from './launch.svelte';
import { accounts } from './accounts.svelte';
import { accountUi, openSignIn } from './accountUi.svelte';
import { wardrobe, fileToBase64, looksSlim, safeName, type SavedSkin } from '../pages/wardrobe/wardrobe.svelte';
import { createDefaultSkinCanvas } from '../pages/wardrobe/defaultSkin';
import { drawThumb, loadImage, toSkinCanvas, isCapeSize, NICK_RE } from '../pages/wardrobe/skinRig';
import { rooms } from '../pages/friends/rooms.svelte';
import { friendsLive, type FriendItem, type FriendRequestItem, type LobbyInviteItem } from '../services/friendsLive';
import { describeConnection } from '../pages/friends/friendsState';
import { friendsIntent } from '../pages/friends/friendsIntent.svelte';
import { worldCharacter } from './worldCharacter.svelte';
import { bookPrefs } from './bookPrefs.svelte';
import { playPageFlip, playBookClick, playQuillType } from './bookAudio';
import { router, buildRoute } from './router.svelte';
import { theme } from '../design/theme.svelte';
import { applyLook } from './look';
import { toasts } from './toast.svelte';
import { formatError } from '../design/errors';
import { pickFiles, pickImageFile } from './filePick';
import { call } from './ipc';
import { i18n, t, tn } from '../i18n';
import { formatSize as formatBytes, formatDate } from './format';

const W = 1024;
const H = 1280;
const FONT = "Georgia, Cambria, 'Palatino Linotype', 'Times New Roman', serif";
const CHAPTER_ORDER: BookChapter[] = ['builds', 'servers', 'friends', 'wardrobe', 'options'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

// Consistent manuscript spacing scale (proximity & rhythm)
const G_XS = 12;
const G_SM = 18;
const G_MD = 26;
const G_LG = 36;

const INK = '#140a03';
const INK_2 = '#281508';
const INK_3 = '#462a14';
const CRIMSON = '#7f1f18';
const CRIMSON_HI = '#9b2c22';
const GREEN = '#24571a';
const RULE = 'rgba(78, 48, 22, 0.28)';
const RULE_DOT = 'rgba(78, 48, 22, 0.24)';

type Side = 'left' | 'right';
type InputId =
  | 'mods_q'
  | 'srv_name'
  | 'srv_addr'
  | 'fr_add'
  | 'room_code'
  | 'wd_nick'
  | 'opt_q'
  | 'java_path';

interface HitBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cursor: 'pointer' | 'text' | 'ew-resize';
  onClick?: (px: number, py: number) => void;
  onDrag?: (px: number, py: number) => void;
}

interface ServerItem {
  id?: string;
  name: string;
  address: string;
}

interface PingInfo {
  ok: boolean;
  motd?: string;
  online?: number;
  max?: number;
  ms?: number;
}

interface Achievement {
  id: string;
  title: string;
  description: string;
  target: number;
  current: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

const TAB_LABELS: Record<BuildTab, string> = {
  mods: 'build.tab_mods',
  worlds: 'build.tab_worlds',
  packs: 'build.tab_packs',
  shaders: 'build.tab_shaders',
  shots: 'build.tab_shots',
  backups: 'build.tab_backups',
  settings: 'build.tab_settings',
};

const OPT_SECS = ['accounts', 'game', 'gfx', 'look', 'launcher', 'data', 'keys'] as const;
type OptSec = (typeof OPT_SECS)[number];
const OPT_SEC_LABELS: Record<OptSec, string> = {
  accounts: 'acc.section',
  game: 'settings2.sec_game',
  gfx: 'settings2.sec_gfx',
  look: 'settings2.sec_look',
  launcher: 'settings2.sec_launcher',
  data: 'settings2.sec_data',
  keys: 'settings2.sec_keys',
};

const PRESETS: Array<[string, string]> = [
  ['Low', 'settings2.preset_low'],
  ['Medium', 'settings2.preset_medium'],
  ['High', 'settings2.preset_high'],
  ['Ultra', 'settings2.preset_ultra'],
];

const HOTKEYS: Array<[string, string]> = [
  ['settings2.key_search', 'settings2.kbd_search'],
  ['settings2.key_play', 'settings2.kbd_play'],
  ['settings2.key_build1', 'settings2.kbd_build1'],
  ['settings2.key_build2', 'settings2.kbd_build2'],
  ['settings2.key_back', 'settings2.kbd_back'],
  ['settings2.key_forward', 'settings2.kbd_forward'],
  ['settings2.key_close', 'settings2.kbd_close'],
];

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function clipText(c: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (!text) return '';
  if (c.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && c.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function wrapLines(c: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 3): string[] {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (c.measureText(next).width <= maxW) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur) lines.push(clipText(c, cur, maxW));
  return lines;
}

export class BookDiegeticUI {
  private book: Book3D;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private baseCache = new Map<string, HTMLCanvasElement>();
  private imgCache = new Map<string, HTMLImageElement>();
  private thumbCache = new Map<string, HTMLCanvasElement>();
  private hiddenInput: HTMLInputElement;
  private onOpenOnboarding: () => void;

  private activeChapter: BookChapter = 'builds';
  private buildTab: BuildTab = 'mods';
  private friendsTab: 'friends' | 'rooms' | 'server' | 'cloud' = 'friends';
  private wardrobeTab: 'skins' | 'capes' | 'profile' = 'skins';
  private optSec: OptSec = 'game';

  private modsFilter: 'all' | 'on' = 'all';
  private modsBusy = new Set<string>();
  private modsQ = '';

  private servers: ServerItem[] | null = null;
  private pings: Record<string, PingInfo> = {};
  private srvEditing: ServerItem | 'new' | null = null;
  private srvName = '';
  private srvAddr = '';
  private srvRemoveArmed = false;
  private srvSaving = false;

  private frFilter: 'all' | 'game' | 'online' = 'all';
  private frAddCode = '';
  private frBusy = false;
  private roomCode = '';
  private frList: FriendItem[] = [...friendsLive.friends];
  private frReqs: FriendRequestItem[] = [...friendsLive.requests];
  private frInvites: LobbyInviteItem[] = [...friendsLive.invites];
  private frConn = { ...friendsLive.connection };

  private wdAuto = false;
  private wdTurn = -24;
  private wdNick = '';
  private wdNickTouched = false;
  private accordions = new Set<string>(['rm:lan', 'rm:opn', 'wd:saved']);
  private achievements: Achievement[] = [];

  private optSettings: LauncherSettings | null = null;
  private optMemGb = 6;
  private optQ = '';
  private optCacheText = '';
  private optCacheBytes = 0;
  private optDataDir = '';
  private optVersion = '';
  private optUpdateText = '';
  private optChecking = false;
  private optCleaning = false;
  private optResetArmed = false;
  private optSignOutArmed: string | null = null;
  private optUsedMb: number | null = null;
  private buildJavaMode: 'auto' | 'custom' = 'auto';
  private buildJavaPath = '';
  private buildVerifying = false;
  private buildVerifyText = '';

  private scrollY: Record<Side, number> = { left: 0, right: 0 };
  private maxScroll: Record<Side, number> = { left: 0, right: 0 };
  private hits: Record<Side, HitBox[]> = { left: [], right: [] };
  private hoverId: string | null = null;
  private hoverSide: Side | null = null;
  private focusedInput: InputId | null = null;
  private focusedSide: Side = 'right';
  private activeSlider: { side: Side; id: string } | null = null;
  private cursorBlink = true;
  private blinkTimer = 0;
  private lastFocusAt = 0;
  private subTabReveal = 1;
  private dirtyL = true;
  private dirtyR = true;
  private currentVer = '';
  private lastLang = i18n.locale;
  private lastSignature = '';
  private wdAutoRaf = 0;
  private unsubs: Array<() => void> = [];
  private disposed = false;

  constructor(book: Book3D, camera: THREE.PerspectiveCamera, onOpenOnboarding: () => void) {
    this.book = book;
    this.camera = camera;
    this.onOpenOnboarding = onOpenOnboarding;

    this.hiddenInput = document.createElement('input');
    this.hiddenInput.type = 'text';
    this.hiddenInput.autocomplete = 'off';
    this.hiddenInput.spellcheck = false;
    this.hiddenInput.setAttribute('aria-hidden', 'true');
    Object.assign(this.hiddenInput.style, {
      position: 'fixed',
      left: '-9999px',
      top: '0',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.hiddenInput);

    const onIn = () => {
      if (!this.focusedInput) return;
      this.setInputValue(this.focusedInput, this.hiddenInput.value);
      playQuillType();
      this.markSideDirty(this.focusedSide);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!this.focusedInput) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.blurInput();
        return;
      } else if (e.key === 'Enter') {
        const fid = this.focusedInput;
        if (fid === 'srv_name' || fid === 'srv_addr') void this.saveServer();
        else if (fid === 'fr_add') void this.addFriend();
        else if (fid === 'room_code') void rooms.join(this.roomCode);
        else if (fid === 'java_path') void this.saveBuildJava();
      }
      this.cursorBlink = true;
      this.blinkTimer = 0;
      this.markSideDirty(this.focusedSide);
    };
    const onBlur = () => {
      if (performance.now() - this.lastFocusAt < 120) {
        queueMicrotask(() => {
          if (this.focusedInput && !this.disposed) this.hiddenInput.focus({ preventScroll: true });
        });
        return;
      }
      if (this.focusedInput) {
        this.focusedInput = null;
        this.markSideDirty(this.focusedSide);
      }
    };
    this.hiddenInput.addEventListener('input', onIn);
    this.hiddenInput.addEventListener('keydown', onKey);
    this.hiddenInput.addEventListener('blur', onBlur);
    this.unsubs.push(() => {
      this.hiddenInput.removeEventListener('input', onIn);
      this.hiddenInput.removeEventListener('keydown', onKey);
      this.hiddenInput.removeEventListener('blur', onBlur);
    });

    this.unsubs.push(
      friendsLive.onData((d) => {
        this.frList = [...(d.friends ?? [])];
        this.frReqs = [...(d.incoming_requests ?? [])];
        this.frInvites = [...(d.incoming_invites ?? [])];
        if (this.activeChapter === 'friends') this.dirtyR = true;
      }),
      friendsLive.onConnection((c) => {
        this.frConn = { ...c };
        if (this.activeChapter === 'friends') this.dirtyR = true;
      })
    );

    this.book.setOnFlipEnd(() => {
      this.scrollY.left = 0;
      this.scrollY.right = 0;
      this.dirtyL = true;
      this.dirtyR = true;
      this.redrawRestingNow();
    });

    worldCharacter.turnDeg = this.wdTurn;
    this.bindPointerEvents();
    this.paintBaseIfNeeded();
  }

  private bindPointerEvents() {
    const onMove = (e: PointerEvent) => {
      if (!this.book.group.visible || this.book.getOpenAmount() < 0.45) {
        this.book.setHoveredRibbon(-1);
        return;
      }
      if (this.isBlockedByChrome(e.target)) {
        this.clearHover();
        return;
      }
      if (this.activeSlider) {
        const hit = this.raycastSide(e.clientX, e.clientY, this.activeSlider.side);
        if (hit) {
          const box = this.hits[this.activeSlider.side].find((b) => b.id === this.activeSlider!.id);
          box?.onDrag?.(hit.px, hit.py);
        }
        return;
      }
      const ribIdx = this.raycastRibbon(e.clientX, e.clientY);
      this.book.setHoveredRibbon(ribIdx);
      if (ribIdx >= 0) {
        this.hoverId = null;
        this.hoverSide = null;
        document.body.style.cursor = 'pointer';
        return;
      }
      const hit = this.raycastPage(e.clientX, e.clientY);
      if (!hit) {
        this.clearHover();
        return;
      }
      const box = this.findHit(hit.side, hit.px, hit.py);
      const nextId = box?.id ?? null;
      if (nextId !== this.hoverId || hit.side !== this.hoverSide) {
        if (this.hoverSide) this.markSideDirty(this.hoverSide);
        this.hoverId = nextId;
        this.hoverSide = box ? hit.side : null;
        if (this.hoverSide) this.markSideDirty(this.hoverSide);
      }
      document.body.style.cursor = box ? box.cursor : 'default';
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (!this.book.group.visible || this.book.getOpenAmount() < 0.45) return;
      if (this.isBlockedByChrome(e.target)) return;

      const ribIdx = this.raycastRibbon(e.clientX, e.clientY);
      if (ribIdx >= 0) {
        e.stopPropagation();
        e.preventDefault();
        playBookClick();
        const ch = CHAPTER_ORDER[ribIdx];
        if (ch === 'builds') {
          const id = builds.selectedId || builds.list[0]?.id || '1.21.1';
          router.go(buildRoute(id));
        } else {
          router.go(ch);
        }
        return;
      }

      const hit = this.raycastPage(e.clientX, e.clientY);
      if (!hit) {
        this.blurInput();
        return;
      }
      e.stopPropagation();
      const box = this.findHit(hit.side, hit.px, hit.py);
      if (!box) {
        this.blurInput();
        return;
      }
      if (box.cursor !== 'text') {
        this.blurInput();
      } else {
        // Prevent browser's default mousedown focus shift onto <canvas>, keeping hiddenInput focused!
        this.focusedSide = hit.side;
        e.preventDefault();
      }
      if (box.onDrag) {
        this.activeSlider = { side: hit.side, id: box.id };
        box.onDrag(hit.px, hit.py);
      } else if (box.onClick) {
        playBookClick();
        box.onClick(hit.px, hit.py);
      }
      this.markSideDirty(hit.side);
    };

    const onUp = () => {
      this.activeSlider = null;
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.book.group.visible || this.book.getOpenAmount() < 0.45) return;
      if (this.isBlockedByChrome(e.target)) return;
      const hit = this.raycastPage(e.clientX, e.clientY);
      if (!hit) return;
      if (this.maxScroll[hit.side] <= 2) return;
      e.preventDefault();
      this.scrollY[hit.side] = Math.max(
        0,
        Math.min(this.maxScroll[hit.side], this.scrollY[hit.side] + e.deltaY * 1.15)
      );
      this.markSideDirty(hit.side);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: false });
    this.unsubs.push(() => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('wheel', onWheel);
      document.body.style.cursor = '';
    });
  }

  private isBlockedByChrome(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest('.dock, .top-nav, .sheet, .modal, .backdrop, .cmd, .toasts, .update-slot-float, .enchant-hotspot')
    );
  }

  private clearHover() {
    if (this.hoverId) {
      if (this.hoverSide) this.markSideDirty(this.hoverSide);
      this.hoverId = null;
      this.hoverSide = null;
    }
    this.book.setHoveredRibbon(-1);
    if (document.body.style.cursor) document.body.style.cursor = '';
  }

  private updateNdc(clientX: number, clientY: number) {
    this.ndc.x = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.ndc.y = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
  }

  private raycastRibbon(clientX: number, clientY: number): number {
    this.updateNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.book.ribbonMeshes, false);
    if (!hits.length) return -1;
    return this.book.ribbonMeshes.indexOf(hits[0].object as THREE.Mesh);
  }

  private raycastPage(clientX: number, clientY: number): { side: Side; px: number; py: number } | null {
    this.updateNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects([this.book.leftPage, this.book.rightPage], false);
    if (!hits.length || !hits[0].uv) return null;
    const side: Side = hits[0].object === this.book.leftPage ? 'left' : 'right';
    return {
      side,
      px: hits[0].uv.x * W,
      py: (1 - hits[0].uv.y) * H,
    };
  }

  private raycastSide(clientX: number, clientY: number, side: Side): { px: number; py: number } | null {
    this.updateNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const mesh = side === 'left' ? this.book.leftPage : this.book.rightPage;
    const hits = this.raycaster.intersectObject(mesh, false);
    if (!hits.length || !hits[0].uv) return null;
    return { px: hits[0].uv.x * W, py: (1 - hits[0].uv.y) * H };
  }

  /** Returns true when a screen click lands directly on the open 3D book mesh or its ribbons. */
  hitsBook(clientX: number, clientY: number): boolean {
    if (!this.book.group.visible || this.book.getOpenAmount() < 0.45) return false;
    return this.raycastRibbon(clientX, clientY) >= 0 || this.raycastPage(clientX, clientY) !== null;
  }

  private findHit(side: Side, px: number, py: number): HitBox | null {
    const list = this.hits[side];
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
    }
    return null;
  }

  private markSideDirty(s: Side) {
    if (s === 'left') this.dirtyL = true;
    else this.dirtyR = true;
  }

  private markDirty() {
    this.dirtyL = true;
    this.dirtyR = true;
  }

  private getBase(side: Side, ch: BookChapter): HTMLCanvasElement {
    const key = `${side}:${ch}`;
    let cv = this.baseCache.get(key);
    if (!cv) {
      cv = makeParchmentCanvas(side, ch, false);
      this.baseCache.set(key, cv);
    }
    return cv;
  }

  private paintBaseIfNeeded() {
    this.renderSideToCanvas('left', this.activeChapter, this.book.leftCanvas, true);
    this.renderSideToCanvas('right', this.activeChapter, this.book.rightCanvas, true);
    this.book.markDirty('all');
  }

  private getInputValue(id: InputId): string {
    switch (id) {
      case 'mods_q': return this.modsQ;
      case 'srv_name': return this.srvName;
      case 'srv_addr': return this.srvAddr;
      case 'fr_add': return this.frAddCode;
      case 'room_code': return this.roomCode;
      case 'wd_nick': return this.wdNick;
      case 'opt_q': return this.optQ;
      case 'java_path': return this.buildJavaPath;
    }
  }

  private setInputValue(id: InputId, val: string) {
    switch (id) {
      case 'mods_q': this.modsQ = val; this.scrollY.right = 0; break;
      case 'srv_name': this.srvName = val; break;
      case 'srv_addr': this.srvAddr = val; break;
      case 'fr_add': this.frAddCode = val; break;
      case 'room_code': this.roomCode = val.toUpperCase().slice(0, 12); break;
      case 'wd_nick':
        this.wdNickTouched = true;
        this.wdNick = val.slice(0, 16);
        this.queueNickSave();
        break;
      case 'opt_q': this.optQ = val; this.scrollY.right = 0; this.dirtyR = true; break;
      case 'java_path': this.buildJavaPath = val; break;
    }
  }

  private focusInput(id: InputId) {
    this.focusedInput = id;
    this.lastFocusAt = performance.now();
    this.hiddenInput.value = this.getInputValue(id);
    this.hiddenInput.focus({ preventScroll: true });
    const end = this.hiddenInput.value.length;
    try {
      this.hiddenInput.setSelectionRange(end, end);
    } catch {}
    this.cursorBlink = true;
    this.blinkTimer = 0;
    this.markDirty();
  }

  private blurInput() {
    if (!this.focusedInput) return;
    this.focusedInput = null;
    this.hiddenInput.blur();
    this.markDirty();
  }

  // ---- Data loading wired to the exact same Tauri IPC & reactive stores ----
  private ensureChapterData(ch: BookChapter, versionId: string) {
    if (ch === 'builds') {
      if (this.currentVer !== versionId) {
        this.currentVer = versionId;
        build.open(versionId);
        void build.loadBasics().then(() => this.markDirty());
        void build.loadTab(this.buildTab).then(() => { this.dirtyR = true; });
      }
      if (!this.optSettings) void this.loadSettings();
    } else if (ch === 'servers') {
      if (this.servers === null) void this.loadServers();
    } else if (ch === 'friends') {
      if (this.friendsTab === 'rooms') {
        void rooms.refreshLan().then(() => { this.dirtyR = true; });
        void rooms.refreshOpen().then(() => { this.dirtyR = true; });
      }
    } else if (ch === 'wardrobe') {
      if (!this.wdNickTouched) this.wdNick = wardrobe.state.nickname || builds.playerName;
      if (!this.achievements.length) void this.loadAchievements();
    } else if (ch === 'options') {
      if (!this.optSettings) void this.loadSettings();
      if (!this.optDataDir) void this.loadOptExtras();
      if (this.optUsedMb === null) void this.loadOptMem();
    }
  }

  private async loadServers() {
    try {
      this.servers = await call<ServerItem[]>('list_servers', { version: builds.selectedId });
    } catch {
      this.servers = [];
    }
    this.dirtyR = true;
    void Promise.all(
      (this.servers ?? []).map(async (s) => {
        try {
          const p = await call<{ success: boolean; latency_ms?: number | null; online?: number | null; max_players?: number | null; motd?: string | null }>('ping_server_details', {
            address: s.address,
            timeoutMs: null,
          });
          this.pings[s.address] = p.success
            ? { ok: true, online: p.online ?? undefined, max: p.max_players ?? undefined, ms: p.latency_ms ?? undefined, motd: (p.motd ?? '').replace(/§./g, '').trim() }
            : { ok: false };
        } catch {
          this.pings[s.address] = { ok: false };
        }
        if (this.activeChapter === 'servers') this.dirtyR = true;
      })
    );
  }

  private async saveServer() {
    if (!this.srvEditing || this.srvSaving) return;
    const name = this.srvName.trim();
    const addr = this.srvAddr.trim();
    if (!name || !/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(addr)) return;
    this.srvSaving = true;
    try {
      if (this.srvEditing === 'new') {
        await call('add_server', { version: builds.selectedId, name, address: addr });
        toasts.show(t('servers2.added'));
      } else {
        await call('edit_server', { version: builds.selectedId, oldAddress: this.srvEditing.address, name, newAddress: addr });
        toasts.show(t('servers2.saved'));
      }
      this.srvEditing = null;
      this.blurInput();
      await this.loadServers();
    } catch (e) {
      toasts.show(t('servers2.save_failed'), formatError(e, 'general').description);
    } finally {
      this.srvSaving = false;
      this.dirtyR = true;
    }
  }

  private async removeServer() {
    if (!this.srvEditing || this.srvEditing === 'new') return;
    if (!this.srvRemoveArmed) {
      this.srvRemoveArmed = true;
      this.dirtyR = true;
      return;
    }
    this.srvRemoveArmed = false;
    try {
      await call('remove_server', { version: builds.selectedId, address: this.srvEditing.address });
      toasts.show(t('servers2.removed'));
      this.srvEditing = null;
      await this.loadServers();
    } catch (e) {
      toasts.show(t('servers2.save_failed'), formatError(e, 'general').description);
    }
  }

  private async loadSettings() {
    try {
      const s = await call<LauncherSettings>('get_launcher_settings');
      this.optSettings = s;
      if (typeof s.ram_mb === 'number') this.optMemGb = Math.max(2, Math.round(s.ram_mb / 1024));
      this.buildJavaMode = s.java_mode === 'custom' ? 'custom' : 'auto';
      this.buildJavaPath = typeof s.custom_java_path === 'string' ? s.custom_java_path : '';
    } catch {
      this.optSettings = {};
    }
    this.markDirty();
  }

  private async loadOptExtras() {
    const [cache, dir, upd] = await Promise.all([
      call<{ total_bytes: number; formatted_size: string }>('get_storage_cache_info').catch(() => null),
      call<string>('get_data_dir').catch(() => ''),
      call<{ app_version: string }>('startup_get_info').catch(() => null),
    ]);
    if (cache) {
      this.optCacheBytes = Number(cache.total_bytes) || 0;
      this.optCacheText = cache.formatted_size;
    }
    this.optDataDir = dir;
    if (upd?.app_version) this.optVersion = upd.app_version;
    this.dirtyR = true;
  }

  private async loadOptMem() {
    try {
      const info = await call<{ total_memory_mb: number; free_memory_mb: number }>('get_system_info');
      if (info.total_memory_mb > 0 && info.free_memory_mb >= 0) {
        this.optUsedMb = info.total_memory_mb - info.free_memory_mb;
      }
    } catch {
      this.optUsedMb = null;
    }
    this.dirtyR = true;
  }

  private async saveSetting(patch: LauncherSettings) {
    try {
      this.optSettings = await builds.saveSettings(patch);
      applyLook(this.optSettings);
    } catch (e) {
      toasts.show(t('build.save_failed'), formatError(e, 'settings').description);
    }
    this.markDirty();
  }

  private async saveBuildJava() {
    await this.saveSetting({
      java_mode: this.buildJavaMode,
      custom_java_path: this.buildJavaMode === 'custom' && this.buildJavaPath.trim() ? this.buildJavaPath.trim() : null,
    });
  }

  private async addFriend() {
    const code = this.frAddCode.trim().replace(/^#/, '');
    if (!code || this.frBusy) return;
    this.frBusy = true;
    try {
      await call('social_send_friend_request', { targetFriendCode: code });
      this.frAddCode = '';
      toasts.show(t('friends2.add_sent'), t('friends2.add_sent_d'));
      void friendsLive.pollNow();
    } catch (e) {
      const f = formatError(e, 'friends');
      toasts.show(f.title, f.description);
    } finally {
      this.frBusy = false;
      this.dirtyR = true;
    }
  }

  private async loadAchievements() {
    try {
      const r = await call<{
        achievements: Array<{ id: string; title: string; description: string; target: number }>;
        progress: Array<{ id: string; current: number; unlocked: boolean; unlocked_at?: string | null }>;
      }>('social_list_achievements', {});
      const prog = new Map((r?.progress ?? []).map((p) => [p.id, p]));
      this.achievements = (r?.achievements ?? []).map((d) => {
        const p = prog.get(d.id);
        return { ...d, current: p?.current ?? 0, unlocked: p?.unlocked ?? false, unlockedAt: p?.unlocked_at ?? null };
      });
    } catch {
      this.achievements = [];
    }
    if (this.activeChapter === 'wardrobe') this.dirtyR = true;
  }

  private nickTimer: ReturnType<typeof setTimeout> | null = null;
  private queueNickSave() {
    if (this.nickTimer) clearTimeout(this.nickTimer);
    if (!NICK_RE.test(this.wdNick) || this.wdNick === wardrobe.state.nickname) return;
    this.nickTimer = setTimeout(async () => {
      try {
        await wardrobe.apply({ nickname: this.wdNick });
        await builds.saveSettings({ player_name: this.wdNick });
      } catch (e) {
        toasts.show(t('wardrobe2.apply_failed'), formatError(e, 'settings').description);
      }
    }, 600);
  }

  private startWdAutoTurn() {
    if (this.wdAutoRaf) cancelAnimationFrame(this.wdAutoRaf);
    let last = performance.now();
    const step = (now: number) => {
      if (!this.wdAuto || this.disposed) return;
      this.wdTurn += (now - last) * 0.032;
      worldCharacter.turnDeg = this.wdTurn;
      last = now;
      this.wdAutoRaf = requestAnimationFrame(step);
    };
    this.wdAutoRaf = requestAnimationFrame(step);
  }

  // ---- Chapter flip orchestrated purely inside Book3D curved WebGL meshes ----
  setChapter(next: BookChapter | null, versionId: string) {
    if (next === null) {
      this.blurInput();
      this.book.setChapter(null);
      return;
    }
    this.ensureChapterData(next, versionId);
    if (next === 'friends' && friendsIntent.tab !== this.friendsTab) {
      this.friendsTab = friendsIntent.tab;
      friendsIntent.tab = 'friends';
    }
    const prev = this.activeChapter;
    const wasClosed = this.book.getOpenAmount() < 0.25;
    const reduced =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.reduceMotion === 'true';
    if (!reduced && next !== prev && !wasClosed) {
      const dir: 1 | -1 = CHAPTER_ORDER.indexOf(next) >= CHAPTER_ORDER.indexOf(prev) ? 1 : -1;
      this.blurInput();
      this.activeChapter = next;
      this.scrollY = { left: 0, right: 0 };
      if (dir === 1) {
        // Forward: outgoing RIGHT lifts on flipFront, incoming LEFT appears on flipBack!
        this.renderSideToCanvas('right', prev, this.book.flipFrontCanvas, false);
        this.renderSideToCanvas('left', next, this.book.flipBackCanvas, false);
        this.renderSideToCanvas('left', prev, this.book.leftCanvas, true);
        this.renderSideToCanvas('right', next, this.book.rightCanvas, true);
      } else {
        // Backward: outgoing LEFT lifts on flipBack, incoming RIGHT appears on flipFront!
        this.renderSideToCanvas('left', prev, this.book.flipBackCanvas, false);
        this.renderSideToCanvas('right', next, this.book.flipFrontCanvas, false);
        this.renderSideToCanvas('right', prev, this.book.rightCanvas, true);
        this.renderSideToCanvas('left', next, this.book.leftCanvas, true);
      }
      this.book.markDirty('all');
      this.book.startDiegeticFlip(dir, next);
      this.dirtyL = false;
      this.dirtyR = false;
    } else {
      if (next !== prev) {
        this.blurInput();
        this.scrollY = { left: 0, right: 0 };
      }
      this.activeChapter = next;
      this.book.setChapter(next);
      this.dirtyL = true;
      this.dirtyR = true;
      this.redrawRestingNow();
    }
  }

  private redrawRestingNow() {
    this.renderSideToCanvas('left', this.activeChapter, this.book.leftCanvas, true);
    this.renderSideToCanvas('right', this.activeChapter, this.book.rightCanvas, true);
    this.book.markDirty('left');
    this.book.markDirty('right');
    this.dirtyL = false;
    this.dirtyR = false;
  }

  /** Pre-renders parchment bases & initial builds spread during idle so first click never hitches. */
  prewarm(versionId: string) {
    if (this.disposed) return;
    for (const ch of CHAPTER_ORDER) {
      this.getBase('left', ch);
      this.getBase('right', ch);
    }
    this.ensureChapterData(this.activeChapter, versionId);
    if (this.book.getOpenAmount() < 0.08) {
      this.renderSideToCanvas('left', this.activeChapter, this.book.leftCanvas, true);
      this.renderSideToCanvas('right', this.activeChapter, this.book.rightCanvas, true);
      this.book.markDirty('left');
      this.book.markDirty('right');
      this.dirtyL = false;
      this.dirtyR = false;
    }
  }

  update(dt: number, versionId: string): boolean {
    if (!this.book.group.visible || this.book.getOpenAmount() < 0.08) return false;
    if (i18n.locale !== this.lastLang) {
      this.lastLang = i18n.locale;
      this.markDirty();
    }
    if (this.focusedInput) {
      this.blinkTimer += dt;
      if (this.blinkTimer >= 0.53) {
        this.blinkTimer = 0;
        this.cursorBlink = !this.cursorBlink;
        this.markSideDirty(this.focusedSide);
      }
    }
    // Single crisp sub-tab reveal (avoid per-frame 5MB texture upload storm!)
    if (this.subTabReveal < 1) {
      this.subTabReveal = 1;
      this.dirtyR = true;
    }
    // Track reactive store updates cleanly with zero polling overhead
    const sig = [
      this.activeChapter,
      versionId,
      builds.selectedId,
      builds.list.length,
      builds.ramMb ?? 0,
      build.mods?.length ?? -1,
      build.worlds?.length ?? -1,
      build.packs?.length ?? -1,
      build.shaders?.length ?? -1,
      build.shots?.length ?? -1,
      build.backups?.length ?? -1,
      launch.phase,
      Math.round(launch.percent ?? -1),
      accounts.list.length,
      accounts.activeId ?? '',
      wardrobe.state.skin_name,
      wardrobe.state.model,
      wardrobe.state.cape_id,
      wardrobe.saved.length,
      bookPrefs.enchantMode ? 1 : 0,
      bookPrefs.sounds ? 1 : 0,
      theme.motionReduced ? 1 : 0,
      rooms.lan.length,
      rooms.open?.length ?? -1,
      rooms.openError ?? '',
      rooms.error,
      rooms.active?.code ?? '',
    ].join('|');
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      if (!this.wdNickTouched && this.activeChapter === 'wardrobe') {
        this.wdNick = wardrobe.state.nickname || builds.playerName;
      }
      if (!this.book.getIsFlipping()) {
        this.markDirty();
      }
    }
    if (this.book.getIsFlipping()) return false;
    let painted = false;
    if (this.dirtyL) {
      this.renderSideToCanvas('left', this.activeChapter, this.book.leftCanvas, true);
      this.book.markDirty('left');
      this.dirtyL = false;
      painted = true;
    }
    if (this.dirtyR) {
      this.renderSideToCanvas('right', this.activeChapter, this.book.rightCanvas, true);
      this.book.markDirty('right');
      this.dirtyR = false;
      painted = true;
    }
    return painted;
  }

  private renderSideToCanvas(side: Side, ch: BookChapter, cv: HTMLCanvasElement, recordHits: boolean) {
    const c = cv.getContext('2d')!;
    c.drawImage(this.getBase(side, ch), 0, 0);
    if (recordHits) this.hits[side] = [];
    const hitArr = recordHits ? this.hits[side] : [];

    const padL = side === 'left' ? 92 : 108;
    const padR = side === 'left' ? 108 : 92;
    const colW = W - padL - padR; // 824px
    const topY = 104;
    const botY = 1148;
    const viewH = botY - topY; // 1044px

    c.save();
    if (side === 'right' && recordHits && this.subTabReveal < 1) {
      c.globalAlpha = 0.35 + this.subTabReveal * 0.65;
    }
    c.beginPath();
    c.rect(padL - 8, topY - 12, colW + 16, viewH + 20);
    c.clip();

    const sy = side === 'left' ? this.scrollY.left : this.scrollY.right;
    const startY = topY - sy;
    let endY = startY;

    if (ch === 'builds') {
      endY = side === 'left' ? this.drawBuildsLeft(c, padL, startY, colW, hitArr, sy) : this.drawBuildsRight(c, padL, startY, colW, hitArr, sy);
    } else if (ch === 'servers') {
      endY = side === 'left' ? this.drawServersLeft(c, padL, startY, colW, hitArr, sy) : this.drawServersRight(c, padL, startY, colW, hitArr, sy);
    } else if (ch === 'friends') {
      endY = side === 'left' ? this.drawFriendsLeft(c, padL, startY, colW, hitArr, sy) : this.drawFriendsRight(c, padL, startY, colW, hitArr, sy);
    } else if (ch === 'wardrobe') {
      endY = side === 'left' ? this.drawWardrobeLeft(c, padL, startY, colW, hitArr, sy) : this.drawWardrobeRight(c, padL, startY, colW, hitArr, sy);
    } else {
      endY = side === 'left' ? this.drawOptionsLeft(c, padL, startY, colW, hitArr, sy) : this.drawOptionsRight(c, padL, startY, colW, hitArr, sy);
    }
    c.restore();

    const totalH = Math.max(0, endY - startY);
    if (recordHits) {
      this.maxScroll[side] = Math.max(0, totalH - viewH);
      if (this.scrollY[side] > this.maxScroll[side]) this.scrollY[side] = this.maxScroll[side];
    }
    // Delicate ink scroll thumb painted straight onto parchment when content overflows
    if (totalH > viewH + 4) {
      const trackX = side === 'left' ? padL - 22 : padL + colW + 14;
      const thumbH = Math.max(60, (viewH / totalH) * viewH);
      const frac = this.scrollY[side] / Math.max(1, totalH - viewH);
      const thumbY = topY + frac * (viewH - thumbH);
      c.fillStyle = 'rgba(92, 58, 26, 0.14)';
      rr(c, trackX, topY, 6, viewH, 3);
      c.fill();
      c.fillStyle = 'rgba(92, 58, 26, 0.44)';
      rr(c, trackX, thumbY, 6, thumbH, 3);
      c.fill();
    }
  }

  // ---- Reusable Manuscript Ink Drawing Primitives ----
  private drawEyebrow(c: CanvasRenderingContext2D, text: string, x: number, y: number): number {
    c.fillStyle = '#6a3e1a';
    c.font = `700 28px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text.toUpperCase(), x, y);
    return y + 42;
  }

  private drawTitle(c: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): number {
    c.fillStyle = INK;
    c.font = `700 72px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(clipText(c, text, maxW), x, y);
    return y + 84;
  }

  private drawSub(c: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): number {
    c.fillStyle = INK_2;
    c.font = `500 30px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    const lines = wrapLines(c, text, maxW, 3);
    lines.forEach((ln, i) => c.fillText(ln, x, y + i * 42));
    return y + lines.length * 42;
  }

  private drawSecTitle(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number): number {
    c.fillStyle = CRIMSON;
    c.font = `700 28px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText('✦', x, y + 3);
    c.fillStyle = '#6b4320';
    c.font = `700 33px ${FONT}`;
    c.fillText(text.toUpperCase(), x + 36, y);
    c.fillStyle = RULE;
    c.fillRect(x, y + 48, w, 2);
    return y + 68;
  }

  private drawRule(c: CanvasRenderingContext2D, x: number, y: number, w: number): number {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(78, 48, 22, 0.04)');
    g.addColorStop(0.22, 'rgba(78, 48, 22, 0.36)');
    g.addColorStop(0.78, 'rgba(78, 48, 22, 0.36)');
    g.addColorStop(1, 'rgba(78, 48, 22, 0.04)');
    c.fillStyle = g;
    c.fillRect(x, y, w, 2.5);
    return y + 20;
  }

  private drawRowDivider(c: CanvasRenderingContext2D, x: number, y: number, w: number) {
    c.fillStyle = 'rgba(78, 48, 22, 0.20)';
    c.fillRect(x, y, w, 1.5);
  }

  private drawGroupLabel(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, danger = false): number {
    c.fillStyle = danger ? CRIMSON : '#5e3514';
    c.font = `700 27px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text.toUpperCase(), x, y);
    c.fillStyle = danger ? 'rgba(127, 31, 24, 0.24)' : 'rgba(78, 48, 22, 0.20)';
    c.fillRect(x, y + 34, w, 1.5);
    return y + 48;
  }

  /** Tactile manuscript card surface with clear figure-ground contrast on aged parchment. */
  private drawParchmentGroup(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: { danger?: boolean; tint?: boolean; active?: boolean }
  ) {
    c.save();
    c.fillStyle = opts?.danger
      ? 'rgba(127, 31, 24, 0.085)'
      : opts?.active
        ? 'rgba(127, 31, 24, 0.075)'
        : opts?.tint === false
          ? 'rgba(104, 68, 30, 0.048)'
          : 'rgba(104, 68, 30, 0.088)';
    rr(c, x, y, w, h, 6);
    c.fill();
    c.strokeStyle = opts?.danger
      ? 'rgba(127, 31, 24, 0.36)'
      : opts?.active
        ? 'rgba(127, 31, 24, 0.52)'
        : 'rgba(78, 48, 22, 0.28)';
    c.lineWidth = opts?.active ? 2.4 : 1.8;
    rr(c, x, y, w, h, 6);
    c.stroke();
    c.restore();
  }

  private drawSkinPortraitFrame(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    th: HTMLCanvasElement | null
  ) {
    c.save();
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#362a21');
    g.addColorStop(1, '#201712');
    c.fillStyle = g;
    rr(c, x, y, w, h, 5);
    c.fill();
    c.strokeStyle = 'rgba(218, 184, 128, 0.28)';
    c.lineWidth = 1.6;
    rr(c, x, y, w, h, 5);
    c.stroke();
    if (th) {
      const pw = Math.min(w - 20, Math.round((h - 22) * 0.5));
      const ph = pw * 2;
      c.imageSmoothingEnabled = false;
      c.drawImage(th, x + (w - pw) / 2, y + (h - ph) / 2, pw, ph);
    }
    c.restore();
  }

  private formatSkinDisplayName(raw: string): string {
    const clean = (raw || '').trim();
    if (!clean) return t('wardrobe2.default_skin');
    if (/^[0-9a-f]{12,}$/i.test(clean)) return `Скин #${clean.slice(0, 6).toUpperCase()}`;
    return clean;
  }

  private drawAccordionHeader(
    c: CanvasRenderingContext2D,
    id: string,
    title: string,
    meta: string,
    expanded: boolean,
    x: number,
    y: number,
    w: number,
    hits: HitBox[],
    onToggle: () => void,
    opts?: { danger?: boolean }
  ): number {
    const h = 64;
    const hov = this.hoverId === id;
    c.save();
    c.fillStyle = opts?.danger
      ? hov || expanded
        ? 'rgba(127, 31, 24, 0.11)'
        : 'rgba(127, 31, 24, 0.065)'
      : hov || expanded
        ? 'rgba(104, 68, 30, 0.13)'
        : 'rgba(104, 68, 30, 0.075)';
    rr(c, x, y, w, h, 5);
    c.fill();
    c.strokeStyle = opts?.danger
      ? 'rgba(127, 31, 24, 0.36)'
      : hov || expanded
        ? 'rgba(127, 31, 24, 0.42)'
        : 'rgba(78, 48, 22, 0.28)';
    c.lineWidth = 1.8;
    rr(c, x, y, w, h, 5);
    c.stroke();

    c.fillStyle = opts?.danger ? CRIMSON : expanded ? CRIMSON : '#59381d';
    c.font = `700 29px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(expanded ? '▾' : '▸', x + 20, y + h / 2 + 1);

    c.fillStyle = opts?.danger ? CRIMSON : INK;
    c.font = `700 30px ${FONT}`;
    c.fillText(clipText(c, title, w - 210), x + 56, y + h / 2 + 1);

    if (meta) {
      c.fillStyle = opts?.danger ? 'rgba(127, 31, 24, 0.85)' : INK_2;
      c.font = `700 27px ${FONT}`;
      c.textAlign = 'right';
      c.fillText(clipText(c, meta, 220), x + w - 20, y + h / 2 + 1);
    }
    c.restore();
    hits.push({ id, x, y, w, h, cursor: 'pointer', onClick: onToggle });
    return y + h;
  }

  private drawToggleGroup(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    rows: Array<{ id: string; title: string; desc: string; checked: boolean; toggle: () => void }>,
    hits: HitBox[]
  ): number {
    if (!rows.length) return y;
    const rowH = 104;
    const padX = 22;
    const totalH = rows.length * rowH;
    this.drawParchmentGroup(c, x, y, w, totalH);
    rows.forEach((it, idx) => {
      const ry = y + idx * rowH;
      if (idx > 0) this.drawRowDivider(c, x + padX, ry, w - padX * 2);
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK;
      c.font = `700 30px ${FONT}`;
      c.fillText(clipText(c, it.title, w - padX * 2 - 74), x + padX, ry + 16);
      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      c.fillText(clipText(c, it.desc, w - padX * 2 - 74), x + padX, ry + 54);
      this.drawCheckbox(c, it.id, it.checked, x + w - padX - 46, ry + 29, 46, hits, it.toggle);
    });
    return y + totalH;
  }

  private measureStampBtn(c: CanvasRenderingContext2D, label: string, minW = 0): number {
    c.font = `700 28px ${FONT}`;
    return Math.max(minW, Math.ceil(c.measureText(label).width) + 40);
  }

  private drawWaxBtn(
    c: CanvasRenderingContext2D,
    id: string,
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
    hits: HitBox[],
    onClick: () => void,
    disabled = false,
    playTri = false
  ) {
    const hov = this.hoverId === id && !disabled;
    c.save();
    if (disabled) c.globalAlpha = 0.45;
    // Soft pressed drop shadow into paper tooth
    c.fillStyle = 'rgba(42, 14, 8, 0.22)';
    rr(c, x + 2, y + 5, w, h, 4);
    c.fill();
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, hov ? '#a83428' : '#94291f');
    g.addColorStop(1, hov ? '#822017' : '#6f1811');
    c.fillStyle = g;
    rr(c, x, y, w, h, 4);
    c.fill();
    c.strokeStyle = '#4e120d';
    c.lineWidth = 2.5;
    c.stroke();
    // Gilded bookplate inner fillet
    c.strokeStyle = 'rgba(235, 203, 146, 0.42)';
    c.lineWidth = 2.2;
    rr(c, x + 6, y + 6, w - 12, h - 12, 2);
    c.stroke();
    c.fillStyle = '#faf0da';
    const txt = label.toUpperCase();
    const maxTxtW = w - 34;
    let fs = 28;
    c.font = `700 ${fs}px ${FONT}`;
    while (fs > 18 && c.measureText(playTri ? `▸  ${txt}` : txt).width > maxTxtW) {
      fs -= 2;
      c.font = `700 ${fs}px ${FONT}`;
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(playTri ? `▸  ${txt}` : txt, x + w / 2, y + h / 2 + 1);
    c.restore();
    if (!disabled) hits.push({ id, x, y, w, h, cursor: 'pointer', onClick });
  }

  private drawStampBtn(
    c: CanvasRenderingContext2D,
    id: string,
    label: string,
    x: number,
    y: number,
    h: number,
    hits: HitBox[],
    onClick: () => void,
    opts?: {
      danger?: boolean;
      active?: boolean;
      minW?: number;
      disabled?: boolean;
      variant?: 'secondary' | 'tertiary' | 'danger' | 'accent';
    }
  ): number {
    const isDanger = Boolean(opts?.danger || opts?.variant === 'danger');
    const isTertiary = opts?.variant === 'tertiary' && !opts?.active && !isDanger;
    const isAct = Boolean(opts?.active || opts?.variant === 'accent');
    c.font = `${isTertiary ? '600' : '700'} 28px ${FONT}`;
    const w = Math.max(opts?.minW ?? 0, Math.ceil(c.measureText(label).width) + (isTertiary ? 28 : 40));
    const hov = this.hoverId === id && !opts?.disabled;
    c.save();
    if (opts?.disabled) c.globalAlpha = 0.42;
    if (isTertiary) {
      if (hov) {
        c.fillStyle = 'rgba(104, 68, 30, 0.09)';
        rr(c, x, y, w, h, 3);
        c.fill();
      }
      c.fillStyle = hov ? INK : INK_2;
    } else {
      c.fillStyle = isAct
        ? 'rgba(124, 31, 24, 0.13)'
        : hov
          ? isDanger
            ? 'rgba(142, 33, 25, 0.13)'
            : 'rgba(124, 31, 24, 0.09)'
          : isDanger
            ? 'rgba(142, 33, 25, 0.055)'
            : 'rgba(110, 72, 32, 0.075)';
      rr(c, x, y, w, h, 3);
      c.fill();
      c.strokeStyle = isAct || hov
        ? CRIMSON
        : isDanger
          ? 'rgba(142, 33, 25, 0.56)'
          : 'rgba(78, 48, 22, 0.42)';
      c.lineWidth = isAct ? 2.5 : 1.8;
      c.stroke();
      c.fillStyle = isAct || hov || isDanger ? CRIMSON : '#2b180a';
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x + w / 2, y + h / 2 + 1);
    c.restore();
    if (!opts?.disabled) hits.push({ id, x, y, w, h, cursor: 'pointer', onClick });
    return w;
  }

  private drawTocItem(
    c: CanvasRenderingContext2D,
    id: string,
    num: string,
    label: string,
    active: boolean,
    x: number,
    y: number,
    w: number,
    hits: HitBox[],
    onClick: () => void
  ): number {
    const h = 62;
    const hov = this.hoverId === id;
    c.font = `700 29px ${FONT}`;
    c.fillStyle = active ? CRIMSON : '#7a522b';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(`${num}.`, x + (hov && !active ? 4 : 0), y + h / 2);

    c.font = `${active ? '700' : '500'} 35px ${FONT}`;
    c.fillStyle = active ? CRIMSON : hov ? INK : '#3c2410';
    const tx = x + 66 + (hov && !active ? 5 : 0);
    c.fillText(label, tx, y + h / 2);
    const tw = c.measureText(label).width;

    // Dotted leader rule
    const dotX0 = tx + tw + 18;
    const dotX1 = x + w - 42;
    if (dotX1 > dotX0 + 16) {
      c.save();
      c.strokeStyle = active ? 'rgba(124, 31, 24, 0.36)' : RULE_DOT;
      c.lineWidth = 2;
      c.setLineDash([3, 7]);
      c.beginPath();
      c.moveTo(dotX0, y + h / 2 + 7);
      c.lineTo(dotX1, y + h / 2 + 7);
      c.stroke();
      c.restore();
    }
    if (active || hov) {
      c.fillStyle = active ? CRIMSON : 'rgba(124, 31, 24, 0.52)';
      c.font = `700 26px ${FONT}`;
      c.textAlign = 'right';
      c.fillText('✦', x + w - 4, y + h / 2 + 1);
    }
    hits.push({ id, x, y, w, h, cursor: 'pointer', onClick });
    return y + h + 6;
  }

  private drawInput(
    c: CanvasRenderingContext2D,
    id: InputId,
    value: string,
    placeholder: string,
    x: number,
    y: number,
    w: number,
    h: number,
    hits: HitBox[],
    opts?: { search?: boolean }
  ): number {
    const focused = this.focusedInput === id;
    c.save();
    c.fillStyle = focused ? 'rgba(104, 68, 30, 0.095)' : 'rgba(104, 68, 30, 0.052)';
    rr(c, x, y, w, h, 3);
    c.fill();
    c.strokeStyle = focused ? 'rgba(127, 36, 28, 0.45)' : 'rgba(78, 48, 22, 0.24)';
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = focused ? CRIMSON : 'rgba(78, 48, 22, 0.52)';
    c.fillRect(x, y + h - 3, w, focused ? 3.5 : 2.5);

    const textX = x + (opts?.search ? 52 : 18);
    if (opts?.search) {
      c.strokeStyle = '#6b4524';
      c.lineWidth = 2.6;
      c.beginPath();
      c.arc(x + 25, y + h / 2 - 2, 9, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(x + 32, y + h / 2 + 5);
      c.lineTo(x + 39, y + h / 2 + 12);
      c.stroke();
    }
    c.font = value ? `600 29px ${FONT}` : `500 28px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const maxTW = w - (textX - x) - 20;
    const shown = value ? clipText(c, value, maxTW) : placeholder;
    c.fillStyle = value ? INK : 'rgba(66, 38, 16, 0.72)';
    c.fillText(shown, textX, y + h / 2 + 1);
    if (focused && this.cursorBlink) {
      const cx = value ? textX + c.measureText(shown).width + 3 : textX + 2;
      c.fillStyle = CRIMSON;
      c.fillRect(cx, y + 14, 3, h - 28);
    }
    c.restore();
    hits.push({
      id: `in:${id}`,
      x,
      y,
      w,
      h,
      cursor: 'text',
      onClick: () => this.focusInput(id),
    });
    return y + h;
  }

  private drawCheckbox(
    c: CanvasRenderingContext2D,
    id: string,
    checked: boolean,
    x: number,
    y: number,
    size: number,
    hits: HitBox[],
    onClick: () => void,
    disabled = false
  ) {
    c.save();
    if (disabled) c.globalAlpha = 0.4;
    if (checked) {
      c.fillStyle = 'rgba(44, 104, 33, 0.16)';
      rr(c, x, y, size, size, 3);
      c.fill();
    }
    c.strokeStyle = checked ? GREEN : '#59381d';
    c.lineWidth = 3;
    rr(c, x, y, size, size, 3);
    c.stroke();
    if (checked) {
      c.fillStyle = GREEN;
      c.font = `900 ${Math.round(size * 0.72)}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('✓', x + size / 2 + 1, y + size / 2 + 2);
    }
    c.restore();
    if (!disabled) hits.push({ id, x: x - 8, y: y - 8, w: size + 16, h: size + 16, cursor: 'pointer', onClick });
  }

  private drawSlider(
    c: CanvasRenderingContext2D,
    id: string,
    x: number,
    y: number,
    w: number,
    min: number,
    max: number,
    value: number,
    hits: HitBox[],
    onChange: (val: number) => void
  ): number {
    const h = 48;
    const cy = y + h / 2;
    const frac = max <= min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)));
    const kx = x + 16 + frac * (w - 32);
    c.fillStyle = 'rgba(78, 48, 22, 0.20)';
    rr(c, x + 10, cy - 4, w - 20, 8, 4);
    c.fill();
    c.fillStyle = CRIMSON;
    rr(c, x + 10, cy - 4, Math.max(8, kx - x - 10), 8, 4);
    c.fill();
    // Wax-seal knob
    c.fillStyle = '#faf0da';
    c.beginPath();
    c.arc(kx, cy, 18, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = CRIMSON;
    c.lineWidth = 4;
    c.stroke();
    hits.push({
      id,
      x,
      y,
      w,
      h,
      cursor: 'ew-resize',
      onDrag: (px) => {
        const f = Math.max(0, Math.min(1, (px - (x + 16)) / Math.max(1, w - 32)));
        onChange(Math.round(min + f * (max - min)));
      },
    });
    return y + h;
  }

  private drawEmpty(c: CanvasRenderingContext2D, title: string, hint: string, x: number, y: number, w: number): number {
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillStyle = 'rgba(124, 31, 24, 0.72)';
    c.font = `700 27px ${FONT}`;
    c.fillText('— ✦ —', x + w / 2, y + 40);
    c.fillStyle = INK;
    c.font = `700 34px ${FONT}`;
    c.fillText(title, x + w / 2, y + 84);
    c.fillStyle = INK_2;
    c.font = `500 30px ${FONT}`;
    const lines = wrapLines(c, hint, w - 60, 4);
    lines.forEach((ln, i) => c.fillText(ln, x + w / 2, y + 136 + i * 42));
    c.restore();
    return y + 164 + lines.length * 42;
  }

  private getDecodedImage(src: string, side: Side): HTMLImageElement | null {
    const existing = this.imgCache.get(src);
    if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
    const img = new Image();
    img.onload = () => {
      this.markSideDirty(side);
    };
    img.src = src;
    this.imgCache.set(src, img);
    return null;
  }

  private getSkinThumb(key: string, b64: string | null, slim: boolean, side: Side): HTMLCanvasElement | null {
    const cached = this.thumbCache.get(key);
    if (cached) return cached;
    const cv = document.createElement('canvas');
    cv.width = 16;
    cv.height = 32;
    this.thumbCache.set(key, cv);
    const paint = async () => {
      const img = b64 ? await loadImage(`data:image/png;base64,${b64}`).catch(() => null) : null;
      const src = img ? toSkinCanvas(img) : createDefaultSkinCanvas(slim ? 'slim' : 'default');
      drawThumb(cv, src, slim);
      this.markSideDirty(side);
    };
    void paint();
    return cv;
  }

  // ---- CHAPTER I: BUILDS ----
  private drawBuildsLeft(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    const ver = this.currentVer || builds.selectedId || '1.21.1';
    const b = builds.list.find((it) => it.id === ver);
    const selected = builds.selectedId === ver;
    y = this.drawEyebrow(c, 'Глава I', x, y);
    y = this.drawTitle(c, t('shell.build_name', { ver }), x, y, w);

    const metaParts: string[] = [];
    if (b) metaParts.push(b.java !== null ? t('build.head_meta', { java: b.java }) : t('home.fabric'));
    if (builds.ramMb) metaParts.push(t('shell.gb', { n: Math.round(builds.ramMb / 1024) }));
    y = this.drawSub(c, metaParts.join(' · ') || 'Fabric', x, y, w) + G_SM;

    // Compact summary card for build facts (balances left column cleanly with zero scroll)
    const modCount = build.mods ? String(build.mods.length) : '—';
    const worldCount = build.worlds ? String(build.worlds.length) : '—';
    const ramStr = builds.ramMb ? t('shell.gb', { n: Math.round(builds.ramMb / 1024) }) : '—';
    this.drawParchmentGroup(c, x, y, w, 96);
    const third = w / 3;
    const stats: Array<[string, string]> = [
      ['МОДЫ', modCount],
      ['МИРЫ', worldCount],
      ['ПАМЯТЬ', ramStr],
    ];
    stats.forEach(([lbl, val], i) => {
      const sx = x + i * third;
      if (i > 0) {
        c.fillStyle = 'rgba(78, 48, 22, 0.18)';
        c.fillRect(sx, y + 18, 1.5, 60);
      }
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK_3;
      c.font = `700 26px ${FONT}`;
      c.fillText(lbl, sx + 20, y + 14);
      c.fillStyle = INK;
      c.font = `700 34px ${FONT}`;
      c.fillText(val, sx + 20, y + 48);
    });
    y += 96 + G_SM;

    this.drawWaxBtn(
      c,
      'b:play',
      launch.phase === 'idle' ? t('shell.play') : launch.phase === 'launching' ? t('shell.cancel') : t('shell.stop'),
      x,
      y,
      selected ? w : 310,
      68,
      hits,
      async () => {
        if (launch.phase === 'launching') void launch.cancel();
        else if (launch.phase === 'running') void launch.stop();
        else {
          if (!selected) await builds.select(ver).catch(() => {});
          void launch.start();
        }
      },
      false,
      launch.phase === 'idle'
    );
    if (!selected) {
      this.drawStampBtn(c, 'b:sel', t('build.select_for_launch'), x + 328, y + 7, 54, hits, async () => {
        try {
          await builds.select(ver);
          toasts.show(t('shell.build_selected', { ver }));
          this.dirtyL = true;
        } catch (e) {
          toasts.show(t('shell.select_failed'), formatError(e, 'settings').description);
        }
      }, { minW: w - 328 });
    }
    y += 68 + G_SM;
    y = this.drawRule(c, x, y, w);

    BUILD_TABS.forEach((id, i) => {
      y = this.drawTocItem(c, `bt:${id}`, ROMAN[i], t(TAB_LABELS[id]), this.buildTab === id, x, y, w, hits, () => {
        if (this.buildTab === id) return;
        const dir: 1 | -1 = BUILD_TABS.indexOf(id) >= BUILD_TABS.indexOf(this.buildTab) ? 1 : -1;
        this.buildTab = id;
        this.scrollY.right = 0;
        this.subTabReveal = 0;
        playPageFlip(dir);
        void build.loadTab(id).then(() => { this.dirtyR = true; });
        this.markDirty();
      });
    });

    if (builds.list.length > 1) {
      y += G_XS;
      y = this.drawGroupLabel(c, 'Версия сборки', x, y, w);
      this.drawParchmentGroup(c, x, y, w, 76);
      const count = builds.list.length;
      const bw = Math.floor((w - 32 - G_XS * (count - 1)) / count);
      let bx = x + 16;
      for (const item of builds.list) {
        this.drawStampBtn(
          c,
          `bver:${item.id}`,
          item.id,
          bx,
          y + 12,
          52,
          hits,
          () => {
            if (item.id === ver) return;
            this.currentVer = item.id;
            build.open(item.id);
            router.go(buildRoute(item.id));
            void build.loadBasics().then(() => this.markDirty());
            void build.loadTab(this.buildTab).then(() => { this.dirtyR = true; });
          },
          { active: item.id === ver, minW: bw }
        );
        bx += bw + G_XS;
      }
      y += 96;
    }
    return y;
  }

  private drawBuildsRight(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    const tabTitle = this.buildTab === 'mods' && build.mods
      ? `${t(TAB_LABELS[this.buildTab])} · ${build.mods.length}`
      : t(TAB_LABELS[this.buildTab]);
    y = this.drawSecTitle(c, tabTitle, x, y, w);
    if (this.buildTab === 'mods') {
      y = this.drawInput(c, 'mods_q', this.modsQ, t('build.mods_search'), x, y, w, 64, hits, { search: true }) + G_SM;
      let tx = x;
      tx += this.drawStampBtn(c, 'mf:all', t('build.filter_all'), tx, y, 52, hits, () => { this.modsFilter = 'all'; this.dirtyR = true; }, { active: this.modsFilter === 'all' }) + G_XS;
      this.drawStampBtn(c, 'mf:on', t('build.filter_on'), tx, y, 52, hits, () => { this.modsFilter = 'on'; this.dirtyR = true; }, { active: this.modsFilter === 'on' });
      const addLabel = `+ ${t('build.add_mod')}`;
      const addW = this.measureStampBtn(c, addLabel);
      this.drawStampBtn(c, 'mf:add', addLabel, x + w - addW, y, 52, hits, async () => {
        try {
          const jars = (await pickFiles({ title: t('build.add_mod'), filterName: t('build.filter_mods'), extensions: ['jar'] })).filter((p) => /\.jar$/i.test(p));
          if (jars.length) toasts.show(tn('build.mods_added', await build.addMods(jars)));
          this.dirtyR = true;
        } catch (e) {
          toasts.show(t('build.pick_failed'), formatError(e, 'mods').description);
        }
      });
      y += 74;

      const needle = this.modsQ.trim().toLowerCase();
      const list = (build.mods ?? []).filter(
        (m) => (this.modsFilter === 'all' || m.enabled) && (!needle || `${m.name} ${m.description} ${m.file_name}`.toLowerCase().includes(needle))
      );
      if (build.mods === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
      if (!list.length) {
        this.drawParchmentGroup(c, x, y, w, 240, { tint: false });
        return this.drawEmpty(c, build.mods.length ? t('build.mods_none_found') : t('build.mods_empty'), build.mods.length ? t('build.mods_none_found_hint') : t('build.mods_drop_hint'), x, y, w);
      }

      for (const m of list) {
        const cardH = 104;
        this.drawParchmentGroup(c, x, y, w, cardH, { tint: m.enabled });
        if (m.icon) {
          const img = this.getDecodedImage(m.icon, 'right');
          if (img) c.drawImage(img, x + 16, y + 20, 64, 64);
        } else {
          c.strokeStyle = RULE;
          c.lineWidth = 2;
          rr(c, x + 16, y + 20, 64, 64, 6);
          c.stroke();
          c.fillStyle = INK_3;
          c.font = `700 28px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText((m.name || 'M')[0].toUpperCase(), x + 48, y + 53);
        }
        const tagW = m.is_pack_mod ? 206 : 0;
        const textW = w - 98 - tagW - 82;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK;
        c.font = `700 31px ${FONT}`;
        c.fillText(clipText(c, m.name, textW), x + 98, y + 14);
        c.fillStyle = INK_2;
        c.font = `500 27px ${FONT}`;
        c.fillText(clipText(c, [m.version, m.description].filter(Boolean).join(', '), textW), x + 98, y + 54);
        if (m.is_pack_mod) {
          c.strokeStyle = 'rgba(70, 42, 18, 0.48)';
          c.lineWidth = 1.8;
          rr(c, x + w - 274, y + 30, 194, 44, 4);
          c.stroke();
          c.fillStyle = INK_2;
          c.font = `600 26px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(clipText(c, t('build.from_pack'), 180), x + w - 177, y + 53);
        }
        this.drawCheckbox(c, `mt:${m.file_name}`, m.enabled, x + w - 62, y + 30, 44, hits, () => { void this.toggleMod(m); }, this.modsBusy.has(m.file_name));
        y += cardH + 10;
      }
      return y + 18;
    }

    if (this.buildTab === 'worlds') {
      const list = build.worlds ?? [];
      if (build.worlds === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
      if (!list.length) {
        this.drawParchmentGroup(c, x, y, w, 250, { tint: false });
        return this.drawEmpty(c, t('build.worlds_empty'), t('build.worlds_empty_hint'), x, y, w);
      }
      list.forEach((wd) => {
        const cardH = 104;
        this.drawParchmentGroup(c, x, y, w, cardH);
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK;
        c.font = `700 31px ${FONT}`;
        c.fillText(clipText(c, wd.display_name, w - 44), x + 22, y + 16);
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(`${wd.game_mode} · ${formatBytes(wd.size_bytes)}`, x + 22, y + 56);
        y += cardH + 12;
      });
      return y + 12;
    }

    if (this.buildTab === 'packs' || this.buildTab === 'shaders') {
      const isP = this.buildTab === 'packs';
      const list = isP ? build.packs : build.shaders;
      const folder = () => {
        const dir = build.instanceDir();
        if (dir) void call('workshop_open_path', { path: `${dir}/${isP ? 'resourcepacks' : 'shaderpacks'}` }).catch(() => {});
      };
      this.drawStampBtn(c, 'pk:dir', t(isP ? 'build.packs_folder' : 'build.shaders_folder'), x, y, 52, hits, folder);
      const addLabel = `+ ${t(isP ? 'build.add_pack' : 'build.add_shader')}`;
      const addW = this.measureStampBtn(c, addLabel);
      this.drawStampBtn(c, 'pk:add', addLabel, x + w - addW, y, 52, hits, async () => {
        try {
          const files = await pickFiles({ title: t(isP ? 'build.add_pack' : 'build.add_shader'), filterName: 'ZIP', extensions: ['zip'] });
          for (const f of files) {
            await call('workshop_add_pack_file', { version: build.version, kind: isP ? 'resource_pack' : 'shader_pack', filePath: f });
          }
          if (isP) await build.loadPacks();
          else await build.loadShaders();
          this.dirtyR = true;
        } catch (e) {
          toasts.show(t('build.pick_failed'), formatError(e, 'workshop').description);
        }
      });
      y += 74;
      if (list === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
      if (!list.length) {
        this.drawParchmentGroup(c, x, y, w, 250, { tint: false });
        return this.drawEmpty(c, t(isP ? 'build.packs_empty' : 'build.shaders_off'), t(isP ? 'build.packs_drop_hint' : 'build.shaders_drop_hint'), x, y, w);
      }
      list.forEach((pk) => {
        const cardH = 104;
        const on = !!(pk.is_enabled ?? pk.is_active);
        this.drawParchmentGroup(c, x, y, w, cardH, { active: on });
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK;
        c.font = `700 30px ${FONT}`;
        c.fillText(clipText(c, pk.name, w - 108), x + 22, y + 16);
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(clipText(c, pk.description || formatBytes(pk.size_bytes), w - 108), x + 22, y + 56);
        this.drawCheckbox(c, `pk:${pk.file_name}`, on, x + w - 66, y + 30, 44, hits, async () => {
          await call(isP ? 'workshop_toggle_resource_pack' : 'workshop_toggle_shader_pack', { version: build.version, fileName: pk.file_name }).catch(() => {});
          if (isP) await build.loadPacks();
          else await build.loadShaders();
          this.dirtyR = true;
        });
        y += cardH + 12;
      });
      return y + 12;
    }

    if (this.buildTab === 'shots') {
      this.drawStampBtn(c, 'sh:dir', t('build.shots_folder'), x, y, 52, hits, () => {
        const dir = build.instanceDir();
        if (dir) void call('workshop_open_path', { path: `${dir}/screenshots` }).catch(() => {});
      });
      y += 74;
      if (build.shots === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
      if (!build.shots.length) {
        this.drawParchmentGroup(c, x, y, w, 250, { tint: false });
        return this.drawEmpty(c, t('build.shots_empty'), t('build.shots_empty_hint'), x, y, w);
      }
      build.shots.forEach((sh) => {
        const cardH = 98;
        this.drawParchmentGroup(c, x, y, w, cardH);
        c.fillStyle = INK;
        c.font = `700 30px ${FONT}`;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillText(clipText(c, sh.file_name, w - 44), x + 22, y + 14);
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(`${sh.created_at ? formatDate(sh.created_at) : ''} · ${formatBytes(sh.size_bytes)}`, x + 22, y + 54);
        y += cardH + 12;
      });
      return y + 12;
    }

    if (this.buildTab === 'backups') {
      if (build.worlds && !build.worlds.length) {
        this.drawParchmentGroup(c, x, y, w, 250, { tint: false });
        return this.drawEmpty(c, t('build.backups_need_world'), t('build.backups_empty_hint'), x, y, w);
      }
      if (build.backups === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
      if (!build.backups.length) {
        this.drawParchmentGroup(c, x, y, w, 250, { tint: false });
        return this.drawEmpty(c, t('build.backups_empty'), t('build.backups_empty_hint'), x, y, w);
      }
      build.backups.forEach((bk) => {
        const cardH = 98;
        this.drawParchmentGroup(c, x, y, w, cardH);
        c.fillStyle = INK;
        c.font = `700 29px ${FONT}`;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillText(clipText(c, bk.file_name, w - 44), x + 22, y + 14);
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(formatBytes(bk.size_bytes), x + 22, y + 54);
        y += cardH + 12;
      });
      return y + 12;
    }

    // Build Settings tab — 3 clear manuscript groups + collapsible advanced Java accordion
    const totalGb = this.optSettings && Number(this.optSettings.total_memory_mb) > 0 ? Math.floor(Number(this.optSettings.total_memory_mb) / 1024) : 16;
    const maxGb = totalGb > 4 ? Math.min(16, totalGb) : 16;

    y = this.drawGroupLabel(c, t('build.memory'), x, y, w);
    this.drawParchmentGroup(c, x, y, w, 178);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = INK;
    c.font = `700 31px ${FONT}`;
    c.fillText(t('build.memory_shared'), x + 20, y + 18);
    c.fillStyle = CRIMSON;
    c.textAlign = 'right';
    c.font = `700 34px ${FONT}`;
    c.fillText(t('shell.gb', { n: this.optMemGb }), x + w - 20, y + 16);
    c.textAlign = 'left';
    c.fillStyle = INK_2;
    c.font = `500 28px ${FONT}`;
    c.fillText(`2 – ${maxGb} ГБ`, x + 20, y + 60);
    this.drawSlider(c, 'bs:ram', x + 20, y + 108, w - 40, 2, maxGb, this.optMemGb, hits, (v) => {
      if (v !== this.optMemGb) {
        this.optMemGb = v;
        void this.saveSetting({ ram_mb: v * 1024 });
        this.dirtyR = true;
      }
    });
    y += 178 + G_MD;

    const javaExpanded = this.accordions.has('bs:java') || this.buildJavaMode === 'custom';
    const javaMeta = this.buildJavaMode === 'custom' ? t('build.java_custom') : t('build.java_builtin_auto');
    y = this.drawAccordionHeader(
      c,
      'bs:java_acc',
      'Java',
      javaMeta,
      javaExpanded,
      x,
      y,
      w,
      hits,
      () => {
        if (this.accordions.has('bs:java')) this.accordions.delete('bs:java');
        else this.accordions.add('bs:java');
        this.dirtyR = true;
      }
    );
    if (javaExpanded) {
      const panelH = this.buildJavaMode === 'custom' ? 168 : 88;
      this.drawParchmentGroup(c, x, y + 8, w, panelH, { tint: false });
      let jx = x + 20;
      jx += this.drawStampBtn(c, 'bs:ja', t('build.java_builtin_auto'), jx, y + 26, 52, hits, () => { this.buildJavaMode = 'auto'; void this.saveBuildJava(); }, { active: this.buildJavaMode === 'auto' }) + G_XS;
      this.drawStampBtn(c, 'bs:jc', t('build.java_custom'), jx, y + 26, 52, hits, () => { this.buildJavaMode = 'custom'; this.accordions.add('bs:java'); void this.saveBuildJava(); }, { active: this.buildJavaMode === 'custom' });
      if (this.buildJavaMode === 'custom') {
        this.drawInput(c, 'java_path', this.buildJavaPath, 'C:\\...\\javaw.exe', x + 20, y + 96, w - 40, 60, hits);
      }
      y += panelH + 8;
    }
    y += G_MD;

    y = this.drawGroupLabel(c, 'Файлы сборки', x, y, w);
    this.drawParchmentGroup(c, x, y, w, 92);
    let ax = x + 20;
    ax += this.drawStampBtn(c, 'bs:dir', t('build.folder'), ax, y + 18, 56, hits, () => {
      const dir = build.instanceDir();
      if (dir) void call('workshop_open_path', { path: dir }).catch(() => {});
    }) + G_XS;
    this.drawStampBtn(c, 'bs:ver', this.buildVerifying ? (this.buildVerifyText || t('build.verify_running')) : t('build.verify_action'), ax, y + 18, 56, hits, async () => {
      if (this.buildVerifying) return;
      this.buildVerifying = true;
      this.dirtyR = true;
      try {
        const r = await call<{ status_message: string }>('verify_game_files', { version: build.version });
        toasts.show(t('build.verify_done'), r.status_message);
      } catch (e) {
        const f = formatError(e, 'install');
        toasts.show(f.title, f.description);
      } finally {
        this.buildVerifying = false;
        this.dirtyR = true;
      }
    });
    return y + 120;
  }

  private async toggleMod(m: ModEntry) {
    this.modsBusy.add(m.file_name);
    this.dirtyR = true;
    try {
      await build.toggleMod(m);
    } catch (e) {
      const f = formatError(e, 'mods');
      toasts.show(f.title, f.description);
    } finally {
      this.modsBusy.delete(m.file_name);
      this.dirtyR = true;
    }
  }

  // ---- CHAPTER II: SERVERS ----
  private drawServersLeft(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    y = this.drawEyebrow(c, 'Глава II', x, y);
    y = this.drawTitle(c, t('shell.nav_servers'), x, y, w);
    y = this.drawSub(c, t('servers2.subtitle', { ver: builds.selectedId }), x, y, w) + G_MD;

    this.drawWaxBtn(c, 'srv:add', t('servers2.add'), x, y, 360, 74, hits, () => {
      this.srvEditing = 'new';
      this.srvName = '';
      this.srvAddr = '';
      this.srvRemoveArmed = false;
      this.dirtyR = true;
      this.focusInput('srv_name');
    });
    y += 74 + G_LG;

    const total = this.servers?.length ?? 0;
    const online = (this.servers ?? []).filter((s) => this.pings[s.address]?.ok).length;
    this.drawParchmentGroup(c, x, y, w, 140);
    const half = w / 2;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = INK_3;
    c.font = `700 26px ${FONT}`;
    c.fillText('В СПИСКЕ', x + 24, y + 20);
    c.fillStyle = INK;
    c.font = `700 50px ${FONT}`;
    c.fillText(String(total), x + 24, y + 58);
    c.fillStyle = 'rgba(78, 48, 22, 0.16)';
    c.fillRect(x + half, y + 24, 1.5, 92);
    c.fillStyle = INK_3;
    c.font = `700 26px ${FONT}`;
    c.fillText('В СЕТИ', x + half + 24, y + 20);
    c.fillStyle = online > 0 ? GREEN : INK;
    c.font = `700 50px ${FONT}`;
    c.fillText(String(online), x + half + 24, y + 58);
    y += 140 + G_MD;

    if (!total) {
      return this.drawSub(c, t('servers2.empty_hint'), x, y, w) + 20;
    }
    return y;
  }

  private drawServersRight(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    y = this.drawSecTitle(c, t('shell.nav_servers'), x, y, w);
    if (this.srvEditing) {
      this.drawParchmentGroup(c, x, y, w, 424);
      const px = x + 24;
      const pw = w - 48;
      let py = y + 24;
      c.fillStyle = INK;
      c.font = `700 32px ${FONT}`;
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillText(this.srvEditing === 'new' ? t('servers2.add') : t('servers2.edit'), px, py);
      py += 56;
      c.fillStyle = INK_2;
      c.font = `700 28px ${FONT}`;
      c.fillText(t('servers2.name'), px, py);
      py = this.drawInput(c, 'srv_name', this.srvName, 'My Server', px, py + 38, pw, 62, hits) + G_MD;
      c.fillStyle = INK_2;
      c.font = `700 28px ${FONT}`;
      c.fillText(t('servers2.address'), px, py);
      py = this.drawInput(c, 'srv_addr', this.srvAddr, 'play.example.com', px, py + 38, pw, 62, hits) + G_MD;
      let bx = px;
      this.drawWaxBtn(c, 'srv:save', t('servers2.save_btn'), bx, py, 236, 62, hits, () => void this.saveServer(), this.srvSaving);
      bx += 250;
      this.drawStampBtn(c, 'srv:cancel', t('common.cancel'), bx, py + 4, 54, hits, () => { this.srvEditing = null; this.blurInput(); this.dirtyR = true; }, { variant: 'tertiary' });
      if (this.srvEditing !== 'new') {
        const delLbl = this.srvRemoveArmed ? t('build.press_again') : t('servers2.remove');
        const delW = this.measureStampBtn(c, delLbl);
        this.drawStampBtn(c, 'srv:del', delLbl, px + pw - delW, py + 4, 54, hits, () => void this.removeServer(), { variant: 'danger' });
      }
      return y + 452;
    }

    if (this.servers === null) return this.drawEmpty(c, t('build.loading'), '', x, y, w);
    if (!this.servers.length) {
      this.drawParchmentGroup(c, x, y, w, 292, { tint: false });
      this.drawEmpty(c, t('servers2.empty'), t('servers2.empty_hint'), x, y, w);
      return y + 312;
    }
    this.servers.forEach((s) => {
      const cardH = 108;
      const p = this.pings[s.address];
      const info = !p ? t('servers2.pinging') : !p.ok ? t('home.server_no_answer') : [p.online !== undefined ? `${p.online}/${p.max ?? '?'}` : '', p.ms !== undefined ? `${p.ms} мс` : ''].filter(Boolean).join(' · ');
      this.drawParchmentGroup(c, x, y, w, cardH, { tint: Boolean(p?.ok) });
      c.fillStyle = p?.ok ? GREEN : 'rgba(78, 48, 22, 0.36)';
      c.beginPath();
      c.arc(x + 28, y + 36, 7, 0, Math.PI * 2);
      c.fill();
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK;
      c.font = `700 31px ${FONT}`;
      c.fillText(clipText(c, s.name, w - 350), x + 48, y + 16);
      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      c.fillText(clipText(c, `${s.address} · ${info}`, w - 350), x + 48, y + 58);
      const editW = 54;
      const joinW = this.measureStampBtn(c, t('home.join'));
      this.drawStampBtn(c, `srj:${s.address}`, t('home.join'), x + w - 18 - editW - G_XS - joinW, y + 29, 50, hits, () => {
        router.go('home');
        void launch.start(s.address);
      }, { active: true });
      this.drawStampBtn(c, `sre:${s.address}`, '✎', x + w - 18 - editW, y + 29, 50, hits, () => {
        this.srvEditing = s;
        this.srvName = s.name;
        this.srvAddr = s.address;
        this.srvRemoveArmed = false;
        this.dirtyR = true;
      }, { variant: 'tertiary', minW: editW });
      y += cardH + 12;
    });
    return y + 12;
  }

  // ---- CHAPTER III: FRIENDS ----
  private drawFriendsLeft(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    y = this.drawEyebrow(c, 'Глава III', x, y);
    y = this.drawTitle(c, t('shell.nav_friends'), x, y, w);
    y = this.drawSub(c, t('friends2.subtitle'), x, y, w) + G_SM;
    const tabs: Array<['friends' | 'rooms' | 'server' | 'cloud', string]> = [
      ['friends', 'friends2.tab_friends'],
      ['rooms', 'friends2.tab_rooms'],
      ['server', 'friends2.tab_server'],
      ['cloud', 'friends2.tab_cloud'],
    ];
    tabs.forEach(([id, label], i) => {
      y = this.drawTocItem(c, `ft:${id}`, ROMAN[i], t(label), this.friendsTab === id, x, y, w, hits, () => {
        if (this.friendsTab === id) return;
        const dir: 1 | -1 = i >= tabs.findIndex((it) => it[0] === this.friendsTab) ? 1 : -1;
        this.friendsTab = id;
        this.scrollY.right = 0;
        this.subTabReveal = 0;
        playPageFlip(dir);
        if (id === 'rooms') {
          void rooms.refreshLan().then(() => { this.dirtyR = true; });
          void rooms.refreshOpen().then(() => { this.dirtyR = true; });
        }
        this.markDirty();
      });
    });

    y += G_MD;
    y = this.drawGroupLabel(c, 'Статус сети', x, y, w);
    const notice = describeConnection(this.frConn);
    const hasCode = Boolean(this.frConn.friend_code);
    const statusH = hasCode ? 148 : 96;
    this.drawParchmentGroup(c, x, y, w, statusH);
    c.fillStyle = notice ? 'rgba(180, 110, 28, 0.92)' : GREEN;
    c.beginPath();
    c.arc(x + 28, y + 44, 7, 0, Math.PI * 2);
    c.fill();
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = INK;
    c.font = `700 29px ${FONT}`;
    c.fillText(clipText(c, notice ? notice.title : `Друзей в сети: ${this.frList.filter((f) => f.status !== 'offline').length}`, w - 66), x + 48, y + 44);
    if (hasCode) {
      this.drawRowDivider(c, x + 20, y + 82, w - 40);
      c.fillStyle = INK_2;
      c.font = `600 27px ${FONT}`;
      c.fillText(`${t('friends2.your_code')}: ${this.frConn.friend_code}`, x + 22, y + 116);
    }
    return y + statusH + 20;
  }

  private drawFriendsRight(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    if (this.friendsTab === 'rooms') {
      y = this.drawSecTitle(c, t('friends2.tab_rooms'), x, y, w);
      // Group 1: Direct code join
      y = this.drawGroupLabel(c, t('lobby.title_connect'), x, y, w);
      this.drawParchmentGroup(c, x, y, w, 102);
      this.drawInput(c, 'room_code', this.roomCode, t('lobby.code_placeholder'), x + 20, y + 20, w - 246, 62, hits);
      this.drawWaxBtn(c, 'rm:join', t('lobby.enter_btn'), x + w - 210, y + 20, 190, 62, hits, () => void rooms.join(this.roomCode), !this.roomCode.trim() || rooms.joining);
      y += 102 + G_MD;

      // Group 2: LAN worlds (collapsible accordion with proper card body)
      const lanOpen = this.accordions.has('rm:lan');
      y = this.drawAccordionHeader(c, 'rm:lan_acc', t('rooms.open_world'), String(rooms.lan.length), lanOpen, x, y, w, hits, () => {
        if (this.accordions.has('rm:lan')) this.accordions.delete('rm:lan');
        else this.accordions.add('rm:lan');
        this.dirtyR = true;
      });
      if (lanOpen) {
        const bodyH = rooms.lan.length ? rooms.lan.length * 76 + 74 : 126;
        this.drawParchmentGroup(c, x, y + 8, w, bodyH, { tint: false });
        const refW = this.measureStampBtn(c, t('lobby.refresh'));
        this.drawStampBtn(c, 'rm:lan', t('lobby.refresh'), x + w - 20 - refW, y + 24, 48, hits, () => void rooms.refreshLan().then(() => { this.dirtyR = true; }), { variant: 'tertiary' });
        if (!rooms.lan.length) {
          c.textAlign = 'left';
          c.textBaseline = 'top';
          c.fillStyle = INK_2;
          c.font = `500 28px ${FONT}`;
          const lines = wrapLines(c, `${t('lobby.no_lan_worlds_title')}. ${t('rooms.open_world_hint')}`, w - refW - 56, 2);
          lines.forEach((ln, i) => c.fillText(ln, x + 22, y + 28 + i * 38));
        } else {
          let ry = y + 78;
          rooms.lan.forEach((lw, i) => {
            if (i > 0) this.drawRowDivider(c, x + 20, ry, w - 40);
            c.fillStyle = INK;
            c.font = `700 29px ${FONT}`;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillText(clipText(c, lw.motd, w - 250), x + 22, ry + 38);
            const connW = this.measureStampBtn(c, t('lobby.connect_btn'));
            this.drawStampBtn(c, `rml:${lw.address}`, t('lobby.connect_btn'), x + w - 20 - connW, ry + 14, 48, hits, () => void rooms.connectLan(lw.address), { active: true });
            ry += 76;
          });
        }
        y += bodyH + 8;
      }
      y += G_SM;

      // Group 3: Public open rooms (collapsible accordion with proper card body)
      const opnOpen = this.accordions.has('rm:opn');
      const opnMeta = rooms.openError ? '!' : String(rooms.open?.length ?? 0);
      y = this.drawAccordionHeader(c, 'rm:opn_acc', t('rooms.open_rooms'), opnMeta, opnOpen, x, y, w, hits, () => {
        if (this.accordions.has('rm:opn')) this.accordions.delete('rm:opn');
        else this.accordions.add('rm:opn');
        this.dirtyR = true;
      });
      if (opnOpen) {
        const bodyH = 126;
        this.drawParchmentGroup(c, x, y + 8, w, bodyH, { tint: false });
        const refW = this.measureStampBtn(c, t('lobby.refresh'));
        this.drawStampBtn(c, 'rm:opn', t('lobby.refresh'), x + w - 20 - refW, y + 24, 48, hits, () => void rooms.refreshOpen().then(() => { this.dirtyR = true; }), { variant: 'tertiary' });
        const msg = rooms.openError
          ? `${t('lobby.cloud_error_title')}. ${rooms.openError}`
          : `${t('lobby.no_open_rooms')}. ${t('rooms.no_open_hint')}`;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        const lines = wrapLines(c, msg, w - refW - 56, 2);
        lines.forEach((ln, i) => c.fillText(ln, x + 22, y + 28 + i * 38));
        y += bodyH + 8;
      }
      if (rooms.error) y = this.drawSub(c, rooms.error, x, y + G_SM, w) + 12;
      return y + 20;
    }

    if (this.friendsTab === 'server') {
      y = this.drawSecTitle(c, t('friends2.tab_server'), x, y, w);
      this.drawParchmentGroup(c, x, y, w, 290, { tint: false });
      return this.drawEmpty(c, t('friends2.tab_server'), t('own.intro'), x, y, w);
    }
    if (this.friendsTab === 'cloud') {
      y = this.drawSecTitle(c, t('friends2.tab_cloud'), x, y, w);
      this.drawParchmentGroup(c, x, y, w, 290, { tint: false });
      return this.drawEmpty(c, t('friends2.tab_cloud'), t('cloud.unavailable_d'), x, y, w);
    }

    y = this.drawSecTitle(c, t('shell.nav_friends'), x, y, w);
    const notice = describeConnection(this.frConn);
    if (notice) {
      this.drawParchmentGroup(c, x, y, w, 356, { tint: false });
      const endY = this.drawEmpty(c, notice.title, notice.text, x, y, w) - 10;
      const bx = x + w / 2 - 115;
      if (notice.retry) {
        this.drawStampBtn(c, 'fr:retry', t('common.retry'), bx, endY, 54, hits, () => void friendsLive.retry(), { minW: 230, active: true });
      } else {
        this.drawStampBtn(c, 'fr:rooms', t('friends2.tab_rooms'), bx, endY, 54, hits, () => { this.friendsTab = 'rooms'; this.dirtyL = true; this.dirtyR = true; void rooms.refreshLan(); void rooms.refreshOpen(); }, { minW: 230, active: true });
      }
      return y + 378;
    }
    // Signed in
    y = this.drawGroupLabel(c, t('friends2.add'), x, y, w);
    this.drawParchmentGroup(c, x, y, w, 102);
    this.drawInput(c, 'fr_add', this.frAddCode, t('friends2.add_placeholder'), x + 20, y + 20, w - 236, 62, hits);
    this.drawWaxBtn(c, 'fr:add', t('friends2.add'), x + w - 202, y + 20, 182, 62, hits, () => void this.addFriend(), this.frBusy || !this.frAddCode.trim());
    y += 102 + G_MD;

    y = this.drawGroupLabel(c, `Список друзей (${this.frList.length})`, x, y, w);
    if (!this.frList.length) {
      this.drawParchmentGroup(c, x, y, w, 118, { tint: false });
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      c.fillText('Добавьте друга по его коду выше', x + w / 2, y + 59);
      return y + 138;
    }
    this.frList.forEach((f) => {
      const cardH = 98;
      this.drawParchmentGroup(c, x, y, w, cardH, { tint: f.status !== 'offline' });
      c.fillStyle = f.status === 'offline' ? 'rgba(78, 48, 22, 0.34)' : GREEN;
      c.beginPath();
      c.arc(x + 28, y + 36, 7, 0, Math.PI * 2);
      c.fill();
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK;
      c.font = `700 31px ${FONT}`;
      c.fillText(clipText(c, f.nick, w - 180), x + 48, y + 14);
      c.fillStyle = f.status === 'offline' ? INK_3 : GREEN;
      c.font = `500 28px ${FONT}`;
      c.fillText(f.status === 'offline' ? t('shell.offline') : t('home.friend_online'), x + 48, y + 54);
      y += cardH + 12;
    });
    return y + 12;
  }

  // ---- CHAPTER IV: WARDROBE ----
  private drawWardrobeLeft(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    const slim = wardrobe.state.model === 'Slim';
    y = this.drawEyebrow(c, 'Глава IV', x, y);
    y = this.drawTitle(c, t('shell.nav_wardrobe'), x, y, w);
    const tabs: Array<['skins' | 'capes' | 'profile', string]> = [
      ['skins', 'wardrobe2.tab_skins'],
      ['capes', 'wardrobe2.tab_capes'],
      ['profile', 'wardrobe2.tab_profile'],
    ];
    tabs.forEach(([id, label], i) => {
      y = this.drawTocItem(c, `wt:${id}`, ROMAN[i], t(label), this.wardrobeTab === id, x, y, w, hits, () => {
        if (this.wardrobeTab === id) return;
        const prevIdx = tabs.findIndex((it) => it[0] === this.wardrobeTab);
        this.wardrobeTab = id;
        this.scrollY.right = 0;
        this.subTabReveal = 0;
        playPageFlip(i >= prevIdx ? 1 : -1);
        this.markDirty();
      });
    });
    y = this.drawRule(c, x, y + G_XS, w) + 4;

    // Group 1: Character rotation — consistent button tier + readable labels!
    y = this.drawGroupLabel(c, 'Персонаж справа', x, y, w);
    this.drawParchmentGroup(c, x, y, w, 92);
    const btnGap = G_XS;
    const btnW = Math.floor((w - 40 - btnGap * 2) / 3);
    let tx = x + 20;
    tx += this.drawStampBtn(c, 'wd:l', '↺  Влево', tx, y + 20, 52, hits, () => { this.wdAuto = false; this.wdTurn -= 90; worldCharacter.turnDeg = this.wdTurn; this.dirtyL = true; }, { minW: btnW }) + btnGap;
    tx += this.drawStampBtn(c, 'wd:r', '↻  Вправо', tx, y + 20, 52, hits, () => { this.wdAuto = false; this.wdTurn += 90; worldCharacter.turnDeg = this.wdTurn; this.dirtyL = true; }, { minW: btnW }) + btnGap;
    this.drawStampBtn(c, 'wd:a', this.wdAuto ? '⏸  Стоп' : '⟳  Авто', tx, y + 20, 52, hits, () => {
      this.wdAuto = !this.wdAuto;
      if (this.wdAuto) this.startWdAutoTurn();
      this.dirtyL = true;
    }, { active: this.wdAuto, minW: btnW });
    y += 92 + G_MD;

    // Group 2: Arm model card — description always matches the active selection!
    y = this.drawGroupLabel(c, t('wardrobe2.arms'), x, y, w);
    this.drawParchmentGroup(c, x, y, w, 162);
    c.fillStyle = INK_2;
    c.font = `500 28px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    const armsDesc = slim
      ? 'Узкие руки — 3 пикселя (как у Alex)'
      : 'Широкие руки — 4 пикселя (как у Steve)';
    c.fillText(clipText(c, armsDesc, w - 40), x + 20, y + 22);
    const halfBtn = Math.floor((w - 40 - G_XS) / 2);
    let mx = x + 20;
    mx += this.drawStampBtn(c, 'wd:cl', t('wardrobe2.model_wide'), mx, y + 82, 54, hits, () => {
      if (slim) {
        worldCharacter.slim = false;
        void wardrobe.apply({ model: 'Classic' }).then(() => this.markDirty());
      }
    }, { active: !slim, minW: halfBtn }) + G_XS;
    this.drawStampBtn(c, 'wd:sl', t('wardrobe2.model_slim'), mx, y + 82, 54, hits, () => {
      if (!slim) {
        worldCharacter.slim = true;
        void wardrobe.apply({ model: 'Slim' }).then(() => this.markDirty());
      }
    }, { active: slim, minW: halfBtn });
    return y + 184;
  }

  private drawWardrobeRight(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    const slim = wardrobe.state.model === 'Slim';
    const skinLabel = this.formatSkinDisplayName(
      wardrobe.state.skin_base64 ? wardrobe.state.skin_name || t('wardrobe2.skin') : ''
    );
    const pickAndApplySkin = async () => {
      const file = await pickImageFile();
      if (!file) return;
      try {
        const raw = await fileToBase64(file);
        const img = await loadImage(`data:image/png;base64,${raw}`);
        if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) {
          toasts.show(t('wardrobe2.bad_size', { w: img.width, h: img.height }));
          return;
        }
        const b64 = await wardrobe.prepareSkin(raw);
        const cv = toSkinCanvas(await loadImage(`data:image/png;base64,${b64}`));
        const ctx = cv.getContext('2d');
        const model = ctx && looksSlim(ctx) ? 'Slim' : 'Classic';
        worldCharacter.skinBase64 = b64;
        worldCharacter.slim = model === 'Slim';
        await wardrobe.apply({ skin_base64: b64, skin_name: safeName(file.name), model });
        void wardrobe.loadSaved();
        this.markDirty();
      } catch (e) {
        toasts.show(t('wardrobe2.bad_skin'), formatError(e, 'general').description);
      }
    };

    if (this.wardrobeTab === 'skins') {
      y = this.drawSecTitle(c, t('wardrobe2.tab_skins'), x, y, w);

      // Featured active skin card with dark studio portrait frame (solves empty space & white-on-cream invisibility!)
      y = this.drawGroupLabel(c, 'Текущий скин', x, y, w);
      const featH = 264;
      this.drawParchmentGroup(c, x, y, w, featH, { active: true });
      const curThumb = this.getSkinThumb(`cur:${wardrobe.state.skin_name}:${slim}`, wardrobe.state.skin_base64, slim, 'right');
      this.drawSkinPortraitFrame(c, x + 22, y + 22, 148, 220, curThumb);

      const fx = x + 196;
      const fw = w - 218;
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = GREEN;
      c.font = `700 27px ${FONT}`;
      c.fillText(`● ${t('wardrobe2.worn').toUpperCase()}`, fx, y + 26);

      c.fillStyle = INK;
      c.font = `700 38px ${FONT}`;
      c.fillText(clipText(c, skinLabel, fw), fx, y + 66);

      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      c.fillText(slim ? 'Модель: Узкая (3 px)' : 'Модель: Широкая (4 px)', fx, y + 118);

      this.drawWaxBtn(c, 'wd:up', t('wardrobe2.upload'), fx, y + 174, Math.min(330, fw), 62, hits, () => void pickAndApplySkin());
      y += featH + G_MD;

      // Saved skins accordion (2-col balanced gallery with studio frames)
      const otherSaved = wardrobe.saved.filter((s) => s.base64 && s.base64 !== wardrobe.state.skin_base64);
      const totalSaved = wardrobe.saved.length;
      const savedOpen = this.accordions.has('wd:saved');
      y = this.drawAccordionHeader(
        c,
        'wd:saved_acc',
        'Библиотека скинов',
        String(totalSaved),
        savedOpen,
        x,
        y,
        w,
        hits,
        () => {
          if (this.accordions.has('wd:saved')) this.accordions.delete('wd:saved');
          else this.accordions.add('wd:saved');
          this.dirtyR = true;
        }
      );
      if (savedOpen) {
        y += G_SM;
        if (!otherSaved.length) {
          this.drawParchmentGroup(c, x, y, w, 124, { tint: false });
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = INK_2;
          c.font = `500 28px ${FONT}`;
          const hintLines = wrapLines(c, 'Загрузите ещё скины PNG (64×64) для быстрого переключения', w - 48, 2);
          hintLines.forEach((ln, i) => {
            c.fillText(ln, x + w / 2, y + 62 + (i - (hintLines.length - 1) / 2) * 36);
          });
          y += 140;
        } else {
          const cols = 2;
          const gap = 20;
          const cw = (w - gap) / cols;
          const ch = 286;
          otherSaved.forEach((s, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const cx = x + col * (cw + gap);
            const cy = y + row * (ch + gap);
            const isSlim = s.model === 'Slim';
            this.drawParchmentGroup(c, cx, cy, cw, ch);
            const th = this.getSkinThumb(`sv:${s.id}`, s.base64, isSlim, 'right');
            this.drawSkinPortraitFrame(c, cx + cw / 2 - 58, cy + 16, 116, 166, th);
            c.textAlign = 'center';
            c.textBaseline = 'top';
            c.fillStyle = INK;
            c.font = `700 29px ${FONT}`;
            c.fillText(clipText(c, this.formatSkinDisplayName(s.name), cw - 24), cx + cw / 2, cy + 194);
            c.fillStyle = INK_2;
            c.font = `500 27px ${FONT}`;
            c.fillText(isSlim ? t('wardrobe2.model_slim') : t('wardrobe2.model_wide'), cx + cw / 2, cy + 234);
            hits.push({
              id: `sk:sv:${s.id}`,
              x: cx,
              y: cy,
              w: cw,
              h: ch,
              cursor: 'pointer',
              onClick: () => {
                if (s.base64) {
                  worldCharacter.skinBase64 = s.base64;
                  worldCharacter.slim = isSlim;
                  void wardrobe.apply({ skin_base64: s.base64, skin_name: s.name, model: s.model }).then(() => this.markDirty());
                }
              },
            });
          });
          y += Math.ceil(otherSaved.length / cols) * (ch + gap);
        }
      }
      return y + 16;
    }

    if (this.wardrobeTab === 'capes') {
      y = this.drawSecTitle(c, t('wardrobe2.tab_capes'), x, y, w);
      const customOn = wardrobe.state.cape_id === 'custom';
      const uploadCape = async () => {
        const file = await pickImageFile();
        if (!file) return;
        const b64 = await fileToBase64(file);
        const img = await loadImage(`data:image/png;base64,${b64}`);
        if (!isCapeSize(img.width, img.height)) {
          toasts.show(t('wardrobe2.bad_cape', { w: img.width, h: img.height }));
          return;
        }
        await wardrobe.apply({ cape_id: 'custom', cape_name: safeName(file.name), cape_base64: b64 });
        worldCharacter.capeBase64 = b64;
        this.wdTurn = 180;
        worldCharacter.turnDeg = 180;
        this.markDirty();
      };
      const items = [
        { id: 'cp:own', title: t('wardrobe2.cape_own'), desc: wardrobe.state.cape_base64 ? wardrobe.state.cape_name || t('wardrobe2.cape_loaded') : t('wardrobe2.cape_upload'), on: customOn, run: () => { if (wardrobe.state.cape_base64) { worldCharacter.capeBase64 = wardrobe.state.cape_base64; void wardrobe.apply({ cape_id: 'custom' }).then(() => this.markDirty()); } else void uploadCape(); } },
        { id: 'cp:none', title: t('wardrobe2.cape_none'), desc: t('wardrobe2.cape_none_d'), on: !customOn, run: () => { worldCharacter.capeBase64 = null; void wardrobe.apply({ cape_id: 'none', cape_name: '' }).then(() => this.markDirty()); } },
      ];
      for (const it of items) {
        this.drawParchmentGroup(c, x, y, w, 136, { active: it.on });
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK;
        c.font = `700 31px ${FONT}`;
        c.fillText(it.title, x + 28, y + 26);
        c.fillStyle = it.on ? GREEN : INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(it.on ? `● ${it.desc}` : it.desc, x + 28, y + 74);
        hits.push({ id: it.id, x, y, w, h: 136, cursor: 'pointer', onClick: it.run });
        y += 154;
      }
      if (wardrobe.state.cape_base64) {
        this.drawWaxBtn(c, 'cp:rep', t('wardrobe2.cape_replace'), x, y + 4, 300, 62, hits, () => void uploadCape());
        y += 92;
      }
      return this.drawSub(c, t('wardrobe2.cape_hint'), x, y, w) + 20;
    }

    y = this.drawSecTitle(c, t('wardrobe2.tab_profile'), x, y, w);
    this.drawParchmentGroup(c, x, y, w, 214);
    c.fillStyle = INK_2;
    c.font = `700 28px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(t('wardrobe2.nick'), x + 22, y + 20);
    this.drawInput(c, 'wd_nick', this.wdNick, 'Steve', x + 22, y + 62, w - 44, 64, hits);
    const ok = NICK_RE.test(this.wdNick);
    c.fillStyle = ok ? INK_2 : CRIMSON;
    c.font = `500 28px ${FONT}`;
    c.fillText(clipText(c, ok ? t('wardrobe2.nick_hint') : t('wardrobe2.nick_bad'), w - 44), x + 22, y + 144);
    y += 214 + G_MD;
    if (this.achievements.length) {
      const done = this.achievements.filter((a) => a.unlocked).length;
      const achOpen = this.accordions.has('wd:ach');
      y = this.drawAccordionHeader(c, 'wd:ach', t('wardrobe2.achievements'), `${done}/${this.achievements.length}`, achOpen, x, y, w, hits, () => {
        if (this.accordions.has('wd:ach')) this.accordions.delete('wd:ach');
        else this.accordions.add('wd:ach');
        this.dirtyR = true;
      });
      if (achOpen) {
        y += G_XS;
        this.achievements.forEach((a, i) => {
          if (i > 0) this.drawRowDivider(c, x, y, w);
          c.fillStyle = a.unlocked ? GREEN : INK;
          c.font = `700 29px ${FONT}`;
          c.textAlign = 'left';
          c.textBaseline = 'top';
          c.fillText(`${a.unlocked ? '✓ ' : ''}${a.title}`, x + 10, y + 12);
          c.fillStyle = INK_2;
          c.font = `500 28px ${FONT}`;
          c.fillText(clipText(c, a.description, w - 20), x + 10, y + 50);
          y += 94;
        });
      }
    }
    return y + 20;
  }

  // ---- CHAPTER V: OPTIONS ----
  private drawOptionsLeft(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    y = this.drawEyebrow(c, 'Глава V', x, y);
    y = this.drawTitle(c, t('shell.nav_options'), x, y, w);
    y = this.drawSub(c, t('settings2.subtitle'), x, y, w) + 20;
    y = this.drawInput(c, 'opt_q', this.optQ, t('settings2.search'), x, y, w, 62, hits, { search: true }) + 20;
    OPT_SECS.forEach((sec, i) => {
      y = this.drawTocItem(c, `os:${sec}`, ROMAN[i], t(OPT_SEC_LABELS[sec]), this.optSec === sec, x, y, w, hits, () => {
        if (this.optSec === sec) return;
        const prevIdx = OPT_SECS.indexOf(this.optSec);
        this.optSec = sec;
        this.optQ = '';
        this.scrollY.right = 0;
        this.subTabReveal = 0;
        playPageFlip(i >= prevIdx ? 1 : -1);
        this.markDirty();
      });
    });
    return y + 16;
  }

  private drawOptionsRight(c: CanvasRenderingContext2D, x: number, y: number, w: number, hits: HitBox[], _sy: number): number {
    const s = this.optSettings;
    const on = (k: string) => !!s?.[k];
    const flip = (k: string) => {
      const now = !on(k);
      void this.saveSetting({ [k]: now });
      if (k === 'friend_notifications') friendsLive.setNotificationsEnabled(now);
    };

    const q = this.optQ.trim().toLowerCase();
    if (q) {
      y = this.drawSecTitle(c, `Поиск: ${this.optQ.trim()}`, x, y, w);
      const index: Array<{ sec: OptSec; title: string; desc: string }> = [
        { sec: 'accounts', title: t('acc.section'), desc: t('acc.add_btn') },
        { sec: 'game', title: t('build.memory'), desc: t('build.memory_shared') },
        { sec: 'gfx', title: t('settings2.sec_gfx'), desc: t('settings2.preset_hint') },
        { sec: 'look', title: t('settings2.theme'), desc: `${t('settings2.theme_system')} / ${t('settings2.theme_light')} / ${t('settings2.theme_dark')}` },
        { sec: 'look', title: t('settings2.language'), desc: `${t('settings2.lang_ru')} / ${t('settings2.lang_en')}` },
        { sec: 'look', title: t('settings2.motion'), desc: t('settings2.motion_d') },
        { sec: 'look', title: t('settings2.transparency'), desc: t('settings2.transparency_d') },
        { sec: 'look', title: t('settings2.enchant_mode'), desc: t('settings2.enchant_mode_d') },
        { sec: 'look', title: t('settings2.book_sounds'), desc: t('settings2.book_sounds_d') },
        { sec: 'launcher', title: t('settings2.tray'), desc: t('settings2.tray_d') },
        { sec: 'launcher', title: t('settings2.discord'), desc: t('settings2.discord_d') },
        { sec: 'launcher', title: t('settings.notify_friends_title'), desc: t('settings2.friends_d') },
        { sec: 'launcher', title: t('settings.fast_launch_title'), desc: t('settings.fast_launch_subtitle') },
        { sec: 'launcher', title: t('settings2.prewarm'), desc: t('settings2.prewarm_d') },
        { sec: 'data', title: t('settings2.clear'), desc: this.optCacheText || t('build.folder') },
        { sec: 'data', title: t('settings2.reset'), desc: 'Сброс параметров' },
        { sec: 'keys', title: t('settings2.sec_keys'), desc: 'Горячие клавиши' },
      ];
      const matches = index.filter((it) => `${it.title} ${it.desc}`.toLowerCase().includes(q));
      if (!matches.length) {
        this.drawParchmentGroup(c, x, y, w, 240, { tint: false });
        return this.drawEmpty(c, 'Ничего не найдено', 'Попробуйте другой запрос или очистите поиск', x, y, w);
      }
      matches.forEach((it, i) => {
        const cardH = 98;
        this.drawParchmentGroup(c, x, y, w, cardH);
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK;
        c.font = `700 30px ${FONT}`;
        c.fillText(clipText(c, it.title, w - 210), x + 22, y + 14);
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(clipText(c, it.desc, w - 210), x + 22, y + 54);
        const lbl = t(OPT_SEC_LABELS[it.sec]);
        const bw = this.measureStampBtn(c, lbl);
        this.drawStampBtn(c, `oq:${i}`, lbl, x + w - 20 - bw, y + 25, 48, hits, () => {
          this.optSec = it.sec;
          this.optQ = '';
          this.scrollY.right = 0;
          if (it.sec === 'launcher') this.accordions.add('ln:adv');
          if (it.sec === 'data' && it.title === t('settings2.reset')) this.accordions.add('dt:danger');
          this.markDirty();
        }, { active: true });
        y += cardH + 10;
      });
      return y + 16;
    }

    y = this.drawSecTitle(c, t(OPT_SEC_LABELS[this.optSec]), x, y, w);

    if (this.optSec === 'accounts') {
      if (accounts.list.length) {
        const rowH = 104;
        this.drawParchmentGroup(c, x, y, w, accounts.list.length * rowH);
        accounts.list.forEach((a, i) => {
          const ry = y + i * rowH;
          if (i > 0) this.drawRowDivider(c, x + 20, ry, w - 40);
          const active = a.id === accounts.activeId;
          c.fillStyle = active ? GREEN : 'rgba(78, 48, 22, 0.30)';
          c.beginPath();
          c.arc(x + 30, ry + 34, 6, 0, Math.PI * 2);
          c.fill();
          c.textAlign = 'left';
          c.textBaseline = 'top';
          c.fillStyle = INK;
          c.font = `700 31px ${FONT}`;
          c.fillText(clipText(c, a.name, w - 340), x + 48, ry + 16);
          c.fillStyle = INK_2;
          c.font = `500 28px ${FONT}`;
          c.fillText(a.kind === 'microsoft' ? t('acc.kind_microsoft') : t('acc.kind_offline'), x + 48, ry + 56);
          const outLbl = this.optSignOutArmed === a.id ? t('build.press_again') : t('acc.sign_out');
          const outW = this.measureStampBtn(c, outLbl);
          const outX = x + w - 20 - outW;
          this.drawStampBtn(c, `ao:${a.id}`, outLbl, outX, ry + 22, 48, hits, () => {
            if (this.optSignOutArmed !== a.id) { this.optSignOutArmed = a.id; this.dirtyR = true; return; }
            this.optSignOutArmed = null;
            void accounts.signOut(a.id);
          }, { variant: 'danger' });
          if (!active) {
            const useW = this.measureStampBtn(c, t('acc.use'));
            this.drawStampBtn(c, `ac:${a.id}`, t('acc.use'), outX - G_XS - useW, ry + 22, 48, hits, () => void accounts.switchTo(a.id));
          }
        });
        y += accounts.list.length * rowH + G_MD;
      }
      this.drawWaxBtn(c, 'ac:add', t('acc.add_btn'), x, y, 280, 62, hits, () => openSignIn('choose'));
      return y + 96;
    }

    if (this.optSec === 'game') {
      const totalMb = s && Number(s.total_memory_mb) > 0 ? Number(s.total_memory_mb) : 0;
      const totalGb = Math.round(totalMb / 1024);
      const maxGb = totalGb > 4 ? Math.min(totalGb - 2, 32) : 16;
      y = this.drawGroupLabel(c, t('build.memory'), x, y, w);
      this.drawParchmentGroup(c, x, y, w, 184);
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK;
      c.font = `700 31px ${FONT}`;
      c.fillText(t('build.memory_shared'), x + 22, y + 20);
      c.fillStyle = CRIMSON;
      c.textAlign = 'right';
      c.font = `700 36px ${FONT}`;
      c.fillText(t('shell.gb', { n: this.optMemGb }), x + w - 22, y + 16);
      c.textAlign = 'left';
      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      c.fillText(`2 – ${maxGb} ГБ`, x + 22, y + 62);
      this.drawSlider(c, 'op:ram', x + 22, y + 112, w - 44, 2, maxGb, this.optMemGb, hits, (v) => {
        if (v !== this.optMemGb) {
          this.optMemGb = v;
          void this.saveSetting({ ram_mb: v * 1024 });
          this.dirtyR = true;
        }
      });
      return y + 214;
    }

    if (this.optSec === 'gfx') {
      const cols = 2;
      const gap = 22;
      const cw = (w - gap) / cols;
      const ch = 136;
      PRESETS.forEach(([val, label], i) => {
        const cx = x + (i % cols) * (cw + gap);
        const cy = y + Math.floor(i / cols) * (ch + gap);
        const act = s?.graphics_preset === val;
        this.drawParchmentGroup(c, cx, cy, cw, ch, { active: act });
        for (let b = 0; b < 4; b++) {
          const bh = 14 + b * 9;
          c.fillStyle = b <= i ? (act ? CRIMSON : '#59381d') : 'rgba(78, 48, 22, 0.22)';
          c.fillRect(cx + cw / 2 - 36 + b * 20, cy + 62 - bh, 12, bh);
        }
        c.fillStyle = act ? CRIMSON : INK;
        c.font = `700 29px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'top';
        c.fillText(t(label), cx + cw / 2, cy + 84);
        hits.push({ id: `gx:${val}`, x: cx, y: cy, w: cw, h: ch, cursor: 'pointer', onClick: () => void this.saveSetting({ graphics_preset: val }) });
      });
      const hy = y + 2 * (ch + gap) + G_SM;
      this.drawParchmentGroup(c, x, hy, w, 108, { tint: false });
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK_2;
      c.font = `500 28px ${FONT}`;
      const pLines = wrapLines(c, t('settings2.preset_hint'), w - 44, 2);
      pLines.forEach((ln, i) => c.fillText(ln, x + 22, hy + 20 + i * 36));
      return hy + 130;
    }

    if (this.optSec === 'look') {
      y = this.drawGroupLabel(c, 'Тема и язык', x, y, w);
      this.drawParchmentGroup(c, x, y, w, 168);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = INK;
      c.font = `700 28px ${FONT}`;
      c.fillText(t('settings2.theme'), x + 20, y + 46);
      let tx = x + 162;
      for (const [val, label] of [['auto', 'settings2.theme_system'], ['light', 'settings2.theme_light'], ['dark', 'settings2.theme_dark']] as const) {
        tx += this.drawStampBtn(c, `th:${val}`, t(label), tx, y + 21, 48, hits, () => void this.saveSetting({ appearance: val }), { active: (s?.appearance ?? 'auto') === val }) + 10;
      }
      this.drawRowDivider(c, x + 20, y + 84, w - 40);
      c.fillStyle = INK;
      c.font = `700 28px ${FONT}`;
      c.fillText(t('settings2.language'), x + 20, y + 126);
      let lx = x + 162;
      lx += this.drawStampBtn(c, 'lg:ru', t('settings2.lang_ru'), lx, y + 102, 48, hits, () => void this.saveSetting({ language: 'ru' }), { active: (s?.language ?? 'ru') === 'ru' }) + 10;
      this.drawStampBtn(c, 'lg:en', t('settings2.lang_en'), lx, y + 102, 48, hits, () => void this.saveSetting({ language: 'en' }), { active: s?.language === 'en' });
      y += 168 + G_MD;

      y = this.drawGroupLabel(c, 'Интерфейс', x, y, w);
      y = this.drawToggleGroup(c, x, y, w, [
        {
          id: 'lk:mot',
          title: t('settings2.motion'),
          desc: t('settings2.motion_d'),
          checked: !theme.motionReduced,
          toggle: () => {
            const en = theme.motionReduced;
            theme.setMotionEnabled(en);
            void this.saveSetting({ reduce_motion: !en });
          },
        },
        {
          id: 'lk:tr',
          title: t('settings2.transparency'),
          desc: t('settings2.transparency_d'),
          checked: on('reduce_transparency'),
          toggle: () => flip('reduce_transparency'),
        },
      ], hits) + G_MD;

      y = this.drawGroupLabel(c, 'Книга и звуки', x, y, w);
      y = this.drawToggleGroup(c, x, y, w, [
        {
          id: 'lk:em',
          title: t('settings2.enchant_mode'),
          desc: t('settings2.enchant_mode_d'),
          checked: bookPrefs.enchantMode,
          toggle: () => { bookPrefs.setEnchantMode(!bookPrefs.enchantMode); this.markDirty(); },
        },
        {
          id: 'lk:sd',
          title: t('settings2.book_sounds'),
          desc: t('settings2.book_sounds_d'),
          checked: bookPrefs.sounds,
          toggle: () => { bookPrefs.setSounds(!bookPrefs.sounds); this.markDirty(); },
        },
      ], hits);
      return y + 24;
    }

    if (this.optSec === 'launcher') {
      y = this.drawGroupLabel(c, 'Поведение и уведомления', x, y, w);
      y = this.drawToggleGroup(c, x, y, w, [
        { id: 'ln:tr', title: t('settings2.tray'), desc: t('settings2.tray_d'), checked: on('minimize_to_tray'), toggle: () => flip('minimize_to_tray') },
        { id: 'ln:dr', title: t('settings2.discord'), desc: t('settings2.discord_d'), checked: on('discord_rpc'), toggle: () => flip('discord_rpc') },
        { id: 'ln:fn', title: t('settings.notify_friends_title'), desc: t('settings2.friends_d'), checked: on('friend_notifications'), toggle: () => flip('friend_notifications') },
      ], hits) + G_MD;

      const advOpen = this.accordions.has('ln:adv');
      const advMeta = [on('fast_start_jvm') ? 'JVM' : '', on('fast_launch') ? 'Кэш' : ''].filter(Boolean).join(', ') || 'Выкл.';
      y = this.drawAccordionHeader(c, 'ln:adv_acc', 'Производительность запуска', advMeta, advOpen, x, y, w, hits, () => {
        if (this.accordions.has('ln:adv')) this.accordions.delete('ln:adv');
        else this.accordions.add('ln:adv');
        this.dirtyR = true;
      });
      if (advOpen) {
        y = this.drawToggleGroup(c, x, y + 8, w, [
          { id: 'ln:fj', title: t('settings.fast_launch_title'), desc: t('settings.fast_launch_subtitle'), checked: on('fast_start_jvm'), toggle: () => flip('fast_start_jvm') },
          { id: 'ln:pw', title: t('settings2.prewarm'), desc: t('settings2.prewarm_d'), checked: on('fast_launch'), toggle: () => flip('fast_launch') },
        ], hits);
      }
      y += G_MD;

      y = this.drawGroupLabel(c, 'Обновления', x, y, w);
      this.drawParchmentGroup(c, x, y, w, 92);
      const updLbl = this.optChecking ? t('build.loading') : t('settings2.check');
      const updW = this.measureStampBtn(c, updLbl);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = INK;
      c.font = `600 28px ${FONT}`;
      c.fillText(clipText(c, this.optUpdateText || (this.optVersion ? `Wex v${this.optVersion}` : 'Wex'), w - updW - 60), x + 22, y + 46);
      this.drawStampBtn(c, 'ln:upd', updLbl, x + w - 20 - updW, y + 19, 54, hits, async () => {
        this.optChecking = true;
        this.dirtyR = true;
        try {
          const r = await call<{ update_available: boolean; current_version: string; latest_version?: string | null }>('updater_check', { manifestUrl: null });
          this.optVersion = r.current_version || this.optVersion;
          this.optUpdateText = r.update_available ? t('settings2.update_available', { version: r.latest_version ?? '' }) : t('settings2.update_latest');
        } catch (e) {
          this.optUpdateText = formatError(e, 'general').title;
        } finally {
          this.optChecking = false;
          this.dirtyR = true;
        }
      });
      y += 92 + G_MD;
      let gpuLine = 'Определяется...';
      try {
        const raw = localStorage.getItem('wex_gpu_diag');
        if (raw) {
          const d = JSON.parse(raw) as { gpu?: string; mode?: string; webgl2?: boolean; shadowType?: string };
          const g = String(d.gpu || 'unknown').replace(/ANGLE\s*\(([^)]*)\)/i, '$1').split(',')[0].trim();
          gpuLine = `${g} · ${d.mode || 'direct'} · ${d.webgl2 ? 'WebGL2' : 'WebGL1'} · ${d.shadowType || 'PCF'}`;
        }
      } catch {}
      y = this.drawGroupLabel(c, 'Графика и совместимость', x, y, w);
      this.drawParchmentGroup(c, x, y, w, 108);
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = INK;
      c.font = `600 26px ${FONT}`;
      c.fillText(clipText(c, gpuLine, w - 40), x + 22, y + 20);
      c.fillStyle = INK_2;
      c.font = `500 26px ${FONT}`;
      const animNote = theme.motionReduced
        ? 'Анимации: выкл. (в Wex)'
        : theme.systemReduceMotion
          ? 'Анимации: вкл. (поверх Windows)'
          : 'Анимации: вкл.';
      c.fillText(animNote, x + 22, y + 58);
      return y + 132;
    }

    if (this.optSec === 'data') {
      y = this.drawGroupLabel(c, 'Хранилище и кэш', x, y, w);
      const cacheH = this.optCacheText ? 148 : 96;
      this.drawParchmentGroup(c, x, y, w, cacheH);
      let dx = x + 20;
      dx += this.drawStampBtn(c, 'dt:dir', t('build.folder'), dx, y + 20, 54, hits, () => void call('open_data_dir').catch(() => {})) + G_XS;
      this.drawStampBtn(c, 'dt:clr', this.optCleaning ? t('build.loading') : t('settings2.clear'), dx, y + 20, 54, hits, async () => {
        this.optCleaning = true;
        this.dirtyR = true;
        try {
          await call('clear_storage_cache');
          await this.loadOptExtras();
        } finally {
          this.optCleaning = false;
          this.dirtyR = true;
        }
      }, { disabled: this.optCleaning || this.optCacheBytes === 0 });
      if (this.optCacheText) {
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillStyle = INK_2;
        c.font = `500 28px ${FONT}`;
        c.fillText(clipText(c, this.optCacheText, w - 40), x + 20, y + 94);
      }
      y += cacheH + G_MD;

      y = this.drawGroupLabel(c, 'Первый запуск', x, y, w);
      this.drawParchmentGroup(c, x, y, w, 92);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = INK;
      c.font = `600 28px ${FONT}`;
      const onbLbl = t('settings2.k_onboarding');
      const onbW = this.measureStampBtn(c, onbLbl);
      c.fillText(clipText(c, 'Настроить ник и версию заново', w - onbW - 60), x + 22, y + 46);
      this.drawStampBtn(c, 'dt:onb', onbLbl, x + w - 20 - onbW, y + 19, 54, hits, () => this.onOpenOnboarding());
      y += 92 + G_MD;

      const dngOpen = this.accordions.has('dt:danger') || this.optResetArmed;
      y = this.drawAccordionHeader(c, 'dt:danger_acc', 'Опасная зона', this.optResetArmed ? t('build.press_again') : '', dngOpen, x, y, w, hits, () => {
        if (this.accordions.has('dt:danger')) this.accordions.delete('dt:danger');
        else this.accordions.add('dt:danger');
        this.dirtyR = true;
      }, { danger: true });
      if (dngOpen) {
        this.drawParchmentGroup(c, x, y + 8, w, 92, { danger: true });
        this.drawStampBtn(c, 'dt:rst', this.optResetArmed ? t('build.press_again') : t('settings2.reset'), x + 20, y + 27, 54, hits, async () => {
          if (!this.optResetArmed) { this.optResetArmed = true; this.accordions.add('dt:danger'); this.dirtyR = true; return; }
          this.optResetArmed = false;
          const fresh = await call<LauncherSettings>('reset_settings').catch(() => null);
          if (fresh) {
            this.optSettings = fresh;
            builds.applySettings(fresh);
            applyLook(fresh);
            if (typeof fresh.ram_mb === 'number') this.optMemGb = Math.round(fresh.ram_mb / 1024);
          }
          this.markDirty();
        }, { variant: 'danger' });
        y += 100;
      }
      return y + 24;
    }

    // Hotkeys inside one clean editorial band
    const hkH = 72;
    this.drawParchmentGroup(c, x, y, w, HOTKEYS.length * hkH);
    HOTKEYS.forEach(([labelK, kbdK], i) => {
      const ry = y + i * hkH;
      if (i > 0) this.drawRowDivider(c, x + 20, ry, w - 40);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = INK;
      c.font = `700 27px ${FONT}`;
      c.fillText(t(labelK), x + 20, ry + hkH / 2);
      c.strokeStyle = 'rgba(78, 48, 22, 0.38)';
      c.lineWidth = 1.8;
      c.font = `700 26px ${FONT}`;
      const kt = t(kbdK);
      const kw = Math.max(78, Math.ceil(c.measureText(kt).width) + 28);
      rr(c, x + w - 20 - kw, ry + 15, kw, 42, 3);
      c.stroke();
      c.textAlign = 'center';
      c.fillText(kt, x + w - 20 - kw / 2, ry + hkH / 2 + 1);
    });
    return y + HOTKEYS.length * hkH + 24;
  }

  dispose() {
    this.disposed = true;
    if (this.wdAutoRaf) cancelAnimationFrame(this.wdAutoRaf);
    if (this.nickTimer) clearTimeout(this.nickTimer);
    this.unsubs.forEach((fn) => fn());
    this.hiddenInput.remove();
    this.book.setOnFlipEnd(null);
  }
}
