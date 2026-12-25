import type { Color, Paint, PathNode, SlideElement } from '../../model/types';
import { makeGroup, makeLine, makeShape, makeText, makeTextElement, NONE, presetShape, solid } from '../../model/factory';
import { capText } from '../../model/validate';
import type { Ctx } from './context';
import { fillElement, readFill } from './fill';
import type { Placed } from './place';
import { attr, bool, child, children, descendants, local, num, path, textOf } from './xml';

/* Draws the common chart types from the numbers PowerPoint keeps in the chart part. The result is plain shapes. */

interface Series { name: string; values: (number | null)[]; paint: Paint; points: Map<number, Paint> }
interface Plot { type: 'bar' | 'line' | 'area' | 'pie'; horizontal: boolean; stacked: boolean; percent: boolean; hole: number; series: Series[]; labels: string[] }

const MAX_POINTS = 60, MAX_SERIES = 12;
const accent = (i: number): Color => `@accent${(i % 6) + 1}`;

const cached = (holder: Element | undefined): (string | null)[] => {
  const cache = holder && [...descendants(holder, 'strCache', 'numCache', 'strLit', 'numLit', 'multiLvlStrCache')][0];
  const out: (string | null)[] = Array(Math.min(MAX_POINTS, num(child(cache, 'ptCount'), 'val') ?? 0)).fill(null);
  // Labels in several levels start with the innermost.
  for (const pt of children(child(cache, 'lvl') ?? cache, 'pt')) { const i = num(pt, 'idx') ?? -1; if (i >= 0 && i < out.length) out[i] = textOf(child(pt, 'v')); }
  return out;
};

/** Spreadsheets count days from the end of 1899. */
const dayOf = (serial: number): string => { const d = new Date(Date.UTC(1899, 11, 30) + serial * 864e5); return Number.isNaN(d.getTime()) ? String(serial) : d.toISOString().slice(0, 10); };

