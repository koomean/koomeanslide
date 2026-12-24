import type { PathNode, Pt, Rect, SubPath } from '../model/types';

/** Short number for path data: at most three decimals, never an exponent, NaN or -0. */
export function num(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? '0' : String(r);
}

/* ---------------------------------------------------------------- writing */

export function toPathData(subpaths: SubPath[], sx = 1, sy = 1): string {
  const pt = (p: Pt) => `${num(p.x * sx)} ${num(p.y * sy)}`;
  let d = '';
  for (const { nodes, closed } of subpaths) {
    if (!nodes.length) continue;
    d += `M${pt(nodes[0])}`;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i];
      d += a.hout || b.hin ? `C${pt(a.hout ?? a)} ${pt(b.hin ?? b)} ${pt(b)}` : `L${pt(b)}`;
    }
    if (closed) {
      const a = nodes[nodes.length - 1], b = nodes[0];
      if (nodes.length > 1 && (a.hout || b.hin)) d += `C${pt(a.hout ?? a)} ${pt(b.hin ?? b)} ${pt(b)}`;
      d += 'Z';
    }
  }
  return d;
}

/* ---------------------------------------------------------------- reading */

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SEPARATOR = /[\s,]*/y;
const ARITY: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

class Reader {
  pos = 0;
  constructor(private readonly src: string) {}

  private skip() {
    SEPARATOR.lastIndex = this.pos;
    SEPARATOR.exec(this.src);
    this.pos = SEPARATOR.lastIndex;
  }

  command(): string | null {
    this.skip();
    const c = this.src[this.pos];
    if (c === undefined || !(c.toLowerCase() in ARITY)) return null;
    this.pos++;
    return c;
  }

  number(): number | null {
    this.skip();
    NUMBER.lastIndex = this.pos;
    const m = NUMBER.exec(this.src);
    if (!m) return null;
    this.pos = NUMBER.lastIndex;
    const v = Number(m[0]);
    return Number.isFinite(v) ? v : null;
  }

  /** Arc flags may be written without separators, as in "a1 1 0 01 5 5". */
  flag(): number | null {
    this.skip();
    const c = this.src[this.pos];
    if (c !== '0' && c !== '1') return null;
    this.pos++;
    return c === '1' ? 1 : 0;
  }

  args(cmd: string): number[] | null {
    const out: number[] = [];
    for (let i = 0; i < ARITY[cmd]; i++) {
      const v = cmd === 'a' && (i === 3 || i === 4) ? this.flag() : this.number();
      if (v === null) return null;
      out.push(v);
    }
    return out;
  }
}

/** SVG arc to cubic segments, each [c1, c2, end]. Follows the SVG implementation notes, F.6.5 and F.6.6. */
export function arcToCubics(from: Pt, rx: number, ry: number, xRotation: number, large: boolean, sweep: boolean, to: Pt): [Pt, Pt, Pt][] {
  if (from.x === to.x && from.y === to.y) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (rx < 1e-9 || ry < 1e-9) return [[from, to, to]];
  const phi = (xRotation * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const grow = Math.sqrt((x1 / rx) ** 2 + (y1 / ry) ** 2);
  if (grow > 1) { rx *= grow; ry *= grow; }
  const below = (rx * y1) ** 2 + (ry * x1) ** 2;
  const f = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 - below) / below);
  const cxr = (f * rx * y1) / ry, cyr = (-f * ry * x1) / rx;
  const cx = cos * cxr - sin * cyr + (from.x + to.x) / 2, cy = sin * cxr + cos * cyr + (from.y + to.y) / 2;
  const start = Math.atan2((y1 - cyr) / ry, (x1 - cxr) / rx);
  let delta = Math.atan2((-y1 - cyr) / ry, (-x1 - cxr) / rx) - start;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-6));
  const step = delta / count, k = (4 / 3) * Math.tan(step / 4);
  const map = (u: number, v: number): Pt => ({ x: cos * rx * u - sin * ry * v + cx, y: sin * rx * u + cos * ry * v + cy });
  return Array.from({ length: count }, (_, i): [Pt, Pt, Pt] => {
    const a = start + i * step, b = a + step;
    return [
      map(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)),
      map(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)),
      i === count - 1 ? { x: to.x, y: to.y } : map(Math.cos(b), Math.sin(b)),
    ];
  });
}

