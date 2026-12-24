import type { Geometry, Pt, SubPath } from '../../model/types';
import { parsePathData } from '../../render/pathdata';
import { mapSubpaths } from '../../geometry/cubic';
import { toPathGeometry } from '../../geometry/edit';
import { PathBuilder } from '../pathBuilder';
import { arcFrom } from './custom';
import { attr, child, children } from './xml';

/* PowerPoint's named shapes: to our presets where one matches, otherwise to an outline drawn here. */

type A = (name: string, fallback: number) => number;
type Points = [number, number][];

const preset = (id: string, adj: Record<string, number> = {}): Geometry => ({ kind: 'preset', preset: id, adj });
const drawn = (d: string, w: number, h: number): Geometry => ({ kind: 'path', vw: w, vh: h, subpaths: parsePathData(d) });
const poly = (points: Points): string => `M${points.map(p => p.join(' ')).join('L')}Z`;
const open = (points: Points): string => `M${points.map(p => p.join(' ')).join('L')}`;
const box = (w: number, h: number): string => poly([[0, 0], [w, 0], [w, h], [0, h]]);
const oval = (cx: number, cy: number, rx: number, ry: number, hole = false): string => {
  const s = hole ? 0 : 1;
  return `M${cx} ${cy - ry}A${rx} ${ry} 0 0 ${s} ${cx} ${cy + ry}A${rx} ${ry} 0 0 ${s} ${cx} ${cy - ry}Z`;
};
const frac = (v: number, max = 1) => Math.min(max, Math.max(0, v / 100_000));
const deg = (v: number) => (((v / 60_000) % 360) + 360) % 360;

/** Rectangle whose corners, clockwise from the top left, are square (0), round (>0) or cut (<0). */
function corners(w: number, h: number, size: [number, number, number, number]): string {
  const at: Points = [[0, 0], [w, 0], [w, h], [0, h]];
  const before: Points = [[0, 1], [-1, 0], [0, -1], [1, 0]], after: Points = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  return `${at.map(([x, y], i) => {
    const r = Math.min(Math.abs(size[i]), w / 2, h / 2), cmd = i ? 'L' : 'M';
    if (r < 0.01) return `${cmd}${x} ${y}`;
    const p = `${x + before[i][0] * r} ${y + before[i][1] * r}`, q = `${x + after[i][0] * r} ${y + after[i][1] * r}`;
    return size[i] > 0 ? `${cmd}${p}A${r} ${r} 0 0 1 ${q}` : `${cmd}${p}L${q}`;
  }).join('')}Z`;
}

/** Block arrow pointing right. Used where the head is longer than our preset allows. */
function arrow(l: number, c: number, shaft: number, head: number): Points {
  const x = Math.max(0, l - head), y = (c * (1 - shaft)) / 2;
  return [[0, y], [x, y], [x, 0], [l, c / 2], [x, c], [x, c - y], [0, c - y]];
}

type Turn = 'right' | 'left' | 'up' | 'down';
const turned = (points: Points, turn: Turn, w: number, h: number): Points => points.map(([x, y]) =>
  (turn === 'right' ? [x, y] : turn === 'left' ? [w - x, y] : turn === 'down' ? [y, x] : [y, h - x]) as [number, number]);

function blockArrow(turn: Turn, w: number, h: number, a: A): Geometry {
  const flat = turn === 'right' || turn === 'left';
  const l = flat ? w : h, c = flat ? h : w;
  const shaft = frac(a('adj1', 50_000)), head = Math.max(0, a('adj2', 50_000)) / 100_000;
  const id = { right: 'arrowRight', left: 'arrowLeft', up: 'arrowUp', down: 'arrowDown' }[turn];
  if (head <= 1 && head >= 0.05 && shaft >= 0.05) return preset(id, { head, shaft });
  return drawn(poly(turned(arrow(l, c, shaft, Math.min(l, head * Math.min(w, h))), turn, w, h)), w, h);
}

