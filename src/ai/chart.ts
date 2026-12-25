import { ink } from '../home/templates/kit';
import type { Color, Rect, SlideElement } from '../model/types';
import type { ChartData } from './read';
import { contrast, type Sheet } from './sheet';
import type { Beat } from './layouts';

/* Charts as plain shapes. One series is labelled on its marks; several get a legend and an axis. */

const PALETTE: Color[] = ['@accent1', '@accent2', '@accent3', '@accent4', '@accent5', '@accent6'];

function ticks(low: number, high: number, wanted = 4, lifted = false): number[] {
  const from = lifted ? low : Math.min(0, low), to = Math.max(0, high), raw = (to - from || 1) / wanted, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * power).find(k => k >= raw * 0.999) ?? raw, first = Math.floor(from / step + 1e-9), last = Math.ceil(to / step - 1e-9);
  return Array.from({ length: Math.min(12, last - first + 1) }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

export function drawChart(s: Sheet, c: ChartData, box: Rect): Beat[] {
  const near = c.unit.length <= 1 || c.unit === '°C', number = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 }) + (near ? c.unit : '');
  // Colours too close to the paper would leave marks nobody sees.
  const thin = c.type === 'line' || c.type === 'area', paint = PALETTE.filter(p => contrast(s.hex(p), s.hex('@bg')) >= (thin ? 1.9 : 1.35));
  const hue = (i: number): Color => paint[i % paint.length] ?? '@text';
  const single = c.series.length === 1, beats: Beat[] = [], pie = c.type === 'pie' || c.type === 'donut';
  let { x, y, w, h } = box;

  const unit = near ? '' : c.unit;
  if (!single && !pie) {
    const size = 21; let at = x;
    const key: SlideElement[] = [];
    c.series.forEach((one, i) => { const wide = Math.min(260, s.width(one.name, { size }) + 4); key.push(s.round(at, y + 6, 18, 18, 5, hue(i)), s.say(one.name, at + 26, y, wide, { size }, 30)); at += wide + 56; });
    beats.push({ els: key }); y += 46; h -= 46;
  }
  if (unit) { s.say(unit, x, y, w, { size: 19, color: '@text2' }, 28); y += 32; h -= 32; }
  if (pie) return [...beats, ...round(s, c, { x, y, w, h }, hue, number)];

  const all = c.series.flatMap(o => o.values), least = Math.min(...all), high = Math.max(0, ...all), n = c.labels.length;
  // Bars are read by their length, so they start at zero. A line that stays far above it starts close below its lowest point.
  const lifted = c.type === 'line' && least > 0.5 * high, low = lifted ? least - (high - least) * 0.35 : Math.min(0, least);
  const flat = c.type === 'bar', axis = ticks(low, high, 4, lifted), top = single && !lifted ? high || axis[axis.length - 1] : axis[axis.length - 1], bottom = single && !lifted ? low : axis[0], span = top - bottom || 1;
  const strong = (i: number, k: number): Color => (single && c.highlight >= 0 ? (i === c.highlight ? hue(0) : s.mix(hue(0), '@bg', 0.58)) : hue(k));
  const names = c.labels.some(Boolean);

  if (flat) {
    const slot = h / n, size = Math.max(13, Math.min(25, slot * 0.42)), left = names ? Math.min(w * 0.36, Math.max(...c.labels.map(l => s.width(l, { size }))) + 20) : 0;
    const right = Math.max(...all.map(v => s.width(number(v), { size, weight: 700 }))) + 18, run = w - left - right, zero = x + left + (-bottom / span) * run, lane = Math.min(64, slot * 0.7) / c.series.length;
    c.labels.forEach((label, i) => {
      const mid = y + (i + 0.5) * slot, els: SlideElement[] = [];
      if (label) s.say(label, x, mid - slot * 0.48, left - 16, { size, align: 'right', v: 'middle', lh: 1.25 }, slot * 0.96);
      const bars = c.series.map((one, k) => {
        const v = one.values[i], len = Math.max(2, (Math.abs(v) / span) * run), at = mid + (k - c.series.length / 2) * lane;
        els.push(s.say(number(v), v >= 0 ? zero + len + 10 : zero - len - right, at, right - 6, { size: Math.min(size, lane * 0.8), weight: 700, v: 'middle', align: v >= 0 ? 'left' : 'right' }, lane));
        return s.round(v >= 0 ? zero : zero - len, at + 2, len, lane - 4, Math.min(8, lane / 4), strong(i, k));
      });
      beats.push({ els: bars, effect: 'wipe', options: { direction: 'left' }, along: els });
    });
    return beats;
  }

  const size = 21, foot = names ? 42 : 6, head = single ? 34 : 10, left = single && c.type === 'column' ? 0 : Math.max(...axis.map(a => s.width(number(a), { size: 18 }))) + 16;
  const run = w - left, tall = h - foot - head, base = y + head + tall, py = (v: number) => base - ((v - bottom) / span) * tall, slot = run / n, px = (i: number) => x + left + (i + 0.5) * slot;
  if (left) for (const a of axis.filter(v => v >= bottom && v <= top + 1e-9)) { s.line(x + left, py(a), x + w, py(a), ink(s.mix('@text2', '@bg', a === axis[0] ? 0.2 : 0.72), a === axis[0] ? 2 : 1.5)); s.say(number(a), x, py(a) - 14, left - 12, { size: 18, color: '@text2', align: 'right', v: 'middle' }, 28); }
  else s.line(x, py(0), x + w, py(0), ink(s.mix('@text2', '@bg', 0.3), 2));
  // Names that would run into each other are shown for every second or third mark.
  const wide = names ? Math.max(...c.labels.map(l => s.width(l, { size }))) : 0, wraps = wide > slot - 8 && slot >= 90, every = wraps ? 1 : Math.max(1, Math.ceil((wide + 10) / slot));
  c.labels.forEach((label, i) => { if (label && i % every === 0) s.say(label, px(i) - (slot * every) / 2 + 3, base + 8, slot * every - 6, { size, align: 'center', lh: 1.2, color: i === c.highlight ? '@text' : '@text2', weight: i === c.highlight ? 700 : 400 }, foot - 2); });

  if (c.type === 'column') {
    const lane = Math.min(120, slot * 0.66) / c.series.length;
    c.labels.forEach((_, i) => {
      const along: SlideElement[] = [];
      const bars = c.series.map((one, k) => {
        const v = one.values[i], at = px(i) + (k - c.series.length / 2) * lane, len = Math.max(2, Math.abs(py(v) - py(0))), text = number(v), fs = Math.min(27, (slot * 0.94) / Math.max(1, s.width(text, { size: 1, weight: 700 })));
        if (single && fs >= 12) along.push(s.say(text, px(i) - slot / 2, v >= 0 ? py(v) - 34 : py(v) + 2, slot, { size: fs, weight: 700, align: 'center', v: 'middle', lh: 1.2 }, 32));
        return s.round(at + 2, v >= 0 ? py(v) : py(0), lane - 4, len, Math.min(8, lane / 5), strong(i, k));
      });
      beats.push({ els: bars, effect: 'wipe', options: { direction: 'down' }, along });
    });
    return beats;
  }
  c.series.forEach((one, k) => {
    const points = one.values.map((v, i) => `${px(i).toFixed(1)} ${py(v).toFixed(1)}`), along: SlideElement[] = [], els: SlideElement[] = [];
    if (n === 1) { beats.push({ els: [s.dot(px(0), py(one.values[0]), 9, hue(k))] }); return; }
    if (c.type === 'area') els.push(s.draw(`M${px(0)} ${py(0)}L${points.join('L')}L${px(n - 1)} ${py(0)}Z`, s.see(hue(k), 0.24)));
    els.push(s.draw(`M${points.join('L')}`, undefined, { stroke: ink(hue(k), 5) }));
    one.values.forEach((v, i) => {
      const marked = i === c.highlight;
      if (n <= 14 || marked) along.push(s.dot(px(i), py(v), marked ? 11 : 7, marked ? s.legible('@accent2', '@bg', 2) : hue(k), { stroke: ink('@bg', 2.5) }));
      if (single && (n <= 9 || marked || i === n - 1)) along.push(s.say(number(v), px(i) - 70, py(v) - 46, 140, { size: 21, weight: 700, align: 'center' }, 30));
    });
    beats.push({ els, effect: 'wipe', options: { direction: 'left' }, ms: 1000, along });
  });
  return beats;
}