const near = (a: Pt, b: Pt, eps = 1e-6) => Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;

function markSmooth(node: PathNode) {
  if (!node.hin || !node.hout) return;
  const ax = node.x - node.hin.x, ay = node.y - node.hin.y, bx = node.hout.x - node.x, by = node.hout.y - node.y;
  const len = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (len > 1e-9 && (ax * bx + ay * by) / len > 0.9998) node.smooth = true;
}

/**
 * Reads the full SVG path grammar. Quadratics and arcs become cubics. Like a browser, it stops at the first error
 * and keeps what came before.
 */
export function parsePathData(d: string): SubPath[] {
  const reader = new Reader(d);
  const out: SubPath[] = [];
  let sub: SubPath | null = null;
  let cur: Pt = { x: 0, y: 0 }, start: Pt = { x: 0, y: 0 };
  let ctrl: Pt | null = null, last = '';

  const open = (): SubPath => {
    if (!sub) { sub = { closed: false, nodes: [{ x: cur.x, y: cur.y }] }; out.push(sub); }
    return sub;
  };
  const lineTo = (x: number, y: number) => { open().nodes.push({ x, y }); cur = { x, y }; };
  const curveTo = (c1: Pt, c2: Pt, p: Pt) => {
    const nodes = open().nodes, prev = nodes[nodes.length - 1];
    if (!near(c1, prev)) prev.hout = { x: c1.x, y: c1.y };
    nodes.push(near(c2, p) ? { x: p.x, y: p.y } : { x: p.x, y: p.y, hin: { x: c2.x, y: c2.y } });
    cur = { x: p.x, y: p.y };
  };
  const close = () => {
    if (sub) {
      const { nodes } = sub;
      if (nodes.length > 2 && near(nodes[0], nodes[nodes.length - 1])) {
        const end = nodes.pop()!;
        if (end.hin) nodes[0].hin = end.hin;
      }
      sub.closed = true;
    }
    sub = null;
    cur = { x: start.x, y: start.y };
  };

  let command = reader.command();
  if (command?.toLowerCase() !== 'm') return [];
  while (command) {
    let op = command.toLowerCase();
    const rel = command !== command.toUpperCase();
    if (op === 'z') {
      close(); ctrl = null; last = op;
      command = reader.command();
      continue;
    }
    let args = reader.args(op);
    if (!args) break;
    while (args) {
      const ox = rel ? cur.x : 0, oy = rel ? cur.y : 0;
      const p = (i: number): Pt => ({ x: args![i] + ox, y: args![i + 1] + oy });
      const reflect = (kind: string): Pt => (ctrl && kind.includes(last) ? { x: 2 * cur.x - ctrl.x, y: 2 * cur.y - ctrl.y } : cur);
      const quad = (c: Pt, e: Pt) => {
        const a = cur;
        curveTo({ x: a.x + (2 / 3) * (c.x - a.x), y: a.y + (2 / 3) * (c.y - a.y) }, { x: e.x + (2 / 3) * (c.x - e.x), y: e.y + (2 / 3) * (c.y - e.y) }, e);
        ctrl = c;
      };
      if (op === 'm') { cur = p(0); start = cur; sub = null; ctrl = null; open(); }
      else if (op === 'l') { const e = p(0); lineTo(e.x, e.y); ctrl = null; }
      else if (op === 'h') { lineTo(args[0] + ox, cur.y); ctrl = null; }
      else if (op === 'v') { lineTo(cur.x, args[0] + oy); ctrl = null; }
      else if (op === 'c') { const c2 = p(2); curveTo(p(0), c2, p(4)); ctrl = c2; }
      else if (op === 's') { const c1 = reflect('cs'), c2 = p(0); curveTo(c1, c2, p(2)); ctrl = c2; }
      else if (op === 'q') quad(p(0), p(2));
      else if (op === 't') quad(reflect('qt'), p(0));
      else {
        for (const [c1, c2, e] of arcToCubics(cur, args[0], args[1], args[2], args[3] === 1, args[4] === 1, p(5))) curveTo(c1, c2, e);
        ctrl = null;
      }
      last = op;
      if (op === 'm') op = 'l';
      args = reader.args(op);
    }
    command = reader.command();
  }
  const kept = out.filter(s => s.closed || s.nodes.length > 1);
  for (const s of kept) s.nodes.forEach(markSmooth);
  return kept;
}

