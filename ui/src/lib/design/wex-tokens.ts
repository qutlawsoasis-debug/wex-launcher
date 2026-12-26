/**
 * Wex design tokens for code (the CSS source of truth is wex.css).
 * Pure monochrome minimalist system (Vercel / Linear inspired).
 */

export const WexColors = {
  light: {
    blue: '#09090b',
    blueHi: '#27272a',
    blueText: '#09090b',
    blueInk: '#fafafa',
    green: '#16a34a',
    red: '#dc2626',
    orange: '#d97706',
    label: '#09090b',
    base: '#fafafa',
    card: '#ffffff',
    cover1211: '#18181b',
    cover1201: '#18181b',
  },
  dark: {
    blue: '#fafafa',
    blueHi: '#e4e4e7',
    blueText: '#fafafa',
    blueInk: '#09090b',
    green: '#22c55e',
    red: '#dc2626',
    orange: '#f59e0b',
    label: '#fafafa',
    base: '#09090b',
    card: '#111114',
    cover1211: '#111114',
    cover1201: '#111114',
  },
} as const;

export const WexType = {
  family: "'Onest Variable', 'Onest', -apple-system, 'Segoe UI', system-ui, sans-serif",
  size: { cap: 11, foot: 12, sub: 13, body: 14, t3: 16, t2: 20, t1: 26, hero: 36 },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700, display: 700 },
} as const;

export const WexRadii = { xs: 5, s: 7, m: 9, l: 10, window: 12, pill: 999 } as const;

export const WexLayout = {
  sideWidth: 224,
  windowMax: 1480,
  rowNav: 34,
  rowLib: 46,
  control: 34,
  controlBig: 42,
  gutter: 32,
} as const;

export const WexMotion = {
  ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  spring: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  ms: {
    micro: 140,
    short: 180,
    indicator: 200,
    page: 200,
    pageOut: 130,
    pair: 240,
    swap: 170,
    started: 450,
    stagger: 25,
    countUp: 700,
    toast: 2600,
  },
  pressScale: 0.98,
  hoverLift: 0,
} as const;

export type WexDuration = keyof typeof WexMotion.ms;

export function motionReduced(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
}

export function duration(name: WexDuration): number {
  return motionReduced() ? 0 : WexMotion.ms[name];
}