/** Our curved arrow points down on the right. The other three are that drawing turned or mirrored. */
function curvedArrow(turn: Turn, w: number, h: number): Geometry {
  if (turn === 'down') return preset('arrowCurved');
  const flat = turn === 'up';
  const base = toPathGeometry(preset('arrowCurved'), flat ? w : h, flat ? h : w).subpaths;
  const map = (p: Pt): Pt => (turn === 'up' ? { x: p.x, y: h - p.y } : turn === 'right' ? { x: p.y, y: p.x } : { x: w - p.y, y: p.x });
  return { kind: 'path', vw: w, vh: h, subpaths: mapSubpaths(base, map) };
}

function arcLine(w: number, h: number, a: A): Geometry {
  const start = a('adj1', 16_200_000), end = a('adj2', 0);
  const sweep = ((end - start) % 21_600_000 + 21_600_000) % 21_600_000 || 21_600_000;
  const r = (start / 10_800_000) * Math.PI, t = Math.atan2((w / 2) * Math.sin(r), (h / 2) * Math.cos(r));
  const b = new PathBuilder();
  b.move({ x: w / 2 + (w / 2) * Math.cos(t), y: h / 2 + (h / 2) * Math.sin(t) });
  for (const s of arcFrom(b.point, w / 2, h / 2, start, sweep)) b.curve(s.c1, s.c2, s.to);
  return { kind: 'path', vw: w, vh: h, subpaths: b.result() };
}

/** Curly or square bracket as one open line, on the left side of a box. */
function bracketLine(w: number, h: number, curly: boolean, r: number, middle: number): string {
  if (!curly) return `M${w} 0Q0 0 0 ${r}L0 ${h - r}Q0 ${h} ${w} ${h}`;
  const m = h * middle, q = Math.min(r, m / 2, (h - m) / 2), x = w / 2;
  return `M${w} 0Q${x} 0 ${x} ${q}L${x} ${m - q}Q${x} ${m} 0 ${m}Q${x} ${m} ${x} ${m + q}L${x} ${h - q}Q${x} ${h} ${w} ${h}`;
}
const mirrored = (g: Geometry, w: number): Geometry =>
  (g.kind === 'path' ? { ...g, subpaths: mapSubpaths(g.subpaths, p => ({ x: w - p.x, y: p.y })) } : g);

function lineCallout(name: string, w: number, h: number, a: A): Geometry {
  const n = Number(/(\d)$/.exec(name)?.[1] ?? 1);
  const defaults = [18_750, -8_333, n === 1 ? 112_500 : 18_750, n === 1 ? -38_333 : -16_667, 112_500, n === 2 ? -46_667 : -16_667, 112_963, -8_333];
  const points: Points = [];
  for (let i = 0; i <= n; i++) points.push([(w * a(`adj${i * 2 + 2}`, defaults[i * 2 + 1])) / 100_000, (h * a(`adj${i * 2 + 1}`, defaults[i * 2])) / 100_000]);
  const bar = /accent/i.test(name) ? open([[points[0][0], 0], [points[0][0], h]]) : '';
  return drawn(box(w, h) + open(points) + bar, w, h);
}

/** exact is false when only the general form is kept. */
interface Made { geom: Geometry; exact: boolean }
const exact = (geom: Geometry): Made => ({ geom, exact: true });
const rough = (geom: Geometry): Made => ({ geom, exact: false });