function round(s: Sheet, c: ChartData, { x, y, w, h }: Rect, hue: (i: number) => Color, number: (v: number) => string): Beat[] {
  const values = c.series[0].values.map(v => Math.max(0, v)), total = values.reduce((a, b) => a + b, 0) || 1, r = Math.min(h, w * 0.52) / 2, cx = x + r, cy = y + h / 2, hole = c.type === 'donut' ? r * 0.58 : 0;
  const shade = (i: number): Color => (i < 6 ? hue(i) : s.mix(hue(i), '@bg', 0.45)), at = (a: number, d: number) => `${(cx + Math.cos(a) * d).toFixed(2)} ${(cy + Math.sin(a) * d).toFixed(2)}`;
  const slices: SlideElement[] = [];
  let turn = -Math.PI / 2;
  values.forEach((v, i) => {
    const sweep = (v / total) * 2 * Math.PI;
    if (!sweep) return;
    const end = turn + Math.min(sweep, 2 * Math.PI - 0.0001), big = sweep > Math.PI ? 1 : 0;
    slices.push(s.draw(`M${at(turn, r)}A${r} ${r} 0 ${big} 1 ${at(end, r)}${hole ? `L${at(end, hole)}A${hole} ${hole} 0 ${big} 0 ${at(turn, hole)}Z` : `L${cx} ${cy}Z`}`, shade(i), { stroke: ink('@bg', 3) }));
    turn += sweep;
  });
  const lead = c.highlight >= 0 ? c.highlight : values.indexOf(Math.max(...values)), percent = (v: number) => `${Math.round((v / total) * 100)}%`;
  const middle = hole ? [s.say(percent(values[lead]), cx - hole, cy - 46, hole * 2, { font: '@heading', size: Math.min(58, hole * 0.5), weight: 700, align: 'center', v: 'middle', lh: 1.2 }, 62), s.say(c.labels[lead], cx - hole * 0.8, cy + 16, hole * 1.6, { size: 18, color: '@text2', align: 'center', lh: 1.25 }, 46)] : [];
  const n = values.length, row = Math.min(70, h / n), left = x + 2 * r + 56, size = Math.min(27, row * 0.46), top = y + (h - row * n) / 2, sums = Math.abs(total - 100) < 0.6 || c.unit === '%';
  const beats: Beat[] = [{ els: slices, effect: 'clock', ms: 1000, along: middle }];
  c.labels.forEach((label, i) => {
    const cyr = top + (i + 0.5) * row, value = sums ? number(values[i]) + (c.unit === '%' ? '' : '%') : `${number(values[i])} (${percent(values[i])})`, vw = s.width(value, { size, weight: 700 }) + 6, room = x + w - left - 34 - vw - 14;
    beats.push({ els: [s.round(left, cyr - 9, 20, 20, 6, shade(i)), s.say(label, left + 34, cyr - row / 2, Math.max(60, room), { size, v: 'middle', lh: 1.25 }, row), s.say(value, Math.min(x + w - vw, left + 34 + Math.max(60, Math.min(room, 330)) + 14), cyr - row / 2, vw, { size, weight: 700, v: 'middle' }, row)] });
  });
  return beats;
}
