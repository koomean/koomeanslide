import { ink } from '../home/templates/kit';
import { makeImage } from '../model/factory';
import type { Color, Rect, SlideElement } from '../model/types';
import { drawChart } from './chart';
import { drawDiagram } from './diagram';
import type { AiSlide, Issue, Item, Layout, Picture } from './read';
import { across, down, H, inset, W, type Say, type Sheet } from './sheet';
import type { Scene, Style } from './styles';

/** Things that come in together. `along` follows right behind them. */
export interface Beat { els: SlideElement[]; effect?: string; options?: Record<string, string | number>; ms?: number; along?: SlideElement[]; click?: boolean }
export interface Stored { id: string; w: number; h: number; vector: boolean }
export interface Job {
  s: Sheet; a: AiSlide; style: Style; scene: Scene;
  /** how many sections came before, this one included */
  part: number;
  stored(p: Picture | null): Stored | undefined;
  issue(code: Issue['code'], detail?: string): void;
}

const THAI = /[\u0e00-\u0e7f]/;
const HEAD: Say = { font: '@heading', lh: 1.28 };
/** Assistants are told that their own elements may start here, so a title above them stays shorter. */
const OWN_TOP = 134;
const lines = (...parts: string[]): string => parts.filter(Boolean).join('\n');

/* ---------------------------------------------------------------- shared */

/** Title and subtitle of an ordinary slide. Returns the room under them. */
function heading({ s, a, style, scene }: Job, width = scene.room.w - 110): Rect {
  const { x, y, w, h } = scene.room, high = a.elements.length ? OWN_TOP - y : 128;
  let top = y;
  if (a.title) {
    const size = s.fit([{ words: a.title, w: width, h: high }], { ...HEAD, weight: style.weight }, 46, 24), type = { ...HEAD, size, weight: style.weight }, words = s.phrased(a.title, width, type), el = s.say(words, x, y, s.balance(words, width, type), { ...type, color: scene.ink });
    top += el.h + 6;
  }
  if (a.subtitle) { const el = s.say(a.subtitle, x, top, width, { size: a.subtitle.length > 160 ? 21 : 25, color: scene.soft }); top += el.h + 6; }
  let foot = y + h;
  if (a.source) {
    const said = /^(source|ที่มา|แหล่ง|อ้างอิง|ref)/i.test(a.source) ? a.source : `${THAI.test(a.title + a.source) ? 'ที่มา' : 'Source'}: ${a.source}`;
    s.say(said, x, foot - 24, w - 120, { size: 17, color: scene.soft, v: 'bottom' }, 26); foot -= 42;
  }
  top += top > y ? 24 : 0;
  return { x, y: top, w, h: foot - top };
}

/** A picture, a box that waits for one, or a large icon. False when there is nothing to show. */
function art(job: Job, box: Rect, round = job.style.radius): SlideElement[] {
  const { s, a } = job, file = job.stored(a.picture);
  if (file) {
    if (file.vector) {
      const k = Math.min(box.w / file.w, box.h / file.h), w = file.w * k, h = file.h * k;
      return [s.add(makeImage(file.id, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h, { alt: a.picture!.describe }))];
    }
    const k = Math.max(box.w / file.w, box.h / file.h), w = box.w / (file.w * k), h = box.h / (file.h * k);
    return [s.add(makeImage(file.id, box.x, box.y, box.w, box.h, { alt: a.picture!.describe, crop: { x: (1 - w) / 2, y: (1 - h) / 2, w, h }, mask: { kind: 'preset', preset: 'roundRect', adj: { r: Math.min(0.5, round / Math.min(box.w, box.h)) } } }))];
  }
  const wants = !!a.picture?.describe;
  if (!wants && !s.has(a.icon)) return [];
  const back = s.mix('@accent1', '@bg', 0.8), cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2, name = s.has(a.icon) ? a.icon : 'image', size = r * 0.92;
  const out: SlideElement[] = wants ? [s.round(box.x, box.y, box.w, box.h, round, back), s.dot(cx, cy, r * 0.72, s.mix('@accent1', '@bg', 0.64))] : [s.dot(cx, cy, r * 0.94, back), s.dot(cx + r * 0.66, cy - r * 0.7, r * 0.17, '@accent2')];
  const drawn = s.icon(name, cx - size / 2, cy - size / 2, size, s.legible('@accent1', back, 2), 1.5);
  if (drawn) out.push(drawn);
  if (wants) { s.wanted(box, a.picture!.describe, back); job.issue('picture-wanted', a.picture!.describe); }
  return out;
}
/** Splits the room when there is something to show beside the words. */
function beside(job: Job, box: Rect): { text: Rect; beats: Beat[] } {
  const w = box.w * (job.stored(job.a.picture)?.vector ? 0.44 : 0.36), right = { x: box.x + box.w - w, y: box.y, w, h: Math.min(box.h, w * 1.25) }, els = art(job, right);
  return els.length ? { text: { ...box, w: box.w - w - 56 }, beats: [{ els, effect: 'zoomIn' }] } : { text: box, beats: [] };
}

