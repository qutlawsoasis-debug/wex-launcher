/**
 * Procedural Web Audio Foley synthesizer for Wex's physical leather tome:
 *   - book open / close (leather cover + parchment cascade + optional enchanting chime)
 *   - curved parchment page-flip rustle
 *   - tactile paper/wax/clasp clicks
 *   - dry fountain-pen / quill scratch on vellum while typing
 *
 * Uses pure Web Audio nodes (zero external audio files, zero worker-src/media-src CSP issues).
 */

const STORAGE_KEY = 'wex.bookAudio';

let audioCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let masterGain: GainNode | null = null;
let lastQuillAt = 0;
let unlocked = false;

export function isBookAudioEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem(STORAGE_KEY) !== 'false';
}

export function setBookAudioEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
}

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined' || !isBookAudioEnabled()) return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.42;
    masterGain.connect(audioCtx.destination);

    // 1.8s smooth pink-tilted noise buffer for realistic fibrous paper friction
    const len = Math.floor(audioCtx.sampleRate * 1.8);
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, b0 + b1 + b2 + white * 0.24));
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockBookAudio(): void {
  if (unlocked) return;
  unlocked = true;
  ensureCtx();
}

function noiseBurst(
  ctx: AudioContext,
  startAt: number,
  dur: number,
  freqFrom: number,
  freqTo: number,
  q: number,
  gainPeak: number,
  filterType: BiquadFilterType = 'bandpass',
  attack = 0.012
) {
  if (!noiseBuf || !masterGain) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const offset = Math.random() * Math.max(0.05, noiseBuf.duration - dur - 0.05);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freqFrom, startAt);
  if (freqTo !== freqFrom) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), startAt + dur);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + Math.min(attack, dur * 0.4));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);

  src.start(startAt, offset, dur + 0.02);
  src.stop(startAt + dur + 0.03);
}

function softTone(
  ctx: AudioContext,
  startAt: number,
  dur: number,
  freqFrom: number,
  freqTo: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
) {
  if (!masterGain) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, startAt);
  if (freqTo !== freqFrom) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), startAt + dur);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

  osc.connect(gain);
  gain.connect(masterGain);

  osc.start(startAt);
  osc.stop(startAt + dur + 0.02);
}

/** Heavy leather cover opening + soft parchment flutter (+ subtle arcane chime on Enchanting Table). */
export function playBookOpen(enchant = false): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;

  // Leather cover lift & clasp unlatch
  noiseBurst(ctx, t, 0.09, 260, 140, 1.1, 0.24, 'bandpass', 0.008);
  softTone(ctx, t, 0.095, 86, 46, 0.16, 'sine');
  noiseBurst(ctx, t + 0.01, 0.022, 3200, 1800, 2.2, 0.08, 'bandpass', 0.003);

  // Pages falling open smoothly
  noiseBurst(ctx, t + 0.09, 0.23, 900, 2100, 1.2, 0.22, 'bandpass', 0.035);
  noiseBurst(ctx, t + 0.20, 0.12, 1600, 720, 1.0, 0.13, 'bandpass', 0.018);

  if (enchant) {
    // Gentle vanilla-inspired crystalline chime
    softTone(ctx, t + 0.06, 0.34, 659.25, 662, 0.042, 'triangle');
    softTone(ctx, t + 0.12, 0.38, 987.77, 990, 0.034, 'sine');
  }
}

/** Quick page gather + muffled leather book close thump & brass clasp click. */
export function playBookClose(): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;

  noiseBurst(ctx, t, 0.11, 1850, 680, 1.2, 0.16, 'bandpass', 0.015);
  noiseBurst(ctx, t + 0.095, 0.10, 220, 110, 1.0, 0.32, 'lowpass', 0.004);
  softTone(ctx, t + 0.095, 0.11, 98, 42, 0.24, 'sine');
  noiseBurst(ctx, t + 0.115, 0.018, 3400, 2200, 2.8, 0.075, 'bandpass', 0.002);
}

/** Crisp physical paper turn across the spread. */
export function playPageFlip(dir: 1 | -1 = 1): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;

  // Stage 1: dry corner peel
  noiseBurst(ctx, t, 0.032, 2600, 3200, 1.8, 0.09, 'highpass', 0.004);
  // Stage 2: parchment arc whoosh
  const midStart = dir === 1 ? 880 : 1080;
  const midPeak = dir === 1 ? 2150 : 2350;
  noiseBurst(ctx, t + 0.025, 0.13, midStart, midPeak, 1.35, 0.22, 'bandpass', 0.028);
  noiseBurst(ctx, t + 0.12, 0.11, midPeak, 690, 1.2, 0.15, 'bandpass', 0.018);
  // Stage 3: soft settling tap on the opposite page stack
  noiseBurst(ctx, t + 0.205, 0.048, 380, 210, 1.1, 0.14, 'bandpass', 0.004);
}

/** Tactile book-native click: tab flick, wax seal press, or clasp toggle. */
export function playBookClick(kind: 'tab' | 'seal' | 'toggle' | 'link' = 'tab'): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.004;

  if (kind === 'seal') {
    softTone(ctx, t, 0.085, 118, 52, 0.20, 'sine');
    noiseBurst(ctx, t, 0.045, 1750, 820, 1.5, 0.16, 'bandpass', 0.003);
    return;
  }

  if (kind === 'toggle') {
    noiseBurst(ctx, t, 0.022, 2900, 1800, 2.5, 0.11, 'bandpass', 0.002);
    softTone(ctx, t, 0.032, 320, 190, 0.07, 'triangle');
    return;
  }

  if (kind === 'link') {
    noiseBurst(ctx, t, 0.018, 2100, 1300, 1.8, 0.065, 'bandpass', 0.002);
    return;
  }

  // 'tab': crisp parchment-edge tap
  noiseBurst(ctx, t, 0.026, 1700, 1050, 1.6, 0.11, 'bandpass', 0.003);
  softTone(ctx, t, 0.028, 230, 145, 0.055, 'sine');
}

/** Subtle dry quill/nib scratch on parchment while typing inside the book. */
export function playQuillType(): void {
  const now = performance.now();
  if (now - lastQuillAt < 42) return;
  lastQuillAt = now;

  const ctx = ensureCtx();
  if (!ctx) return;
  const t = ctx.currentTime + 0.002;
  const jitter = 0.86 + Math.random() * 0.28;

  noiseBurst(ctx, t, 0.024, 3000 * jitter, 2100 * jitter, 2.1, 0.055, 'bandpass', 0.002);
  softTone(ctx, t, 0.018, 175 * jitter, 115 * jitter, 0.028, 'sine');
}
