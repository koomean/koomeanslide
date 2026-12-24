import type { Easing, EasingName } from '../model/types';

type Fn = (t: number) => number;

const BACK = 1.70158;
const BACK_IO = BACK * 1.525;
const TAU = Math.PI * 2;

/** The CSS cubic-bezier curve: finds the curve parameter for x = t, then returns y. */
export function bezierEase(x1: number, y1: number, x2: number, y2: number, t: number): number {
  const ax = 1 - 3 * x2 + 3 * x1, bx = 3 * x2 - 6 * x1, cx = 3 * x1;
  const ay = 1 - 3 * y2 + 3 * y1, by = 3 * y2 - 6 * y1, cy = 3 * y1;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const err = ((ax * u + bx) * u + cx) * u - t;
    if (Math.abs(err) < 1e-6) return ((ay * u + by) * u + cy) * u;
    const slope = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(slope) < 1e-6) break;
    u -= err / slope;
  }
  // Newton stalls on flat curves; halving always works because x grows with u.
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    u = (lo + hi) / 2;
    if (((ax * u + bx) * u + cx) * u < t) lo = u; else hi = u;
  }
  return ((ay * u + by) * u + cy) * u;
}

/** A damped spring that settles inside the duration. bounce 0 never overshoots, 1 rings about five times. */
function spring(bounce: number, t: number): number {
  const zeta = 1 - 0.8 * Math.min(1, Math.max(0, bounce));
  const omega = 6.4 / zeta;
  const at = (s: number): number => {
    if (zeta > 0.999) return 1 - Math.exp(-omega * s) * (1 + omega * s);
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * s) * (Math.cos(wd * s) + ((zeta * omega) / wd) * Math.sin(wd * s));
  };
  // Spread the small remainder over the run so the spring lands exactly on 1.
  return at(t) + (1 - at(1)) * t * t;
}

const bounceOut: Fn = t => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) { const u = t - 1.5 / d; return n * u * u + 0.75; }
  if (t < 2.5 / d) { const u = t - 2.25 / d; return n * u * u + 0.9375; }
  const u = t - 2.625 / d;
  return n * u * u + 0.984375;
};

const power = (n: number): [Fn, Fn, Fn] => [
  t => t ** n,
  t => 1 - (1 - t) ** n,
  t => (t < 0.5 ? (2 * t) ** n / 2 : 1 - (2 - 2 * t) ** n / 2),
];
const [quadIn, quadOut, quadInOut] = power(2);
const [cubicIn, cubicOut, cubicInOut] = power(3);

const NAMED: Record<EasingName, Fn> = {
  linear: t => t,
  ease: t => bezierEase(0.25, 0.1, 0.25, 1, t),
  easeIn: t => bezierEase(0.42, 0, 1, 1, t),
  easeOut: t => bezierEase(0, 0, 0.58, 1, t),
  easeInOut: t => bezierEase(0.42, 0, 0.58, 1, t),
  quadIn, quadOut, quadInOut, cubicIn, cubicOut, cubicInOut,
  expoIn: t => 2 ** (10 * t - 10),
  expoOut: t => 1 - 2 ** (-10 * t),
  expoInOut: t => (t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (10 - 20 * t)) / 2),
  sineIn: t => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: t => Math.sin((t * Math.PI) / 2),
  sineInOut: t => (1 - Math.cos(Math.PI * t)) / 2,
  backIn: t => t * t * ((BACK + 1) * t - BACK),
  backOut: t => { const u = t - 1; return 1 + u * u * ((BACK + 1) * u + BACK); },
  backInOut: t => {
    if (t < 0.5) { const u = 2 * t; return (u * u * ((BACK_IO + 1) * u - BACK_IO)) / 2; }
    const u = 2 * t - 2;
    return (u * u * ((BACK_IO + 1) * u + BACK_IO) + 2) / 2;
  },
  elasticIn: t => -(2 ** (10 * t - 10)) * Math.sin(((10 * t - 10.75) * TAU) / 3),
  elasticOut: t => 2 ** (-10 * t) * Math.sin(((10 * t - 0.75) * TAU) / 3) + 1,
  elasticInOut: t => {
    const wave = Math.sin(((20 * t - 11.125) * TAU) / 4.5);
    return t < 0.5 ? -(2 ** (20 * t - 10) * wave) / 2 : (2 ** (10 - 20 * t) * wave) / 2 + 1;
  },
  bounceIn: t => 1 - bounceOut(1 - t),
  bounceOut,
  bounceInOut: t => (t < 0.5 ? (1 - bounceOut(1 - 2 * t)) / 2 : (1 + bounceOut(2 * t - 1)) / 2),
};

export const EASING_NAMES = Object.keys(NAMED) as EasingName[];

/** Eased progress for t in 0..1. t is clamped, ends are exactly 0 and 1, and the middle may overshoot. */
export function ease(easing: Easing, t: number): number {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  if (typeof easing === 'string') return (NAMED[easing] ?? NAMED.linear)(t);
  if (easing.type === 'bezier') {
    const [x1, y1, x2, y2] = easing.p;
    return bezierEase(Math.min(1, Math.max(0, x1)), y1, Math.min(1, Math.max(0, x2)), y2, t);
  }
  if (easing.type === 'steps') {
    const count = Math.max(1, Math.round(easing.count));
    return Math.floor(t * count + 1e-9) / count;
  }
  return spring(easing.bounce, t);
}