/** Rows of points, one under the other, as large as they can be. */
export function rows(s: Sheet, items: Item[], box: Rect, o: { ink: Color; soft: Color; mark: Color; max?: number; min?: number; number?: boolean; round?: boolean }): Beat[] {
  const { max = 36, min = 17 } = o, icons = items.some(i => s.has(i.icon));
  const measure = (size: number) => { const gutter = icons || o.number ? size * 1.9 : size * 1.05, w = box.w - gutter, gap = size * 0.62; return { size, gutter, w, gap, hs: items.map(i => (i.title ? s.height(i.title, w, { size, weight: 700, lh: 1.35 }) : 0) + (i.text ? s.height(i.text, w, { size: i.title ? size * 0.82 : size, lh: 1.42 }) : 0)) }; };
  let m = measure(max);
  while (m.size > min && m.hs.reduce((a, b) => a + b, 0) + m.gap * (items.length - 1) > box.h) m = measure(m.size - 1);
  const used = m.hs.reduce((a, b) => a + b, 0), gap = Math.min(m.size * 1.2, Math.max(4, (box.h - used) / Math.max(1, items.length - 1)));
  let y = box.y;
  return items.map((item, i) => {
    const els: SlideElement[] = [], first = m.size * 1.42, x = box.x + m.gutter;
    if (o.number) els.push(s.say(String(i + 1), box.x, y, m.gutter - 8, { font: '@heading', size: m.size, weight: 700, color: o.mark, lh: 1.35 }));
    else if (s.has(item.icon)) els.push(s.icon(item.icon, box.x, y + (first - m.size * 1.2) / 2, m.size * 1.2, o.mark)!);
    else { const d = m.size * 0.36; els.push(o.round === false ? s.rect(box.x + 1, y + (first - d) / 2, d, d, o.mark) : s.dot(box.x + 1 + d / 2, y + first / 2, d / 2, o.mark)); }
    let at = y;
    if (item.title) { const el = s.say(item.title, x, at, m.w, { size: m.size, weight: 700, color: o.ink, lh: 1.35 }); els.push(el); at += el.h; }
    if (item.text) els.push(s.say(item.text, x, at, m.w, { size: item.title ? m.size * 0.82 : m.size, color: item.title ? o.soft : o.ink, lh: 1.42 }));
    y += m.hs[i] + gap;
    return { els };
  });
}
const plainRows = (job: Job, box: Rect, items = job.a.items, number = false): Beat[] =>
  rows(job.s, items, box, { ink: '@text', soft: '@text2', mark: job.s.legible(job.scene.mark, '@bg', 2), number, round: job.style.radius > 0 });

/* --------------------------------------------------------------- layouts */

function opening(job: Job): Beat[] {
  const { s, a, style, scene } = job, file = job.stored(a.picture), { room } = scene, section = a.layout === 'section', w = file ? Math.min(room.w, 660) : room.w;
  const more = lines(a.by, ...(a.layout === 'end' ? a.items.map(i => [i.title, i.text].filter(Boolean).join(': ')) : [])), under = lines(a.subtitle, a.text);
  const size = s.fit([{ words: a.title, w, h: room.h * (under ? 0.62 : 0.8) }], { ...HEAD, weight: style.weight, lh: 1.2 }, section ? 76 : 86, 40), type = { ...HEAD, size, weight: style.weight, lh: 1.2 }, title = s.phrased(a.title, w, type), tw = s.balance(title, w, type), th = s.height(title, tw, { ...HEAD, size, weight: style.weight, lh: 1.2 });
  const small = under ? s.fit([{ words: under, w, h: Math.max(60, room.h - th - 60) }], { lh: 1.45 }, 32, 19) : 30, uh = under ? s.height(under, w, { size: small }) + 20 : 0, mh = more ? s.height(more, w, { size: 24 }) + 26 : 0;
  let y = room.y + Math.max(0, (room.h - th - uh - mh) / 2);
  const beats: Beat[] = [];
  if (section && style.id !== 'classic') { const tag = String(job.part).padStart(2, '0'); beats.push({ els: [s.say(tag, room.x, y - 74, 200, { font: '@heading', size: 48, weight: 700, color: scene.mark, lh: 1.2 })] }); }
  if (a.title) { const el = s.say(title, room.x, y, tw, { ...type, color: scene.ink }); beats.push({ els: [el] }); y += el.h + 20; }
  if (under) { const el = s.say(under, room.x, y, w, { size: small, color: scene.soft }); beats.push({ els: [el] }); y += el.h + 26; }
  if (more) beats.push({ els: [s.say(more, room.x, y, w, { size: 24, weight: 600, color: scene.ink })] });
  if (file) beats.push({ els: file.vector ? art(job, { x: 800, y: 80, w: 420, h: 560 }) : art(job, { x: 780, y: 0, w: 500, h: H }, 0), effect: 'fade' });
  return beats;
}