/* -------------------------------------------------------------- measuring */

export interface Cubic { p0: Pt; p1: Pt; p2: Pt; p3: Pt; line: boolean }

export function segmentsOf(sub: SubPath): Cubic[] {
  const { nodes, closed } = sub, out: Cubic[] = [];
  const count = closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < count; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    out.push({ p0: a, p1: a.hout ?? a, p2: b.hin ?? b, p3: b, line: !a.hout && !b.hin });
  }
  return out;
}

export function cubicAt(c: Cubic, t: number): Pt {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return { x: a * c.p0.x + b * c.p1.x + d * c.p2.x + e * c.p3.x, y: a * c.p0.y + b * c.p1.y + d * c.p2.y + e * c.p3.y };
}

function speed(c: Cubic, t: number): number {
  const u = 1 - t, a = 3 * u * u, b = 6 * u * t, d = 3 * t * t;
  return Math.hypot(
    a * (c.p1.x - c.p0.x) + b * (c.p2.x - c.p1.x) + d * (c.p3.x - c.p2.x),
    a * (c.p1.y - c.p0.y) + b * (c.p2.y - c.p1.y) + d * (c.p3.y - c.p2.y),
  );
}

// Eight-point Gauss-Legendre, applied to pieces of the segment so sharp bends stay accurate.
const GAUSS = [[0.1834346424956498, 0.362683783378362], [0.525532409916329, 0.3137066458778873], [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763]];
export function cubicLength(c: Cubic, to = 1): number {
  if (c.line) return Math.hypot(c.p3.x - c.p0.x, c.p3.y - c.p0.y) * to;
  const pieces = 4, h = to / pieces / 2;
  let sum = 0;
  for (let i = 0; i < pieces; i++) {
    const mid = (2 * i + 1) * h;
    for (const [x, w] of GAUSS) sum += w * (speed(c, mid + h * x) + speed(c, mid - h * x));
  }
  return sum * h;
}