async function readPlot(ctx: Ctx, area: Element): Promise<Plot | null> {
  const plots = children(area).filter(c => /Chart$/.test(local(c)));
  const el = plots[0];
  const kind = /^(bar|line|area|pie|doughnut)(3D)?Chart$/.exec(local(el ?? area))?.[1];
  if (!el || !kind || plots.length > 1) return null;
  const grouping = attr(child(el, 'grouping'), 'val') ?? '';
  const series: Series[] = [];
  let labels: string[] = [];
  for (const [i, ser] of children(el, 'ser').slice(0, MAX_SERIES).entries()) {
    const own = async (holder: Element | undefined) => { const f = fillElement(holder) ?? fillElement(child(holder, 'ln')); const p = f && await readFill(ctx, f); return p && p.type !== 'none' ? p : undefined; };
    const points = new Map<number, Paint>();
    for (const d of children(ser, 'dPt')) { const p = await own(child(d, 'spPr')); if (p) points.set(num(child(d, 'idx'), 'val') ?? -1, p); }
    const values = cached(child(ser, 'val')).map(v => (v === null || !Number.isFinite(Number(v)) ? null : Number(v)));
    const cat = child(ser, 'cat'), dates = cat && /[dy]/i.test(textOf([...descendants(cat, 'formatCode')][0]).replace(/"[^"]*"|\[[^[\]]*\]/g, ''));
    const cats = cached(cat).map(c => (dates && c && Number.isFinite(Number(c)) ? dayOf(Number(c)) : c));
    if (cats.length > labels.length) labels = cats.map(c => c ?? '');
    series.push({ name: cached(child(ser, 'tx'))[0] ?? textOf(path(ser, 'tx', 'v')), values, points, paint: await own(child(ser, 'spPr')) ?? solid(accent(i)) });
  }
  const length = Math.max(0, ...series.map(s => s.values.length));
  if (!length) return null;
  return {
    type: kind === 'doughnut' ? 'pie' : kind as Plot['type'], horizontal: attr(child(el, 'barDir'), 'val') === 'bar', stacked: /tacked/.test(grouping), percent: grouping === 'percentStacked',
    hole: kind === 'doughnut' ? Math.min(0.9, (num(child(el, 'holeSize'), 'val') ?? 50) / 100) : 0, series, labels: Array.from({ length }, (_, i) => labels[i] ?? String(i + 1)),
  };
}

/** Round axis steps: 1, 2 or 5 times a power of ten. */
export function axisTicks(low: number, high: number, wanted = 5): number[] {
  const from = Math.min(0, low), to = Math.max(0, high), span = to - from || 1;
  const raw = span / wanted, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(k => k * power).find(s => s >= raw * 0.999) ?? raw;
  const first = Math.floor(from / step + 1e-9), last = Math.ceil(to / step - 1e-9);
  return Array.from({ length: Math.min(50, last - first + 1) }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

export async function drawChart(ctx: Ctx, part: string, box: Placed): Promise<SlideElement | null> {
  const root = ctx.job.pkg.xml(part), chart = child(root, 'chart'), area = child(chart, 'plotArea');
  if (!root || !area) return null;
  const inner: Ctx = { ...ctx, part };
  const plot = await readPlot(inner, area);
  if (!plot || box.w < 40 || box.h < 40) return null;

  const { w, h } = box, size = Math.min(24, Math.max(10, h / 24)), row = size * 1.6;
  const out: SlideElement[] = [];
  const text = (value: string, x: number, y: number, tw: number, th: number, align: 'left' | 'center' | 'right', over = {}) => {
    if (value.trim()) out.push(makeTextElement(makeText(capText(value, 200), { size, color: '@text2', ...over }, { align, lineHeight: 1.2 }, { padding: [0, 2, 0, 2], vAlign: 'middle', fit: 'shrink' }), x, y, Math.max(1, tw), Math.max(1, th)));
  };
  const backing = fillElement(child(root, 'spPr'));
  if (backing) { const fill = await readFill(inner, backing); if (fill.type !== 'none') out.push(presetShape('rect', 0, 0, w, h, { fill, name: 'Chart area' })); }

  let top = size * 0.6, bottom = h - size * 0.4;
  const title = child(chart, 'title');
  const words = title ? [...descendants(title, 't')].map(textOf).join('') || (plot.series.length === 1 ? plot.series[0].name : '') : '';
  if (words && !bool(child(chart, 'autoTitleDeleted'), 'val')) { text(words, 0, top, w, row * 1.4, 'center', { size: size * 1.3, weight: 600, color: '@text' }); top += row * 1.6; }
  const keys = plot.type === 'pie' ? plot.labels.map((name, i) => ({ name, paint: plot.series[0].points.get(i) ?? solid(accent(i)) })) : plot.series.map(s => ({ name: s.name, paint: s.paint }));
  if (child(chart, 'legend')) {
    const each = Math.min(w / keys.length, size * 10);
    bottom -= row;
    keys.forEach((k, i) => {
      const x = (w - each * keys.length) / 2 + i * each;
      out.push(presetShape('rect', x + 4, bottom + row * 0.32, size * 0.7, size * 0.7, { fill: k.paint, name: 'Key' }));
      text(k.name, x + 4 + size, bottom, each - size - 6, row, 'left');
    });
    bottom -= size * 0.4;
  }
  if (bottom - top < 20) return null;
  if (plot.type === 'pie') drawPie(out, plot, w, top, bottom);
  else drawAxes(out, plot, w, top, bottom, size, text);
  ctx.budget.left -= out.length;
  return ctx.budget.left < 0 ? null : makeGroup(out, box.x, box.y, w, h, { rotation: box.rotation });
}

type Words = (value: string, x: number, y: number, w: number, h: number, align: 'left' | 'center' | 'right') => void;

function drawPie(out: SlideElement[], plot: Plot, w: number, top: number, bottom: number): void {
  const { values, points } = plot.series[0], total = values.reduce<number>((n, v) => n + Math.max(0, v ?? 0), 0);
  if (!total) return;
  const d = Math.min(w, bottom - top) * 0.94, x = (w - d) / 2, y = (top + bottom - d) / 2, r = d / 2, inner = r * plot.hole;
  let turn = -Math.PI / 2;
  values.forEach((value, i) => {
    const sweep = (Math.max(0, value ?? 0) / total) * 2 * Math.PI;
    if (!sweep) return;
    const nodes = [...arcNodes(r, r, r, turn, sweep), ...(inner ? arcNodes(r, r, inner, turn + sweep, -sweep) : [{ x: r, y: r }])];
    out.push(makeShape({ kind: 'path', vw: d, vh: d, subpaths: [{ closed: true, nodes }] }, x, y, d, d, {
      fill: points.get(i) ?? solid(accent(i)), stroke: { paint: solid('@bg'), width: 1.5, dash: 'solid', cap: 'butt', join: 'round' }, name: plot.labels[i] || 'Slice',
    }));
    turn += sweep;
  });
}

function arcNodes(cx: number, cy: number, r: number, start: number, sweep: number): PathNode[] {
  const parts = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), step = sweep / parts, k = (4 / 3) * Math.tan(step / 4) * r;
  return Array.from({ length: parts + 1 }, (_, i) => {
    const a = start + i * step, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a), tx = -Math.sin(a) * k, ty = Math.cos(a) * k;
    return { x, y, ...(i > 0 ? { hin: { x: x - tx, y: y - ty } } : {}), ...(i < parts ? { hout: { x: x + tx, y: y + ty } } : {}) };
  });
}

function drawAxes(out: SlideElement[], plot: Plot, w: number, top: number, bottom: number, size: number, text: Words): void {
  const { series, labels, horizontal } = plot, count = labels.length, row = size * 1.5;
  const sums = labels.map((_, i) => series.reduce((n, s) => n + Math.abs(s.values[i] ?? 0), 0));
  const value = (s: Series, i: number) => (plot.percent ? (sums[i] ? ((s.values[i] ?? 0) / sums[i]) * 100 : 0) : s.values[i] ?? 0);
  const totals = labels.flatMap((_, i) => (plot.stacked
    ? [series.reduce((n, s) => n + Math.max(0, value(s, i)), 0), series.reduce((n, s) => n + Math.min(0, value(s, i)), 0)] : series.map(s => value(s, i))));
  const ticks = plot.percent && Math.min(...totals) >= 0 ? [0, 25, 50, 75, 100] : axisTicks(Math.min(...totals), Math.max(...totals));
  const low = ticks[0], high = ticks[ticks.length - 1], format = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 6 }) + (plot.percent ? '%' : '');
  const names = horizontal ? labels : ticks.map(format);
  const margin = Math.min(w * 0.35, size * 0.62 * Math.max(...names.map(n => n.length)) + 10);
  const left = margin, right = w - size, base = bottom - row;
  const at = (v: number) => (v - low) / (high - low || 1);
  const grey = { paint: solid('@text2'), width: 1, dash: 'solid', cap: 'butt', join: 'miter' } as const;

  for (const t of ticks) {
    const x = left + at(t) * (right - left), y = base - at(t) * (base - top);
    const [a, b] = horizontal ? [{ x, y: top }, { x, y: base }] : [{ x: left, y }, { x: right, y }];
    out.push(makeLine(a, b, { stroke: grey, opacity: t === 0 ? 0.8 : 0.25, name: 'Grid line' }));
    if (horizontal) text(format(t), x - 40, base, 80, row, 'center'); else text(format(t), 0, y - row / 2, left - 4, row, 'right');
  }
  const long = horizontal ? base - top : right - left, slot = long / count;
  const every = Math.max(1, Math.ceil((horizontal ? row : size * 2.5) / slot));
  labels.forEach((label, i) => {
    if (i % every) return;
    if (horizontal) text(label, 0, base - (i + 0.5) * slot - row / 2, left - 4, row, 'right'); else text(label, left + i * slot, base, slot * every, row, 'center');
  });

  const up = Array<number>(count).fill(0), down = Array<number>(count).fill(0);
  series.forEach((s, k) => {
    const spans = labels.map((_, i): [number, number] => {
      const v = value(s, i);
      if (!plot.stacked) return [0, v];
      const sum = v >= 0 ? up : down, from = sum[i];
      sum[i] += v;
      return [from, sum[i]];
    });
    if (plot.type === 'bar') {
      const lanes = plot.stacked ? 1 : series.length, thick = (slot * 0.7) / lanes, lane = plot.stacked ? 0 : k;
      spans.forEach(([from, to], i) => {
        if (from === to) return;
        const start = Math.min(at(from), at(to)), length = Math.abs(at(to) - at(from)), offset = (i + 0.15) * slot + lane * thick, fill = s.points.get(i) ?? s.paint, name = `${s.name} ${labels[i]}`.trim() || 'Bar';
        out.push(horizontal
          ? presetShape('rect', left + start * (right - left), base - offset - thick, length * (right - left), thick, { fill, name })
          : presetShape('rect', left + offset, base - (start + length) * (base - top), thick, length * (base - top), { fill, name }));
      });
      return;
    }
    const x = (i: number) => (i + 0.5) * slot, y = (v: number) => (1 - at(v)) * (base - top);
    const line = spans.map(([, to], i) => ({ x: x(i), y: y(to), known: s.values[i] !== null && s.values[i] !== undefined })).filter(p => p.known || plot.type === 'area').map(p => ({ x: p.x, y: p.y }));
    const nodes = plot.type === 'area' ? [...line, ...spans.map(([from], i) => ({ x: x(i), y: y(from) })).reverse()] : line;
    if (nodes.length < 2) return;
    out.push(makeShape({ kind: 'path', vw: right - left, vh: base - top, subpaths: [{ closed: plot.type === 'area', nodes }] }, left, top, right - left, base - top, plot.type === 'area'
      ? { fill: s.paint, opacity: plot.stacked ? 1 : 0.7, name: s.name || 'Area' }
      : { fill: NONE, stroke: { paint: s.paint, width: Math.max(2, size / 6), dash: 'solid', cap: 'round', join: 'round' }, name: s.name || 'Line' }));
  });
}