function agenda(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), two = a.items.length > 5, cols = two ? across(box, 2, 64) : [box], half = Math.ceil(a.items.length / cols.length), mark = s.legible(scene.mark, '@bg', 2);
  const each = Math.min(104, box.h / half), size = s.fit(a.items.map(i => ({ words: lines(i.title, i.text), w: cols[0].w - 84, h: each - 14 })), { lh: 1.3 }, 33, 17);
  return a.items.map((item, i) => {
    const c = cols[Math.floor(i / half)], y = c.y + (i % half) * each, els: SlideElement[] = [];
    els.push(s.say(String(i + 1), c.x, y, 64, { font: '@heading', size: size * 1.5, weight: 700, color: mark, lh: 1.1, v: 'middle' }, each - 12));
    const has = item.title && item.text, el = s.say(item.title || item.text, c.x + 76, y, c.w - 76, { size, weight: 600, lh: 1.3, v: has ? 'bottom' : 'middle' }, has ? (each - 12) * 0.52 : each - 12);
    els.push(el);
    if (has) els.push(s.say(item.text, c.x + 76, y + (each - 12) * 0.52, c.w - 76, { size: size * 0.76, color: '@text2', lh: 1.3 }, (each - 12) * 0.48));
    if (i % half < half - 1 && i < a.items.length - 1) s.line(c.x, y + each - 6, c.x + c.w, y + each - 6, ink(s.mix('@text2', '@bg', 0.75), 1.5));
    return { els };
  });
}

function bullets(job: Job): Beat[] {
  const { s, a } = job, { text, beats } = beside(job, heading(job));
  let box = text;
  if (a.text) { const el = s.say(a.text, box.x, box.y, box.w, { size: 25, color: '@text2' }); beats.push({ els: [el] }); box = { ...box, y: box.y + el.h + 20, h: box.h - el.h - 20 }; }
  return [...beats.slice(1), ...plainRows(job, box), ...beats.slice(0, 1)];
}

function prose(job: Job): Beat[] {
  const { s, a } = job, { text, beats } = beside(job, heading(job)), w = Math.min(text.w, 1000), size = s.fit([{ words: a.text, w, h: text.h }], { lh: 1.6, gap: 14 }, 36, 17);
  return [...(a.text ? [{ els: [s.say(a.text, text.x, text.y, w, { size, lh: 1.6, gap: 14 })] }] : []), ...beats];
}