function paramAt(c: Cubic, length: number, total: number): number {
  if (length <= 0) return 0;
  if (length >= total) return 1;
  if (c.line) return length / total;
  let lo = 0, hi = 1, t = length / total;
  for (let i = 0; i < 24; i++) {
    const off = cubicLength(c, t) - length;
    if (Math.abs(off) < 1e-5) break;
    if (off > 0) hi = t; else lo = t;
    const next = t - off / (speed(c, t) || 1e-9);
    t = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  return t;
}

export const subPathLength = (sub: SubPath): number => segmentsOf(sub).reduce((n, c) => n + cubicLength(c), 0);
export const outlineLength = (subpaths: SubPath[]): number => subpaths.reduce((n, s) => n + subPathLength(s), 0);

export function splitCubic(c: Cubic, t: number): [Cubic, Cubic] {
  const mix = (a: Pt, b: Pt): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  if (c.line) {
    const m = mix(c.p0, c.p3);
    return [{ p0: c.p0, p1: c.p0, p2: m, p3: m, line: true }, { p0: m, p1: m, p2: c.p3, p3: c.p3, line: true }];
  }
  const ab = mix(c.p0, c.p1), bc = mix(c.p1, c.p2), cd = mix(c.p2, c.p3), abc = mix(ab, bc), bcd = mix(bc, cd), m = mix(abc, bcd);
  return [{ p0: c.p0, p1: ab, p2: abc, p3: m, line: false }, { p0: m, p1: bcd, p2: cd, p3: c.p3, line: false }];
}

function fromSegments(segments: Cubic[]): SubPath {
  const nodes: PathNode[] = [];
  const pt = (p: Pt): Pt => ({ x: p.x, y: p.y });
  segments.forEach((c, i) => {
    if (i === 0) nodes.push(pt(c.p0));
    if (!c.line) nodes[nodes.length - 1].hout = pt(c.p1);
    nodes.push(c.line ? pt(c.p3) : { ...pt(c.p3), hin: pt(c.p2) });
  });
  return { closed: false, nodes };
}

/** The open piece between two arc lengths. On a closed outline `to` may run past the end and wraps around. */
export function slicePath(sub: SubPath, from: number, to: number): SubPath {
  const segments = segmentsOf(sub), lengths = segments.map(c => cubicLength(c));
  const total = lengths.reduce((a, b) => a + b, 0);
  const picked: Cubic[] = [];
  const laps = sub.closed && total > 0 ? [0, 1] : [0];
  for (const lap of laps) {
    let at = lap * total;
    segments.forEach((c, i) => {
      const a = Math.max(from, at) - at, b = Math.min(to, at + lengths[i]) - at;
      at += lengths[i];
      if (b - a <= 1e-6) return;
      const t0 = paramAt(c, a, lengths[i]), t1 = paramAt(c, b, lengths[i]);
      let piece = c;
      if (t1 < 1) piece = splitCubic(piece, t1)[0];
      if (t0 > 0) piece = splitCubic(piece, t0 / t1)[1];
      picked.push(piece);
    });
  }
  return picked.length ? fromSegments(picked) : { closed: false, nodes: sub.nodes.slice(0, 1).map(n => ({ x: n.x, y: n.y })) };
}

/** Arc length of the outline point nearest to p, close enough for placing a bubble's tail. */
export function lengthNear(sub: SubPath, p: Pt): number {
  let best = Infinity, where = 0, at = 0;
  for (const c of segmentsOf(sub)) {
    const len = cubicLength(c);
    for (let i = 0; i <= 48; i++) {
      const q = cubicAt(c, i / 48), dist = Math.hypot(q.x - p.x, q.y - p.y);
      if (dist < best) { best = dist; where = at + cubicLength(c, i / 48); }
    }
    at += len;
  }
  return where;
}

/** Exact bounds, including the bulge of curves. */
export function pathBounds(subpaths: SubPath[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (p: Pt) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
  for (const sub of subpaths) {
    sub.nodes.forEach(add);
    for (const c of segmentsOf(sub)) {
      if (c.line) continue;
      for (const axis of ['x', 'y'] as const) {
        const a = -c.p0[axis] + 3 * c.p1[axis] - 3 * c.p2[axis] + c.p3[axis];
        const b = 2 * (c.p0[axis] - 2 * c.p1[axis] + c.p2[axis]), k = c.p1[axis] - c.p0[axis];
        const roots = Math.abs(a) < 1e-9 ? [-k / b] : [(-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a), (-b - Math.sqrt(b * b - 4 * a * k)) / (2 * a)];
        for (const t of roots) if (t > 0 && t < 1) add(cubicAt(c, t));
      }
    }
  }
  return x0 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Remembers a value per path string. Outlines are measured on every draw but rarely change. */
function perPath<T>(compute: (d: string) => T): (d: string) => T {
  const seen = new Map<string, T>();
  return d => {
    let v = seen.get(d);
    if (v === undefined) {
      if (seen.size > 500) seen.clear();
      seen.set(d, v = compute(d));
    }
    return v;
  };
}
export const pathBoundsOf = perPath(d => pathBounds(parsePathData(d)));
export const outlineLengthOf = perPath(d => {
  const subpaths = parsePathData(d);
  return { length: outlineLength(subpaths), closed: subpaths.length === 1 && subpaths[0].closed };
});