const STARS: Record<string, [points: number, inner: number]> = {
  star4: [4, 12_500], star5: [5, 19_098], star6: [6, 28_868], star7: [7, 34_601], star8: [8, 37_500], star10: [10, 42_533],
  star12: [12, 37_500], star16: [16, 37_500], star24: [24, 37_500], star32: [32, 37_500],
};
const SIDES: Record<string, number> = { pentagon: 5, heptagon: 7, decagon: 10, dodecagon: 12 };
/** Names that match one of our shapes without any adjustment. */
const PLAIN: Record<string, string> = {
  rect: 'rect', flowChartProcess: 'rect', ellipse: 'ellipse', flowChartConnector: 'ellipse', rtTriangle: 'rightTriangle', diamond: 'diamond',
  flowChartDecision: 'diamond', flowChartExtract: 'triangle', teardrop: 'teardrop', heart: 'heart', cloud: 'cloud', lightningBolt: 'lightning',
  smileyFace: 'smile', sun: 'sun', flowChartPredefinedProcess: 'flowPredefined', flowChartDocument: 'flowDocument', flowChartTerminator: 'flowTerminator',
  flowChartManualInput: 'flowManualInput', flowChartDelay: 'flowDelay', flowChartDisplay: 'flowDisplay', flowChartMagneticDisk: 'can',
  irregularSeal1: 'burst', irregularSeal2: 'burst', ribbon2: 'ribbon', ribbon: 'ribbon',
};
const ROUGH: Record<string, string> = {
  ellipseRibbon: 'ribbon', ellipseRibbon2: 'ribbon', leftRightRibbon: 'ribbon', flowChartMultidocument: 'flowDocument', verticalScroll: 'rect', horizontalScroll: 'rect',
  circularArrow: 'arrowCurved', leftCircularArrow: 'arrowCurved', leftRightCircularArrow: 'arrowCurved', swooshArrow: 'arrowCurved',
};