function cards(job: Job): Beat[] {
  const { s, a, style } = job, box = heading(job), n = a.items.length, cols = n <= 3 ? n : n === 4 ? 2 : 3, count = Math.ceil(n / cols), gap = 22, sideways = cols === 2 && count === 2, icons = a.items.some(i => s.has(i.icon));
  const cellW = (box.w - gap * (cols - 1)) / cols, pad = count === 1 ? 32 : 28, mark = count === 1 ? 84 : 60, tw = cellW - 2 * pad - (sideways && icons ? mark + 20 : 0), room = (box.h - gap * (count - 1)) / count, above = !sideways && icons ? mark + 18 : 0;
  const big = s.fit(a.items.map(i => ({ words: i.title || i.value, w: tw, h: 84 })), { ...HEAD, weight: 700 }, count === 1 ? 38 : 33, 19), most = Math.max(...a.items.map(i => (i.title || i.value ? s.height(i.title || i.value, tw, { ...HEAD, size: big, weight: 700 }) + 8 : 0)));
  const size = s.fit(a.items.map(i => ({ words: i.text, w: tw, h: room - 2 * pad - above - most })), { lh: 1.45 }, count === 1 ? 32 : 28, 14), need = 2 * pad + above + most + Math.max(...a.items.map(i => (i.text ? s.height(i.text, tw, { size, lh: 1.45 }) : 0)));
  const cell = Math.min(room, Math.max(need, Math.min(room, count === 1 ? 420 : 226))), drop = Math.min(40, (box.h - cell * count - gap * (count - 1)) / 3);
  return a.items.map((item, i) => {
    const row = Math.floor(i / cols), last = row === count - 1 ? n - row * cols : cols, x = box.x + (i % cols) * (cellW + gap) + (last < cols ? ((cols - last) * (cellW + gap)) / 2 : 0), y = box.y + drop + row * (cell + gap), els: SlideElement[] = [];
    const back: Color = '@bg2', hue = s.legible((['@accent1', '@accent2', '@accent3'] as const)[style.id === 'playful' ? i % 3 : 0], back, 2);
    els.push(s.round(x, y, cellW, cell, style.radius, back));
    if (s.has(item.icon)) { els.push(s.round(x + pad, y + pad, mark, mark, Math.min(style.radius, 14), hue), s.icon(item.icon, x + pad + mark * 0.21, y + pad + mark * 0.21, mark * 0.58, s.on(hue), 2)!); }
    const tx = x + pad + (sideways && icons ? mark + 20 : 0), ty = y + pad + above, name = item.title || item.value;
    if (name) els.push(s.say(name, tx, ty, tw, { ...HEAD, size: big, weight: 700, color: s.legible('@text', back) }));
    if (item.text) els.push(s.say(item.text, tx, ty + (name ? s.height(name, tw, { ...HEAD, size: big, weight: 700 }) + 8 : 0), tw, { size, lh: 1.45, color: name ? '@text2' : '@text' }));
    return { els };
  });
}

function columns(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.blocks.length, gap = 60, cells = across(box, n, gap), mark = s.legible(scene.mark, '@bg', 2);
  const top = Math.max(...a.blocks.map(b => (b.title ? s.height(b.title, cells[0].w - (s.has(b.icon) ? 52 : 0), { ...HEAD, size: 37, weight: 700 }) : 0)));
  const beats = a.blocks.map((b, i) => {
    const c = cells[i], els: SlideElement[] = [], icon = s.has(b.icon) ? 52 : 0;
    if (icon) els.push(s.icon(b.icon, c.x, c.y + 2, 40, mark)!);
    if (b.title) els.push(s.say(b.title, c.x + icon, c.y, c.w - icon, { ...HEAD, size: 37, weight: 700, color: mark }));
    let y = c.y + (top ? top + 16 : 0);
    if (b.text) { const h = b.items.length ? undefined : c.y + c.h - y, size = b.items.length ? 25 : s.fit(a.blocks.map(o => ({ words: o.text, w: c.w, h: c.y + c.h - y })), { lh: 1.55 }, 32, 16), el = s.say(b.text, c.x, y, c.w, { size, lh: 1.55 }, h); els.push(el); y += el.h + 14; }
    if (b.items.length) els.push(...rows(s, b.items, { ...c, y, h: c.y + c.h - y }, { ink: '@text', soft: '@text2', mark, max: 32, min: 15 }).flatMap(r => r.els));
    return { els };
  });
  const foot = Math.min(box.y + box.h, Math.max(box.y + 200, ...beats.flatMap(b => b.els.map(e => e.y + e.h))));
  cells.slice(1).forEach(c => s.line(c.x - gap / 2, box.y + 4, c.x - gap / 2, foot, ink(s.mix('@text2', '@bg', 0.7), 1.5)));
  return beats;
}

