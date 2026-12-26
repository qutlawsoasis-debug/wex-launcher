/**
 * Wex design tokens for code (the CSS source of truth is wex.css).
 * Modern flat minimalist dark/light system.
 */

export const WexColors = {
  light: {
    blue: '#0066dc',
    blueHi: '#0a74ee',
    blueText: '#0062d1',
    blueInk: '#ffffff',
    green: '#16a34a',
    red: '#dc2626',
    orange: '#d97706',
    label: '#09090b',
    base: '#f7f7f8',
    card: '#ffffff',
    cover1211: '#131c2e',
    cover1201: '#10241b',
  },
  dark: {
    blue: '#2563eb',
    blueHi: '#3b82f6',
    blueText: '#60a5fa',
    blueInk: '#ffffff',
    green: '#22c55e',
    red: '#ef4444',
    orange: '#f59e0b',
    label: '#fafafa',
    base: '#0b0b0d',
    card: '#121215',
    cover1211: '#13161e',
    cover1201: '#111816',
  },
} as const;

export const WexType = {
  family: "'Onest Variable', 'Onest', -apple-system, 'Segoe UI', system-ui, sans-serif",
  size: { cap: 11, foot: 12, sub: 13, body: 14, t3: 16, t2: 20, t1: 26, hero: 40 },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700, display: 700 },
} as const;

export const WexRadii = { xs: 5, s: 7, m: 9, l: 12, window: 12, pill: 999 } as const;

export const WexLayout = {
  sideWidth: 224,
  windowMax: 1480,
  rowNav: 34,
  rowLib: 46,
  control: 34,
  controlBig: 40,
  gutter: 24,
} as const;

export const WexMotion = {
  ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  spring: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  ms: {
    micro: 150,
    short: 190,
    indicator: 220,
    page: 220,
    pageOut: 140,
    pair: 260,
    swap: 180,
    started: 500,
    stagger: 30,
    countUp: 700,
    toast: 2600,
  },
  pressScale: 0.98,
  hoverLift: -1,
} as const;

export type WexDuration = keyof typeof WexMotion.ms;

/** True when motion is reduced as theme resolved it (app switch over system, see theme.svelte.ts). */
export function motionReduced(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
}

/** A duration in ms, or 0 when motion is reduced (for JS-driven animation). */
export function duration(name: WexDuration): number {
  return motionReduced() ? 0 : WexMotion.ms[name];
}
