/** The yellow handles of preset shapes: where each one sits and which adjustments a drag gives. All in the shape's own box. */
import type { Pt } from '../../model/types';
import { SHAPES, shapeAdjust, presetPath } from '../../render/shapes';
import { parsePathData } from '../../render/pathdata';
import { onEllipse, sweepOf } from '../../render/shapes/build';

type Adj = Record<string, number>;
interface Rule {
  at(w: number, h: number, a: Adj): Pt;
  /** adjustment values for a handle dragged to p; `from` holds the values at the start of the drag */
  set(p: Pt, w: number, h: number, a: Adj): Adj;
  /** the value is an angle, which wraps instead of stopping */
  angle?: boolean;
}

const side = (w: number, h: number) => Math.max(1e-6, Math.min(w, h));
const edgeX = (key: string, from: (w: number, h: number) => number = side): Rule =>
  ({ at: (w, h, a) => ({ x: a[key] * from(w, h), y: 0 }), set: (p, w, h) => ({ [key]: p.x / from(w, h) }) });
const width = (w: number) => Math.max(1e-6, w);

const angleRule = (key: string): Rule => ({
  angle: true,
  at: (w, h, a) => { const [x, y] = onEllipse(w, h, a[key]); return { x, y }; },
  set: (p, w, h) => ({ [key]: ((Math.atan2(p.y - h / 2, p.x - w / 2) * 180) / Math.PI + 360) % 360 }),
});

const tip: Rule = { at: (w, h, a) => ({ x: w * a.tipX, y: h * a.tipY }), set: (p, w, h) => ({ tipX: p.x / width(w), tipY: p.y / width(h) }) };

/** Handles of a right-pointing arrow in a box of l along the arrow by c across it. */
type Turn = (p: Pt, w: number, h: number) => Pt;
interface Way { turn: Turn; back: Turn; swap: boolean }
const RIGHT: Way = { turn: p => p, back: p => p, swap: false };
const LEFT: Way = { turn: (p, w) => ({ x: w - p.x, y: p.y }), back: (p, w) => ({ x: w - p.x, y: p.y }), swap: false };
const DOWN: Way = { turn: p => ({ x: p.y, y: p.x }), back: p => ({ x: p.y, y: p.x }), swap: true };
const UP: Way = { turn: (p, _w, h) => ({ x: p.y, y: h - p.x }), back: (p, _w, h) => ({ x: h - p.y, y: p.x }), swap: true };

function arrow({ turn, back, swap }: Way, double = false): Rule[] {
  const size = (w: number, h: number): [number, number] => (swap ? [h, w] : [w, h]);
  return [
    {
      at: (w, h, a) => { const [l] = size(w, h), head = Math.min(a.head * side(w, h), double ? l / 2 : l); return turn({ x: l - head, y: 0 }, w, h); },
      set: (p, w, h) => { const [l] = size(w, h); return { head: (l - back(p, w, h).x) / side(w, h) }; },
    },
    {
      at: (w, h, a) => { const [l, c] = size(w, h); return turn({ x: double ? l / 2 : 0, y: (c * (1 - a.shaft)) / 2 }, w, h); },
      set: (p, w, h) => { const [, c] = size(w, h); return { shaft: 1 - (2 * back(p, w, h).y) / Math.max(1e-6, c) }; },
    },
  ];
}

const point: Rule = { at: (w, h, a) => ({ x: w - Math.min(a.point * side(w, h), w), y: 0 }), set: (p, w, h) => ({ point: (w - p.x) / side(w, h) }) };

/** First inner corner of a star, moved along its ray from the middle. */
const inner = (preset: string): Rule => {
  const nodes = (w: number, h: number, a: Adj) => parsePathData(presetPath(preset, w, h, a))[0].nodes;
  const middle = (n: Pt[]): Pt => {
    const outer = n.filter((_, i) => i % 2 === 0);
    return { x: outer.reduce((s, p) => s + p.x, 0) / outer.length, y: outer.reduce((s, p) => s + p.y, 0) / outer.length };
  };
  return {
    at: (w, h, a) => { const n = nodes(w, h, a)[1]; return { x: n.x, y: n.y }; },
    set: (p, w, h, a) => {
      const n = nodes(w, h, a), c = middle(n), v = { x: n[1].x - c.x, y: n[1].y - c.y }, len = v.x * v.x + v.y * v.y;
      return { inner: len > 1e-6 ? (a.inner * ((p.x - c.x) * v.x + (p.y - c.y) * v.y)) / len : a.inner };
    },
  };
};