function steps(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, lots = n > 5 ? 2 : 1, per = Math.ceil(n / lots), hue = s.legible(scene.mark, '@bg', 2), r = lots > 1 ? 34 : 52, bands = down(box, lots, 24), out: Beat[] = [];
  const cells = bands.flatMap(b => across(b, per, 28)).slice(0, n), tw = cells[0].w, big = s.fit(a.items.map(i => ({ words: i.title, w: tw, h: 72 })), { ...HEAD, weight: 700 }, 36, 17), th = Math.max(...a.items.map(i => (i.title ? s.height(i.title, tw, { ...HEAD, size: big, weight: 700 }) + 6 : 0)));
  const size = s.fit(a.items.map(i => ({ words: i.text, w: tw, h: cells[0].h - 2 * r - 24 - th })), { lh: 1.45 }, 31, 14);
  // A row that leaves much of the slide empty sits a little lower.
  const need = 2 * r + 24 + th + Math.max(...a.items.map(i => (i.text ? s.height(i.text, tw, { size, lh: 1.45 }) : 0))), drop = lots === 1 ? Math.min(110, Math.max(0, (box.h - need) * 0.4)) : 0;
  a.items.forEach((item, i) => {
    const c = cells[i], y = c.y + drop, els: SlideElement[] = [], next = cells[i + 1];
    if (next && next.y === c.y) els.push(s.line(c.x + 2 * r + 12, y + r, next.x - 12, y + r, ink(s.mix(hue, '@bg', 0.45), 4), { endHead: 'triangle' }));
    els.push(s.dot(c.x + r, y + r, r, hue));
    const inside = s.has(item.icon) ? s.icon(item.icon, c.x + r * 0.45, y + r * 0.45, r * 1.1, s.on(hue), 2.2)! : s.say(item.when && item.when.length < 4 ? item.when : String(i + 1), c.x, y, 2 * r, { font: '@heading', size: r * 0.95, weight: 700, color: s.on(hue), align: 'center', v: 'middle', lh: 1.1 }, 2 * r);
    els.push(inside);
    let at = y + 2 * r + 20;
    if (item.title) { const el = s.say(item.title, c.x, at, tw, { ...HEAD, size: big, weight: 700 }); els.push(el); at += el.h + 6; }
    if (item.text) els.push(s.say(item.text, c.x, at, tw, { size, lh: 1.45, color: item.title ? '@text2' : '@text' }));
    out.push({ els });
  });
  return out;
}

function timeline(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, hue = s.legible(scene.mark, '@bg', 2), split = n > 3, slot = box.w / n, mid = split ? box.y + box.h / 2 : box.y + 74, tw = split ? Math.min(330, slot * 2 - 40) : slot - 36, room = split ? box.h / 2 - 34 : box.h - 100;
  s.line(box.x, mid, box.x + box.w, mid, ink(s.mix(hue, '@bg', 0.55), 6), {}, 'axis');
  const text = (i: Item) => lines(i.title && `**${i.title}**`, i.text), size = s.fit(a.items.map(i => ({ words: text(i), w: tw, h: room - 52 })), { lh: 1.4 }, 30, 14);
  return a.items.map((item, i) => {
    const up = split && i % 2 === 0, x = Math.min(box.x + i * slot, box.x + box.w - tw), els: SlideElement[] = [s.dot(box.x + i * slot + 13, mid, 13, hue, { stroke: ink('@bg', 4) })];
    const when = item.when || item.value || String(i + 1), body = text(item), bh = body ? s.height(body, tw, { size, lh: 1.4 }) : 0, y = up ? mid - 26 - bh - 50 : split ? mid + 24 : mid - 76;
    els.push(s.say(when, x, y, tw, { font: '@heading', size: 37, weight: 700, color: hue, lh: 1.25 }, 48));
    if (body) els.push(s.say(body, x, split ? y + 50 : mid + 30, tw, { size, lh: 1.4 }));
    return { els };
  });
}

function compare(job: Job): Beat[] {
  const { s, a, style } = job;
  let box = heading(job);
  const verdict = a.text, vh = verdict ? s.height(verdict, box.w, { size: 25, weight: 600 }) + 20 : 0;
  box = { ...box, h: box.h - vh };
  const beats: Beat[] = across(box, a.blocks.length, 24).map((c, i) => {
    const strong = i === a.blocks.length - 1, back: Color = strong ? '@accent1' : '@bg2', color = s.on(back), soft = strong ? s.see(color, 0.86) : '@text2', b = a.blocks[i], pad = 32, els: SlideElement[] = [s.round(c.x, c.y, c.w, c.h, style.radius, back)];
    const icon = s.has(b.icon) ? 48 : 0, inner = inset(c, pad);
    if (icon) els.push(s.icon(b.icon, inner.x, inner.y + 2, 36, color)!);
    let y = inner.y;
    if (b.title) { const el = s.say(b.title, inner.x + icon, y, inner.w - icon, { ...HEAD, size: 36, weight: 700, color }); els.push(el); y += el.h + 14; }
    const rest = { ...inner, y, h: inner.y + inner.h - y };
    if (b.text) { const el = s.say(b.text, rest.x, y, rest.w, { size: s.fit([{ words: b.text, w: rest.w, h: b.items.length ? 120 : rest.h }], {}, 28, 15), color: soft }); els.push(el); rest.y += el.h + 14; rest.h -= el.h + 14; }
    if (b.items.length) els.push(...rows(s, b.items, rest, { ink: color, soft, mark: strong ? color : s.legible('@accent1', back, 2), max: 31, min: 15 }).flatMap(r => r.els));
    return { els };
  });
  if (verdict) beats.push({ els: [s.say(verdict, box.x, box.y + box.h + 16, box.w, { size: 25, weight: 600, align: 'center' })] });
  return beats;
}

