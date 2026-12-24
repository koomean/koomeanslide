import type { Geometry, Pt, SubPath } from '../../model/types';
import { PathBuilder } from '../pathBuilder';
import { attr, bool, child, children, local, num } from './xml';

/* Custom geometry: guide formulas and path commands of DrawingML. */

const FULL = 21_600_000;
const rad = (a: number) => (a / FULL) * 2 * Math.PI;
const turn = (r: number) => (r / (2 * Math.PI)) * FULL;

export type Guides = Map<string, number>;

/** The names every formula may use, for a shape of w x h. */
export function baseGuides(w: number, h: number): Guides {
  const ss = Math.min(w, h), ls = Math.max(w, h);
  const g: Guides = new Map(Object.entries({
    w, h, l: 0, t: 0, r: w, b: h, hc: w / 2, vc: h / 2, ss, ls,
    cd2: FULL / 2, cd4: FULL / 4, cd8: FULL / 8, '3cd4': (FULL * 3) / 4, '3cd8': (FULL * 3) / 8, '5cd8': (FULL * 5) / 8, '7cd8': (FULL * 7) / 8,
  }));
  for (const n of [2, 3, 4, 5, 6, 8, 10, 12, 16, 32]) { g.set(`wd${n}`, w / n); g.set(`hd${n}`, h / n); g.set(`ssd${n}`, ss / n); }
  return g;
}

const value = (g: Guides, token: string | undefined): number => {
  if (token === undefined) return 0;
  const known = g.get(token);
  if (known !== undefined) return known;
  const n = Number(token);
  return Number.isFinite(n) ? n : 0;
};

export function evaluate(formula: string, g: Guides): number {
  const [op, ...args] = formula.trim().split(/\s+/);
  const [x, y, z] = args.map(a => value(g, a));
  const safe = (v: number) => (Number.isFinite(v) ? v : 0);
  switch (op) {
    case 'val': return safe(x);
    case '*/': return safe((x * y) / z);
    case '+-': return safe(x + y - z);
    case '+/': return safe((x + y) / z);
    case '?:': return safe(x > 0 ? y : z);
    case 'abs': return Math.abs(safe(x));
    case 'at2': return safe(turn(Math.atan2(y, x)));
    case 'cat2': return safe(x * Math.cos(Math.atan2(z, y)));
    case 'sat2': return safe(x * Math.sin(Math.atan2(z, y)));
    case 'cos': return safe(x * Math.cos(rad(y)));
    case 'sin': return safe(x * Math.sin(rad(y)));
    case 'tan': return safe(x * Math.tan(rad(y)));
    case 'max': return Math.max(safe(x), safe(y));
    case 'min': return Math.min(safe(x), safe(y));
    case 'mod': return safe(Math.hypot(x, y, z));
    case 'pin': return safe(y < x ? x : y > z ? z : y);
    case 'sqrt': return safe(Math.sqrt(Math.max(0, x)));
    default: return 0;
  }
}

function readGuides(g: Guides, list: Element | undefined): void {
  for (const gd of children(list, 'gd').slice(0, 2000)) {
    const name = attr(gd, 'name');
    if (name) g.set(name, evaluate(attr(gd, 'fmla') ?? '', g));
  }
}

/**
 * Elliptical arc from the current point. DrawingML angles are the ones seen from the centre, so on an
 * ellipse they are converted to the curve's own parameter first.
 */
export function arcFrom(p: Pt, wR: number, hR: number, start: number, sweep: number): { c1: Pt; c2: Pt; to: Pt }[] {
  if (!wR || !hR || !sweep) return [];
  const swing = Math.max(-FULL, Math.min(FULL, sweep));
  const param = (angle: number) => {
    const a = rad(angle);
    const t = Math.atan2(Math.abs(wR) * Math.sin(a), Math.abs(hR) * Math.cos(a));
    // Keep the same turn as the original angle, so long sweeps do not collapse.
    return t + Math.round((a - t) / (2 * Math.PI)) * 2 * Math.PI;
  };
  const t0 = param(start), t1 = Math.abs(swing) === FULL ? t0 + Math.sign(swing) * 2 * Math.PI : param(start + swing);
  const cx = p.x - wR * Math.cos(t0), cy = p.y - hR * Math.sin(t0);
  const n = Math.max(1, Math.ceil(Math.abs(t1 - t0) / (Math.PI / 2) - 1e-6)), step = (t1 - t0) / n, k = (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: n }, (_, i) => {
    const a = t0 + i * step, b = a + step;
    const at = (c: number, s: number): Pt => ({ x: cx + wR * c, y: cy + hR * s });
    return {
      c1: at(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)),
      c2: at(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)),
      to: at(Math.cos(b), Math.sin(b)),
    };
  });
}

const MAX_NODES = 18_000;

export interface CustomShape { geom: Geometry; filled: boolean; stroked: boolean }

/** @param w,h size of the shape in EMU, which is also the space of its guide formulas */
export function readCustomGeometry(el: Element, w: number, h: number): CustomShape | null {
  const g = baseGuides(w, h);
  readGuides(g, child(el, 'avLst'));
  readGuides(g, child(el, 'gdLst'));
  const vw = Math.max(1, w), vh = Math.max(1, h);
  const subpaths: SubPath[] = [];
  let filled = false, stroked = false, count = 0;
  for (const p of children(child(el, 'pathLst'), 'path')) {
    const sx = vw / (num(p, 'w') || vw), sy = vh / (num(p, 'h') || vh);
    const builder = new PathBuilder();
    const point = (pt: Element | undefined): Pt => ({ x: value(g, attr(pt, 'x')) * sx, y: value(g, attr(pt, 'y')) * sy });
    if (attr(p, 'fill') !== 'none') filled = true;
    if (bool(p, 'stroke') !== false) stroked = true;
    for (const c of children(p)) {
      if (++count > MAX_NODES) return null;
      const pts = children(c, 'pt').map(point);
      switch (local(c)) {
        case 'moveTo': if (pts[0]) builder.move(pts[0]); break;
        case 'lnTo': if (pts[0]) builder.line(pts[0]); break;
        case 'cubicBezTo': if (pts[2]) builder.curve(pts[0], pts[1], pts[2]); break;
        case 'quadBezTo': if (pts[1]) builder.quad(pts[0], pts[1]); break;
        case 'arcTo': {
          const v = (k: string) => value(g, attr(c, k));
          // Angles belong to the path's own coordinates, so the arc is made there and stretched afterwards.
          const out = (q: Pt): Pt => ({ x: q.x * sx, y: q.y * sy }), from = { x: builder.point.x / sx, y: builder.point.y / sy };
          for (const s of arcFrom(from, v('wR'), v('hR'), v('stAng'), v('swAng'))) builder.curve(out(s.c1), out(s.c2), out(s.to));
          break;
        }
        case 'close': builder.close(); break;
      }
    }
    subpaths.push(...builder.result());
  }
  if (!subpaths.length || subpaths.some(s => s.nodes.some(n => !Number.isFinite(n.x) || !Number.isFinite(n.y)))) return null;
  return { geom: { kind: 'path', vw, vh, subpaths }, filled, stroked };
}