const bandWidth: Rule = {
  at: (w, h, a) => {
    const t = Math.min(a.thickness * side(w, h), side(w, h) / 2), [x, y] = onEllipse(w, h, a.start + sweepOf(a.start, a.end) / 2, w / 2 - t, h / 2 - t);
    return { x, y };
  },
  set: (p, w, h) => {
    const k = Math.hypot((p.x - w / 2) / (w / 2), (p.y - h / 2) / (h / 2)), reach = Math.hypot(p.x - w / 2, p.y - h / 2);
    return { thickness: (k > 1e-6 ? reach / k - reach : side(w, h) / 2) / side(w, h) };
  },
};

const RULES: Record<string, Rule[]> = {
  roundRect: [edgeX('r')], roundTop: [edgeX('r')], snipRect: [edgeX('s')], frame: [{ at: (w, h, a) => ({ x: a.thickness * side(w, h), y: h / 2 }), set: (p, w, h) => ({ thickness: p.x / side(w, h) }) }],
  triangle: [edgeX('apex', width)], parallelogram: [edgeX('slant', width)], trapezoid: [edgeX('inset', width)], diagStripe: [edgeX('x', width)], cube: [edgeX('depth')],
  plus: [{ at: (w, h, a) => ({ x: (w - a.thickness * side(w, h)) / 2, y: 0 }), set: (p, w, h) => ({ thickness: (w - 2 * p.x) / side(w, h) }) }],
  donut: [{ at: (w, h, a) => ({ x: ((1 - a.hole) / 2) * side(w, h), y: h / 2 }), set: (p, w, h) => ({ hole: 1 - (2 * p.x) / side(w, h) }) }],
  can: [{ at: (w, h, a) => ({ x: w / 2, y: a.depth * side(w, h) }), set: (p, w, h) => ({ depth: p.y / side(w, h) }) }],
  lShape: [edgeX('x', width), { at: (w, h, a) => ({ x: w, y: h * (1 - a.y) }), set: (p, _w, h) => ({ y: 1 - p.y / width(h) }) }],
  pie: [angleRule('start'), angleRule('end')], chord: [angleRule('start'), angleRule('end')], arcBand: [angleRule('start'), angleRule('end'), bandWidth],
  star: [inner('star')], burst: [inner('burst')],
  arrowRight: arrow(RIGHT), arrowLeft: arrow(LEFT), arrowUp: arrow(UP), arrowDown: arrow(DOWN), arrowNotched: arrow(RIGHT),
  arrowLeftRight: arrow(RIGHT, true), arrowUpDown: arrow(DOWN, true),
  chevron: [point], pentagonArrow: [point],
  bubbleRect: [tip], bubbleRound: [tip, edgeX('r')], bubbleEllipse: [tip], bubbleCloud: [tip],
};

/** Handle positions of a preset, in the order dragAdjust expects. */
export function adjustPoints(preset: string, w: number, h: number, adj: Adj): Pt[] {
  const a = shapeAdjust(preset, adj);
  return (RULES[preset] ?? []).map(r => r.at(w, h, a));
}

/** All adjustments after handle `index` was dragged to p. `step` rounds angles to 15 degrees. */
export function dragAdjust(preset: string, w: number, h: number, adj: Adj, index: number, p: Pt, step = false): Adj {
  const a = shapeAdjust(preset, adj), rule = RULES[preset]?.[index], defs = SHAPES.find(s => s.id === preset)?.adj;
  if (!rule || !defs) return adj;
  const out = { ...adj };
  for (const [key, raw] of Object.entries(rule.set(p, w, h, a))) {
    const def = defs.find(d => d.key === key);
    if (!def || !Number.isFinite(raw)) continue;
    const v = rule.angle ? (step ? (Math.round(raw / 15) * 15) % 360 : Math.round(raw)) : Math.min(def.max, Math.max(def.min, raw));
    out[key] = Math.round(v * 1000) / 1000;
  }
  return out;
}