function numbers(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, hue = s.legible(scene.mark, '@bg', 2.4), value = (i: Item) => i.value || i.when || i.title;
  const long = (size: number, w: number) => a.items.every(i => s.width(value(i), { font: '@heading', size, weight: 700 }) <= w);
  if (n === 1) {
    const [item] = a.items, w = box.w; let size = 250;
    while (size > 60 && !long(size, w)) size -= 6;
    const h = size * 1.18, y = box.y + Math.max(0, (box.h - h - 150) / 3), label = item.value ? item.title : '', out: Beat[] = [{ els: [s.say(value(item), box.x, y, w, { font: '@heading', size, weight: 700, color: hue, lh: 1.15 }, h)], effect: 'zoomIn' }];
    if (label) out.push({ els: [s.say(label, box.x, y + h + 4, w, { size: 36, weight: 700 })] });
    const under = lines(item.text, a.text);
    if (under) out.push({ els: [s.say(under, box.x, y + h + (label ? 64 : 10), Math.min(w, 900), { size: 24, color: '@text2' }, box.y + box.h - (y + h + (label ? 64 : 10)))] });
    return out;
  }
  const cols = n === 4 ? 2 : Math.min(3, n), cells = down(box, Math.ceil(n / cols), 30).flatMap(b => across(b, cols, 56)).slice(0, n), w = cells[0].w, h = cells[0].h;
  let size = n <= 3 ? 132 : 92;
  while (size > 34 && !long(size, w)) size -= 2;
  const under = () => s.fit(a.items.map(i => ({ words: lines(i.value ? i.title && `**${i.title}**` : '', i.text), w, h: h - size * 1.25 - 16 })), { lh: 1.42 }, 32, 14);
  let small = under();
  while (small < 24 && size > 56) { size -= 6; small = under(); }
  const drop = n <= 3 ? Math.min(100, h * 0.17) : 0;
  return a.items.map((item, i) => {
    const c = cells[i], y = c.y + drop, body = lines(item.value ? item.title && `**${item.title}**` : '', item.text), els: SlideElement[] = [];
    if (i % cols) s.line(c.x - 28, y + 10, c.x - 28, Math.min(c.y + c.h, y + size * 1.25 + 130), ink(s.mix('@text2', '@bg', 0.7), 1.5));
    els.push(s.say(value(item), c.x, y, w, { font: '@heading', size, weight: 700, color: hue, lh: 1.15 }, size * 1.2));
    if (body) els.push(s.say(body, c.x, y + size * 1.2 + 10, w, { size: small, lh: 1.42 }));
    return { els };
  });
}

function chart(job: Job): Beat[] {
  const { s, a } = job, box = heading(job), side = lines(a.text), has = side || a.items.length, w = has ? box.w * 0.64 : box.w, beats = drawChart(s, a.chart!, { ...box, w });
  if (!has) return beats;
  let rest: Rect = { x: box.x + w + 52, y: box.y + 10, w: box.w - w - 52, h: box.h - 10 };
  if (side) { const size = s.fit([{ words: side, w: rest.w, h: a.items.length ? rest.h * 0.5 : rest.h }], { lh: 1.5 }, 31, 16), el = s.say(side, rest.x, rest.y, rest.w, { size, lh: 1.5 }); beats.push({ els: [el] }); rest = { ...rest, y: rest.y + el.h + 20, h: rest.h - el.h - 20 }; }
  return a.items.length ? [...beats, ...plainRows(job, rest)] : beats;
}