function shape(name: string, w: number, h: number, a: A): Made | null {
  const ss = Math.min(w, h);
  if (PLAIN[name]) return exact(preset(PLAIN[name]));
  if (ROUGH[name]) return rough(preset(ROUGH[name]));
  if (SIDES[name]) return exact(preset('polygon', { sides: SIDES[name] }));
  if (STARS[name]) return exact(preset('star', { points: STARS[name][0], inner: Math.min(0.95, Math.max(0.05, a('adj', STARS[name][1]) / 50_000)) }));
  if (name.startsWith('actionButton')) return rough(preset('rect'));
  if (/^(border|accent|accentBorder)?callout\d$/i.test(name)) return exact(lineCallout(name, w, h, a));

  switch (name) {
    case 'roundRect': case 'flowChartAlternateProcess': return exact(preset('roundRect', { r: frac(a('adj', 16_667), 0.5) }));
    case 'round2SameRect': {
      const top = frac(a('adj1', 16_667), 0.5), bottom = frac(a('adj2', 0), 0.5);
      return exact(bottom ? drawn(corners(w, h, [top * ss, top * ss, bottom * ss, bottom * ss]), w, h) : preset('roundTop', { r: top }));
    }
    case 'round1Rect': return exact(drawn(corners(w, h, [0, frac(a('adj', 16_667), 0.5) * ss, 0, 0]), w, h));
    case 'round2DiagRect': {
      const p = frac(a('adj1', 16_667), 0.5) * ss, q = frac(a('adj2', 0), 0.5) * ss;
      return exact(drawn(corners(w, h, [p, q, p, q]), w, h));
    }
    case 'snip1Rect': return exact(drawn(corners(w, h, [0, -frac(a('adj', 16_667), 0.5) * ss, 0, 0]), w, h));
    case 'snip2SameRect': {
      const p = -frac(a('adj1', 16_667), 0.5) * ss, q = -frac(a('adj2', 0), 0.5) * ss;
      return exact(drawn(corners(w, h, [p, p, q, q]), w, h));
    }
    case 'snip2DiagRect': {
      const p = -frac(a('adj1', 0), 0.5) * ss, q = -frac(a('adj2', 16_667), 0.5) * ss;
      return exact(drawn(corners(w, h, [p, q, p, q]), w, h));
    }
    case 'snipRoundRect': return exact(drawn(corners(w, h, [frac(a('adj1', 16_667), 0.5) * ss, -frac(a('adj2', 16_667), 0.5) * ss, 0, 0]), w, h));
    case 'flowChartPunchedCard': return exact(drawn(poly([[w / 5, 0], [w, 0], [w, h], [0, h], [0, h / 5]]), w, h));
    case 'octagon': {
      const s = frac(a('adj', 29_289), 0.5);
      return exact(Math.abs(w - h) < ss * 0.02 && Math.abs(s - 0.29289) < 0.005 ? preset('polygon', { sides: 8 }) : preset('snipRect', { s }));
    }
    case 'plaque': {
      const r = frac(a('adj', 16_667), 0.5) * ss, c = `A${r} ${r} 0 0 0 `;
      return exact(drawn(`M0 ${r}${c}${r} 0L${w - r} 0${c}${w} ${r}L${w} ${h - r}${c}${w - r} ${h}L${r} ${h}${c}0 ${h - r}Z`, w, h));
    }
    case 'hexagon': case 'flowChartPreparation': {
      const x = name === 'hexagon' ? (frac(Math.max(0, a('adj', 25_000)), 10) * ss) : w / 5;
      return exact(Math.abs(x / w - 0.25) < 0.02 ? preset('polygon', { sides: 6 }) : drawn(poly([[0, h / 2], [Math.min(x, w / 2), 0], [Math.max(w - x, w / 2), 0], [w, h / 2], [Math.max(w - x, w / 2), h], [Math.min(x, w / 2), h]]), w, h));
    }
    case 'triangle': return exact(preset('triangle', { apex: frac(a('adj', 50_000)) }));
    case 'flowChartMerge': case 'flowChartOfflineStorage': return exact(drawn(poly([[0, 0], [w, 0], [w / 2, h]]), w, h));
    case 'parallelogram': return exact(preset('parallelogram', { slant: Math.min(0.9, (Math.max(0, a('adj', 25_000)) * ss) / 100_000 / w) }));
    case 'flowChartInputOutput': return exact(preset('parallelogram', { slant: 0.2 }));
    case 'trapezoid': return exact(preset('trapezoid', { inset: Math.min(0.5, (Math.max(0, a('adj', 25_000)) * ss) / 100_000 / w) }));
    case 'nonIsoscelesTrapezoid': {
      const p = Math.min(w, (a('adj1', 25_000) * ss) / 100_000), q = Math.min(w, (a('adj2', 25_000) * ss) / 100_000);
      return exact(drawn(poly([[p, 0], [w - q, 0], [w, h], [0, h]]), w, h));
    }
    case 'flowChartManualOperation': return exact(drawn(poly([[0, 0], [w, 0], [w * 0.8, h], [w * 0.2, h]]), w, h));
    case 'plus': {
      const x = frac(a('adj', 25_000), 0.5) * ss;
      if (Math.abs(w - h) < ss * 0.02) return exact(preset('plus', { thickness: Math.min(0.95, Math.max(0.05, 1 - (2 * x) / ss)) }));
      return exact(drawn(poly([[x, 0], [w - x, 0], [w - x, x], [w, x], [w, h - x], [w - x, h - x], [w - x, h], [x, h], [x, h - x], [0, h - x], [0, x], [x, x]]), w, h));
    }
    case 'donut': return exact(preset('donut', { hole: Math.min(0.95, Math.max(0.05, 1 - 2 * frac(a('adj', 25_000), 0.5))) }));
    case 'frame': return exact(preset('frame', { thickness: Math.min(0.48, Math.max(0.01, frac(a('adj1', 12_500), 0.5))) }));
    case 'halfFrame': {
      const y = (Math.max(0, a('adj1', 33_333)) * ss) / 100_000, x = (Math.max(0, a('adj2', 33_333)) * ss) / 100_000;
      return exact(drawn(poly([[0, 0], [w, 0], [Math.max(x, w - (y * w) / h), y], [x, y], [x, Math.max(y, h - (x * h) / w)], [0, h]]), w, h));
    }
    case 'corner': return exact(preset('lShape', { x: Math.min(1, Math.max(0.02, (frac(a('adj2', 50_000), 100) * ss) / w)), y: Math.min(1, Math.max(0.02, (frac(a('adj1', 50_000), 100) * ss) / h)) }));
    case 'diagStripe': return exact(preset('diagStripe', { x: frac(a('adj', 50_000), 0.98) }));
    case 'pie': return exact(preset('pie', { start: deg(a('adj1', 0)), end: deg(a('adj2', 16_200_000)) }));
    case 'pieWedge': return exact(drawn(`M0 ${h}A${w} ${h} 0 0 1 ${w} 0L${w} ${h}Z`, w, h));
    case 'chord': return exact(preset('chord', { start: deg(a('adj1', 2_700_000)), end: deg(a('adj2', 16_200_000)) }));
    case 'blockArc': return exact(preset('arcBand', { start: deg(a('adj1', 10_800_000)), end: deg(a('adj2', 0)), thickness: Math.min(0.5, Math.max(0.01, frac(a('adj3', 25_000), 0.5))) }));
    case 'arc': return exact(arcLine(w, h, a));
    case 'moon': return exact(preset('moon', { phase: Math.min(0.95, Math.max(0.05, frac(a('adj', 50_000)))) }));
    case 'cube': return exact(preset('cube', { depth: Math.min(0.9, frac(a('adj', 25_000))) }));
    case 'can': return exact(preset('can', { depth: Math.min(0.9, Math.max(0.02, frac(a('adj', 25_000)))) }));
    case 'flowChartMagneticDrum': return rough(drawn(`M${w / 6} 0L${(w * 5) / 6} 0A${w / 6} ${h / 2} 0 0 1 ${(w * 5) / 6} ${h}L${w / 6} ${h}A${w / 6} ${h / 2} 0 0 1 ${w / 6} 0ZM${(w * 5) / 6} 0A${w / 6} ${h / 2} 0 0 0 ${(w * 5) / 6} ${h}`, w, h));
    case 'gear6': return exact(preset('gear', { teeth: 6 }));
    case 'gear9': return exact(preset('gear', { teeth: 9 }));
    case 'wave': case 'doubleWave': return { geom: preset('wave', { depth: frac(a('adj1', name === 'wave' ? 12_500 : 6_250), 0.2) }), exact: name === 'wave' };
    case 'flowChartPunchedTape': return exact(preset('wave', { depth: 0.1 }));
    case 'foldedCorner': {
      const f = frac(a('adj', 16_667), 0.5) * ss;
      return exact(drawn(poly([[0, 0], [w, 0], [w, h - f], [w - f, h], [0, h]]) + open([[w - f, h], [w - f * 0.8, h - f * 0.8], [w, h - f]]), w, h));
    }
    case 'bevel': {
      const t = frac(a('adj', 12_500), 0.5) * ss, inner = poly([[t, t], [w - t, t], [w - t, h - t], [t, h - t]]);
      return rough(drawn(box(w, h) + inner + open([[0, 0], [t, t]]) + open([[w, 0], [w - t, t]]) + open([[w, h], [w - t, h - t]]) + open([[0, h], [t, h - t]]), w, h));
    }
    case 'noSmoking': {
      const t = frac(a('adj', 18_750), 0.5) * ss, rx = w / 2 - t, ry = h / 2 - t;
      // The bar runs from top left to bottom right; two half moons are left open beside it.
      const half = Math.asin(Math.min(1, t / 2 / Math.min(rx, ry)));
      const at = (r: number) => `${w / 2 + rx * Math.cos(r)} ${h / 2 + ry * Math.sin(r)}`;
      const moon = (from: number, to: number) => `M${at(to)}A${rx} ${ry} 0 0 0 ${at(from)}Z`;
      const q = Math.PI / 4;
      return exact(drawn(oval(w / 2, h / 2, w / 2, h / 2) + moon(q + half, q + Math.PI - half) + moon(q + Math.PI + half, q + 2 * Math.PI - half), w, h));
    }

    case 'rightArrow': return exact(blockArrow('right', w, h, a));
    case 'leftArrow': return exact(blockArrow('left', w, h, a));
    case 'upArrow': return exact(blockArrow('up', w, h, a));
    case 'downArrow': return exact(blockArrow('down', w, h, a));
    case 'leftRightArrow': return exact(preset('arrowLeftRight', { shaft: Math.max(0.05, frac(a('adj1', 50_000))), head: Math.max(0.05, frac(a('adj2', 50_000))) }));
    case 'upDownArrow': return exact(preset('arrowUpDown', { shaft: Math.max(0.05, frac(a('adj1', 50_000))), head: Math.max(0.05, frac(a('adj2', 50_000))) }));
    case 'notchedRightArrow': return exact(preset('arrowNotched', { shaft: Math.max(0.05, frac(a('adj1', 50_000))), head: Math.max(0.05, frac(a('adj2', 50_000))) }));
    case 'stripedRightArrow': {
      const shaft = frac(a('adj1', 50_000)), head = Math.min(w, Math.max(0, a('adj2', 50_000) / 100_000) * ss), u = ss / 32, y = (h * (1 - shaft)) / 2;
      const body = arrow(w, h, shaft, head).map(([x, v]) => [x === 0 ? u * 5 : x, v] as [number, number]);
      return exact(drawn(poly([[0, y], [u, y], [u, h - y], [0, h - y]]) + poly([[u * 2, y], [u * 4, y], [u * 4, h - y], [u * 2, h - y]]) + poly(body), w, h));
    }
    case 'quadArrow': return exact(preset('arrowQuad', { shaft: Math.max(0.05, frac(a('adj1', 22_500), 0.9)), head: Math.max(0.05, frac(a('adj3', 22_500), 0.48)) }));
    case 'leftRightUpArrow': {
      const t = frac(a('adj1', 25_000)) * ss, k = frac(a('adj2', 25_000)) * ss, l = frac(a('adj3', 25_000)) * ss, x = w / 2, y = h - k;
      return exact(drawn(poly([[x, 0], [x + k, l], [x + t / 2, l], [x + t / 2, y - t / 2], [w - l, y - t / 2], [w - l, y - k], [w, y], [w - l, h], [w - l, y + t / 2], [l, y + t / 2], [l, h], [0, y], [l, y - k], [l, y - t / 2], [x - t / 2, y - t / 2], [x - t / 2, l], [x - k, l]]), w, h));
    }
    case 'leftUpArrow': {
      const t = frac(a('adj1', 25_000)) * ss, k = frac(a('adj2', 25_000)) * ss, l = frac(a('adj3', 25_000)) * ss, x = w - k, y = h - k;
      return exact(drawn(poly([[x, 0], [w, l], [x + t / 2, l], [x + t / 2, y + t / 2], [l, y + t / 2], [l, h], [0, y], [l, y - k], [l, y - t / 2], [x - t / 2, y - t / 2], [x - t / 2, l], [x - k, l]]), w, h));
    }
    case 'bentUpArrow': {
      const t = frac(a('adj1', 25_000)) * ss, k = frac(a('adj2', 25_000)) * ss, l = frac(a('adj3', 25_000)) * ss, x = w - k;
      return exact(drawn(poly([[x, 0], [w, l], [x + t / 2, l], [x + t / 2, h], [0, h], [0, h - t], [x - t / 2, h - t], [x - t / 2, l], [x - k, l]]), w, h));
    }
    case 'bentArrow': return exact(preset('arrowBent', { shaft: Math.min(0.5, Math.max(0.05, frac(a('adj1', 25_000)))), head: Math.min(0.5, Math.max(0.05, frac(a('adj3', 25_000)))) }));
    case 'uturnArrow': return exact(preset('arrowUTurn', { shaft: Math.min(0.4, Math.max(0.05, frac(a('adj1', 25_000)))), head: Math.min(0.5, Math.max(0.05, frac(a('adj3', 25_000)))) }));
    case 'curvedDownArrow': return exact(curvedArrow('down', w, h));
    case 'curvedUpArrow': return exact(curvedArrow('up', w, h));
    case 'curvedRightArrow': return exact(curvedArrow('right', w, h));
    case 'curvedLeftArrow': return exact(curvedArrow('left', w, h));
    case 'chevron': case 'homePlate': {
      const p = Math.max(0, a('adj', 50_000)) / 100_000, x = Math.min(w, p * ss);
      if (p >= 0.05 && p <= 1) return exact(preset(name === 'chevron' ? 'chevron' : 'pentagonArrow', { point: p }));
      return exact(drawn(poly([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], ...(name === 'chevron' ? [[x, h / 2] as [number, number]] : [])]), w, h));
    }

    case 'wedgeRectCallout': case 'wedgeRoundRectCallout': case 'wedgeEllipseCallout': case 'cloudCallout': {
      const id = { wedgeRectCallout: 'bubbleRect', wedgeRoundRectCallout: 'bubbleRound', wedgeEllipseCallout: 'bubbleEllipse', cloudCallout: 'bubbleCloud' }[name];
      const within = (v: number) => Math.min(2, Math.max(-1, 0.5 + v / 100_000));
      const adj: Record<string, number> = { tipX: within(a('adj1', -20_833)), tipY: within(a('adj2', 62_500)) };
      if (name === 'wedgeRoundRectCallout') adj.r = frac(a('adj3', 16_667), 0.5);
      return exact(preset(id, adj));
    }

    case 'leftBracket': case 'rightBracket': {
      const g = drawn(bracketLine(w, h, false, frac(a('adj', 8_333), 0.5) * ss, 0.5), w, h);
      return exact(name === 'leftBracket' ? g : mirrored(g, w));
    }
    case 'leftBrace': case 'rightBrace': {
      const g = drawn(bracketLine(w, h, true, frac(a('adj1', 8_333), 0.5) * ss, frac(a('adj2', 50_000))), w, h);
      return exact(name === 'leftBrace' ? g : mirrored(g, w));
    }
    case 'bracketPair': case 'bracePair': {
      const curly = name === 'bracePair', r = frac(a('adj', curly ? 8_333 : 16_667), 0.5) * ss, side = curly ? r * 2 : r;
      const left = drawn(bracketLine(side, h, curly, r, 0.5), w, h), right = mirrored(left, w);
      return exact({ kind: 'path', vw: w, vh: h, subpaths: [...pathOf(left), ...pathOf(right)] });
    }

    case 'mathPlus': case 'mathMultiply': {
      if (name === 'mathMultiply') return exact(preset('cross', { thickness: Math.min(0.9, Math.max(0.04, frac(a('adj1', 23_520)))) }));
      const t = (frac(a('adj1', 23_520), 0.7349) * ss) / 2, x = w * 0.13255, y = h * 0.13255, cx = w / 2, cy = h / 2;
      return exact(drawn(poly([[cx - t, y], [cx + t, y], [cx + t, cy - t], [w - x, cy - t], [w - x, cy + t], [cx + t, cy + t], [cx + t, h - y], [cx - t, h - y], [cx - t, cy + t], [x, cy + t], [x, cy - t], [cx - t, cy - t]]), w, h));
    }
    case 'mathMinus': case 'mathEqual': case 'mathNotEqual': case 'mathDivide': {
      const x = w * 0.13255, bar = (y: number, t: number) => poly([[x, y - t / 2], [w - x, y - t / 2], [w - x, y + t / 2], [x, y + t / 2]]);
      if (name === 'mathMinus') return exact(drawn(bar(h / 2, h * frac(a('adj1', 23_520))), w, h));
      if (name === 'mathDivide') {
        const t = h * frac(a('adj1', 23_520), 0.4), r = Math.min(h * frac(a('adj3', 11_760), 0.2), w / 3), gap = h * frac(a('adj2', 5_880), 0.2);
        return exact(drawn(bar(h / 2, t) + oval(w / 2, h / 2 - t / 2 - gap - r, r, r) + oval(w / 2, h / 2 + t / 2 + gap + r, r, r), w, h));
      }
      const equal = name === 'mathEqual', t = h * frac(a('adj1', 23_520), 0.4), gap = h * frac(a(equal ? 'adj2' : 'adj3', 11_760), 0.4) + t;
      const slash = equal ? '' : poly([[w * 0.56, h * 0.08], [w * 0.68, h * 0.13], [w * 0.44, h * 0.92], [w * 0.32, h * 0.87]]);
      return { geom: drawn(bar(h / 2 - gap / 2, t) + bar(h / 2 + gap / 2, t) + slash, w, h), exact: equal };
    }

    case 'flowChartOffpageConnector': return exact(drawn(poly([[0, 0], [w, 0], [w, h * 0.8], [w / 2, h], [0, h * 0.8]]), w, h));
    case 'flowChartInternalStorage': return exact(drawn(box(w, h) + open([[w / 8, 0], [w / 8, h]]) + open([[0, h / 8], [w, h / 8]]), w, h));
    case 'flowChartOr': return exact(drawn(oval(w / 2, h / 2, w / 2, h / 2) + open([[w / 2, 0], [w / 2, h]]) + open([[0, h / 2], [w, h / 2]]), w, h));
    case 'flowChartSummingJunction': {
      const x = w * 0.14645, y = h * 0.14645;
      return exact(drawn(oval(w / 2, h / 2, w / 2, h / 2) + open([[x, y], [w - x, h - y]]) + open([[w - x, y], [x, h - y]]), w, h));
    }
    case 'flowChartCollate': return exact(drawn(poly([[0, 0], [w, 0], [w / 2, h / 2]]) + poly([[w / 2, h / 2], [w, h], [0, h]]), w, h));
    case 'flowChartSort': return exact(drawn(poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]) + open([[0, h / 2], [w, h / 2]]), w, h));
    case 'flowChartOnlineStorage': return exact(drawn(`M${w / 6} 0L${w} 0A${w / 6} ${h / 2} 0 0 0 ${w} ${h}L${w / 6} ${h}A${w / 6} ${h / 2} 0 0 1 ${w / 6} 0Z`, w, h));
    case 'flowChartMagneticTape': return exact(drawn(`M${w / 2} ${h}A${w / 2} ${h / 2} 0 1 1 ${w * 0.854} ${h * 0.854}L${w} ${h * 0.854}L${w} ${h}Z`, w, h));
    case 'funnel': return rough(drawn(`M0 ${h * 0.14}A${w / 2} ${h * 0.14} 0 0 1 ${w} ${h * 0.14}L${w * 0.62} ${h * 0.92}A${w * 0.12} ${h * 0.05} 0 0 1 ${w * 0.38} ${h * 0.92}Z`, w, h));
    default: return null;
  }
}