function table(job: Job): Beat[] {
  const { s, a, scene, style } = job;
  let box = heading(job);
  const { head, rows: body } = a.table!, all = head.length ? [head, ...body] : body, n = all[0].length, pad = 14, foot = a.text ? s.height(a.text, box.w, { size: 21 }) + 18 : 0;
  box = { ...box, h: box.h - foot };
  let size = 30, widths: number[] = [], heights: number[] = [];
  for (; size >= 12; size--) {
    // Columns are as wide as what they hold asks for, and long ones share what is left.
    const want = Array.from({ length: n }, (_, i) => Math.min(460, Math.max(60, ...all.map((r, k) => s.width(r[i], { size, weight: k ? 400 : 700 })))) + 2 * pad), sum = want.reduce((x, y) => x + y, 0);
    widths = want.map(v => (v / sum) * box.w);
    heights = all.map((r, k) => Math.max(...r.map((c, i) => (c ? s.height(c, widths[i] - 2 * pad, { size, lh: 1.32, weight: k || !head.length ? 400 : 700 }) : 0))) + (size > 23 ? 20 : 12));
    if (heights.reduce((x, y) => x + y, 0) <= box.h) break;
  }
  const used = heights.reduce((x, y) => x + y, 0), extra = Math.min(30, Math.max(0, (box.h - used) / all.length)), figures = Array.from({ length: n }, (_, i) => i > 0 && body.every(r => !r[i] || /^[-+−]?[\d.,\s]+\s*(%|°C|฿)?$/.test(r[i])));
  let y = box.y;
  const beats = all.map((r, k): Beat => {
    const top = head.length > 0 && k === 0, h = heights[k] + extra, back: Color = top ? '@accent1' : k % 2 ? '@bg2' : '@bg', color = top ? s.on(back) : '@text', els: SlideElement[] = [s.round(box.x, y, box.w, h, top ? Math.min(style.radius, 10) : 0, back)];
    let x = box.x;
    r.forEach((c, i) => { if (c) els.push(s.say(c, x + pad, y, widths[i] - 2 * pad, { size, lh: 1.32, v: 'middle', color, weight: top || i === 0 ? 700 : 400, align: figures[i] ? 'right' : 'left' }, h)); x += widths[i]; });
    y += h;
    return { els: [s.together(els)] };
  });
  if (a.text) beats.push({ els: [s.say(a.text, box.x, y + 14, box.w, { size: 21, color: scene.soft })] });
  return beats;
}