const pathOf = (g: Geometry): SubPath[] => (g.kind === 'path' ? g.subpaths : []);

/** Outlines that are only ever a line, so a missing outline style must not make them vanish and a fill is ignored. */
export const LINE_ONLY = new Set(['arc', 'leftBracket', 'rightBracket', 'leftBrace', 'rightBrace', 'bracketPair', 'bracePair']);

/** @returns null when the name is not known; the caller then uses a rectangle */
export function readPresetGeometry(el: Element, w: number, h: number): (Made & { name: string }) | null {
  const name = attr(el, 'prst') ?? 'rect';
  const values = new Map<string, number>();
  for (const gd of children(child(el, 'avLst'), 'gd')) {
    const v = Number(/^val\s+(-?[\d.]+)/.exec(attr(gd, 'fmla') ?? '')?.[1]);
    if (Number.isFinite(v)) values.set(attr(gd, 'name') ?? '', v);
  }
  // Shapes with one adjustment call it 'adj', but some programs write 'adj1'.
  const a: A = (key, fallback) => values.get(key) ?? (key === 'adj' ? values.get('adj1') : key === 'adj1' ? values.get('adj') : undefined) ?? fallback;
  const made = shape(name, Math.max(1, w), Math.max(1, h), a);
  return made && { ...made, name };
}