function quote(job: Job): Beat[] {
  const { s, a, scene, style } = job, said = (a.text || a.title).replace(/^["“”']+|["“”']+$/g, ''), { room } = scene, full = Math.min(room.w, 1040), size = s.fit([{ words: said, w: full, h: 330 }], { ...HEAD, weight: 600, lh: 1.4 }, 62, 26), words = s.phrased(said, full, { ...HEAD, size, weight: 600, lh: 1.4 }), w = s.balance(words, full, { ...HEAD, size, weight: 600, lh: 1.4 }), h = s.height(words, w, { ...HEAD, size, weight: 600, lh: 1.4 }), y = room.y + Math.max(110, (room.h - h - 60) / 2);
  const out: Beat[] = [{ els: [s.say('“', room.x - 8, y - 130, 200, { font: 'Trirong', size: 220, weight: 700, color: s.legible(scene.mark, '@bg', 2), lh: 1 }, 170)], effect: 'fade' }, { els: [s.say(words, room.x, y, w, { ...HEAD, size, weight: style.weight >= 600 ? 600 : 400, lh: 1.4 })] }];
  const by = a.by || (a.text ? a.title : '') || a.subtitle;
  if (by) out.push({ els: [s.say(by, room.x, y + h + 24, full, { size: 27, weight: 600, color: s.legible(scene.mark, '@bg') })] });
  return out;
}

function picture(job: Job): Beat[] {
  const { s, a, scene, style } = job, file = job.stored(a.picture);
  if (a.side === 'full' && file && !file.vector) {
    const els = art(job, { x: 0, y: 0, w: W, h: H }, 0), words = lines(a.text), w = 760, size = s.fit([{ words: a.title, w, h: 110 }], { ...HEAD, weight: style.weight }, 44, 26), th = a.title ? s.height(a.title, w, { ...HEAD, size, weight: style.weight }) : 0, bh = words ? s.height(words, w, { size: 22 }) + 8 : 0;
    const panel = s.rect(0, H - th - bh - 104, w + 144, th + bh + 56, '@bg'), out: SlideElement[] = [panel];
    if (a.title) out.push(s.say(a.title, 72, H - th - bh - 76, w, { ...HEAD, size, weight: style.weight }));
    if (words) out.push(s.say(words, 72, H - bh - 68, w, { size: 22, color: '@text2' }));
    return [{ els, effect: 'fade' }, { els: th + bh ? out : [] }];
  }
  const left = a.side === 'left', half = file?.vector && file.w > file.h * 1.15 ? 660 : 540, box: Rect = { x: left ? 0 : W - half, y: 0, w: half, h: H }, els = file?.vector ? art(job, inset(box, 44, 80)) : art(job, box, 0), show = els.length > 0;
  const inner: Job = { ...job, scene: { ...scene, room: show ? { x: left ? half + 60 : scene.room.x, y: 110, w: W - half - 60 - (left ? 72 : scene.room.x), h: H - 180 } : scene.room } }, rest = heading(inner, inner.scene.room.w), beats: Beat[] = [];
  let at = rest;
  if (a.text) { const size = s.fit([{ words: a.text, w: at.w, h: a.items.length ? at.h * 0.5 : at.h }], { lh: 1.55, gap: 10 }, 29, 16), el = s.say(a.text, at.x, at.y, at.w, { size, lh: 1.55, gap: 10 }); beats.push({ els: [el] }); at = { ...at, y: at.y + el.h + 22, h: at.h - el.h - 22 }; }
  if (a.items.length) beats.push(...plainRows(inner, at));
  return show ? [{ els, effect: 'fade' }, ...beats] : beats;
}

function quiz(job: Job): Beat[] {
  const { s, a, style } = job, box = heading(job), n = a.items.length, letters = THAI.test(a.title + a.items[0]?.text) ? 'กขคงจฉ' : 'ABCDEF', explain = a.text, eh = explain ? Math.min(150, s.height(explain, box.w, { size: 25 }) + 24) : 0;
  const area = { ...box, h: box.h - eh }, count = Math.ceil(n / 2), cells = down({ ...area, h: Math.min(area.h, count * 176) }, count, 20).flatMap(b => across(b, 2, 24)), words = (i: Item) => lines(i.title, i.text), size = s.fit(a.items.map(i => ({ words: words(i), w: cells[0].w - 130, h: cells[0].h - 24 })), { lh: 1.35 }, 34, 16);
  const tile = (i: number, back: Color, mark: Color): SlideElement[] => {
    const c = cells[i], color = s.on(back), r = Math.min(26, c.h * 0.3);
    return [s.round(c.x, c.y, c.w, c.h, style.radius, back), s.dot(c.x + 28 + r, c.y + c.h / 2, r, mark), s.say(letters[i], c.x + 28, c.y + c.h / 2 - r, 2 * r, { font: '@heading', size: r, weight: 700, color: s.on(mark), align: 'center', v: 'middle', lh: 1.1 }, 2 * r), s.say(words(a.items[i]), c.x + 46 + 2 * r, c.y, c.w - 130, { size, lh: 1.35, v: 'middle', color }, c.h)];
  };
  const beats: Beat[] = a.items.map((_, i) => ({ els: tile(i, '@bg2', s.legible('@accent1', '@bg2', 2)) }));
  // The answer lies over its choice and shows with a click.
  const right = a.answer >= 0 && a.answer < n ? [s.together(tile(a.answer, '@accent1', s.on('@accent1')))] : [], told = explain ? [s.say(explain, box.x, cells[n - 1].y + cells[n - 1].h + 20, box.w, { size: 25 }, eh - 20)] : [];
  if (right.length || told.length) beats.push({ els: right.length ? right : told, effect: 'fade', click: true, along: right.length ? told : [] });
  return beats;
}

const diagram = (job: Job): Beat[] => {
  const { s, a, scene, style } = job, box = heading(job);
  let room = box; const beats: Beat[] = [];
  if (a.text) { const el = s.say(a.text, box.x, box.y, box.w, { size: 22, color: '@text2' }); beats.push({ els: [el] }); room = { ...box, y: box.y + el.h + 16, h: box.h - el.h - 16 }; }
  return [...beats, ...drawDiagram(s, a, room, s.legible(scene.mark, '@bg', 2), style.radius)];
};

const free = (job: Job): Beat[] => { if (job.a.title) heading(job); return []; };

export const DRAW: Record<Layout, (job: Job) => Beat[]> = {
  cover: opening, section: opening, end: opening, agenda, bullets, text: prose, cards, columns, steps, timeline, compare, numbers, chart, table, quote, picture, diagram, quiz, free,
};
/** The most things that stay easy to read on one slide. The rest goes on the next. */
export const MOST: Partial<Record<Layout, number>> = { agenda: 10, bullets: 7, cards: 6, steps: 8, timeline: 6, numbers: 6, diagram: 6, quiz: 6 };
export const MOST_ROWS = 9;
