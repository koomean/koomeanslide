import { ink } from '../home/templates/kit';
import { makeImage } from '../model/factory';
import type { Color, ImageElement, Rect, SlideElement } from '../model/types';
import { drawChart } from './chart';
import { drawDiagram } from './diagram';
import type { AiSlide, Block, Issue, Item, Layout, Picture } from './read';
import { across, down, H, inset, W, type Say, type Sheet } from './sheet';
import type { Scene, Style } from './styles';

/** Things that come in together. `along` follows right behind them. */
export interface Beat { els: SlideElement[]; effect?: string; options?: Record<string, string | number>; ms?: number; along?: SlideElement[]; click?: boolean }
export interface Stored { id: string; w: number; h: number; vector: boolean }
export interface Job {
  s: Sheet; a: AiSlide; style: Style; scene: Scene;
  /** how many sections came before, this one included */
  part: number;
  /** the smallest type this slide may use */
  least: number;
  stored(p: Picture | null): Stored | undefined;
  /** Tells that the words do not fit, not even at the smallest size. */
  crowded(): void;
  issue(code: Issue['code'], detail?: string): void;
  /** links to the slide that was the nth in the answer, whose id is known when all are drawn */
  links: { link: { type: 'slide'; slideId: string }; n: number }[];
}

const THAI = /[\u0e00-\u0e7f]/;
const HEAD: Say = { font: '@heading', lh: 1.28 };
/** Assistants are told that their own elements may start here, so a title above them stays shorter. */
const OWN_TOP = 134;
const lines = (...parts: string[]): string => parts.filter(Boolean).join('\n');
const inOne = (i: Item): string => [i.title, i.text].filter(Boolean).join(': ');

/* ---------------------------------------------------------------- shared */

/** The largest size, from `max` down, at which all of these words fit their rooms. */
function sized(job: Job, texts: { words: string; w: number; h: number }[], type: Say, max: number): number {
  const size = job.s.fit(texts, type, max, job.least - 1);
  if (size < job.least) job.crowded();
  return Math.max(size, job.least);
}

const sourceOf = (a: AiSlide): string => (!a.source || /^(source|ที่มา|แหล่ง|อ้างอิง|ref)/i.test(a.source) ? a.source : `${THAI.test(a.title + a.source) ? 'ที่มา' : 'Source'}: ${a.source}`);
/** Where the facts come from, at the foot of the room. Returns the height it takes. */
function sourced({ s, a, scene: { room, soft } }: Job, width = room.w - 120): number {
  if (!a.source) return 0;
  const said = sourceOf(a), h = Math.max(26, s.height(said, width, { size: 17 }));
  s.say(said, room.x, room.y + room.h + 2 - h, width, { size: 17, color: soft, v: 'bottom' }, h);
  return h + 16;
}

/** Title and subtitle of an ordinary slide. Returns the room under them. */
function heading(job: Job, width = job.scene.room.w - 110): Rect {
  const { s, a, style, scene } = job;
  const { x, y, w, h } = scene.room, high = a.elements.length ? OWN_TOP - y : 128;
  let top = y;
  if (a.title) {
    const size = s.fit([{ words: a.title, w: width, h: high }], { ...HEAD, weight: style.weight }, 46, 24), type = { ...HEAD, size, weight: style.weight }, words = s.phrased(a.title, width, type), el = s.say(words, x, y, s.balance(words, width, type), { ...type, color: scene.ink });
    top += el.h + 6;
  }
  if (a.subtitle) { const el = s.say(a.subtitle, x, top, width, { size: a.subtitle.length > 160 ? 21 : 25, color: scene.soft }); top += el.h + 6; }
  top += top > y ? 24 : 0;
  return { x, y: top, w, h: y + h - sourced(job) - top };
}

/** A picture in a box. Drawings are shown whole, photos fill it. */
export function framed(file: Stored, box: Rect, round: number, alt: string): ImageElement {
  if (file.vector) {
    const k = Math.min(box.w / file.w, box.h / file.h), w = file.w * k, h = file.h * k;
    return makeImage(file.id, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h, { alt });
  }
  const k = Math.max(box.w / file.w, box.h / file.h), w = box.w / (file.w * k), h = box.h / (file.h * k);
  // What matters in an upright photo, such as a face, is above its middle.
  return makeImage(file.id, box.x, box.y, box.w, box.h, { alt, crop: { x: (1 - w) / 2, y: (1 - h) * (file.h > file.w ? 0.3 : 0.4), w, h }, mask: { kind: 'preset', preset: 'roundRect', adj: { r: Math.min(0.5, round / Math.min(box.w, box.h)) } } });
}

/** A picture, a box that waits for one, or a large icon. False when there is nothing to show. */
export function art(job: Job, box: Rect, round = job.style.radius): SlideElement[] {
  const { s, a } = job, file = job.stored(a.picture);
  if (file) return [s.add(framed(file, box, round, a.picture!.describe))];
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
export function rows(job: Job, items: Item[], box: Rect, o: { ink: Color; soft: Color; mark: Color; max?: number; number?: boolean; round?: boolean }): Beat[] {
  const { s, least } = job, icons = items.some(i => s.has(i.icon)), under = (size: number) => Math.max(least, size * 0.82);
  const measure = (size: number) => { const gutter = icons || o.number ? size * 1.9 : size * 1.05, w = box.w - gutter, gap = size * 0.62; return { size, gutter, w, gap, hs: items.map(i => (i.title ? s.height(i.title, w, { size, weight: 700, lh: 1.35 }) : 0) + (i.text ? s.height(i.text, w, { size: i.title ? under(size) : size, lh: 1.42 }) : 0)) }; }, full = () => m.hs.reduce((a, b) => a + b, 0) + m.gap * (items.length - 1) > box.h;
  let m = measure(o.max ?? 36);
  while (m.size > least && full()) m = measure(m.size - 1);
  const used = m.hs.reduce((a, b) => a + b, 0), gap = Math.min(m.size * 1.2, Math.max(4, (box.h - used) / Math.max(1, items.length - 1)));
  if (used + 8 * (items.length - 1) > box.h) job.crowded();
  let y = box.y;
  return items.map((item, i) => {
    const els: SlideElement[] = [], first = m.size * 1.42, x = box.x + m.gutter;
    if (o.number) els.push(s.say(String(i + 1), box.x, y, m.gutter - 8, { font: '@heading', size: m.size, weight: 700, color: o.mark, lh: 1.35 }));
    else if (s.has(item.icon)) els.push(s.icon(item.icon, box.x, y + (first - m.size * 1.2) / 2, m.size * 1.2, o.mark)!);
    else { const d = m.size * 0.36; els.push(o.round === false ? s.rect(box.x + 1, y + (first - d) / 2, d, d, o.mark) : s.dot(box.x + 1 + d / 2, y + first / 2, d / 2, o.mark)); }
    let at = y;
    if (item.title) { const el = s.say(item.title, x, at, m.w, { size: m.size, weight: 700, color: o.ink, lh: 1.35 }); els.push(el); at += el.h; }
    if (item.text) els.push(s.say(item.text, x, at, m.w, { size: item.title ? under(m.size) : m.size, color: item.title ? o.soft : o.ink, lh: 1.42 }));
    y += m.hs[i] + gap;
    return { els };
  });
}
const plainRows = (job: Job, box: Rect, items = job.a.items, number = false): Beat[] =>
  rows(job, items, box, { ink: '@text', soft: '@text2', mark: job.s.legible(job.scene.mark, '@bg', 2), number, round: job.style.radius > 0 });

/* --------------------------------------------------------------- layouts */

function opening(job: Job): Beat[] {
  const { s, a, style, scene } = job, file = job.stored(a.picture), section = a.layout === 'section', w = file ? Math.min(scene.room.w, 660) : scene.room.w, room = { ...scene.room, h: scene.room.h - sourced(job, w) };
  const more = lines(a.by, ...(a.layout === 'end' ? a.items.map(inOne) : [])), under = lines(a.subtitle, a.text);
  const size = s.whole(a.title, w, { ...HEAD, weight: style.weight }, s.fit([{ words: a.title, w, h: room.h * (under ? 0.62 : 0.8) }], { ...HEAD, weight: style.weight, lh: 1.2 }, section ? 76 : 86, 40)), type = { ...HEAD, size, weight: style.weight, lh: 1.2 }, title = s.phrased(a.title, w, type), tw = s.balance(title, w, type), th = s.height(title, tw, { ...HEAD, size, weight: style.weight, lh: 1.2 });
  const small = under ? s.fit([{ words: under, w, h: Math.max(60, room.h - th - 60) }], { lh: 1.45 }, 32, Math.min(19, job.least)) : 30, uh = under ? s.height(under, w, { size: small }) + 20 : 0;
  const last = s.fit([{ words: more, w, h: Math.max(40, room.h - th - uh) }], { weight: 600 }, 24, job.least), mh = more ? s.height(more, w, { size: last, weight: 600 }) + 26 : 0;
  if (th + uh + mh > room.h + (a.source ? 0 : 26)) job.crowded();
  let y = room.y + Math.max(0, (room.h - th - uh - mh) / 2);
  const beats: Beat[] = [];
  if (section && style.id !== 'classic') { const tag = String(job.part).padStart(2, '0'); beats.push({ els: [s.say(tag, room.x, y - 74, 200, { font: '@heading', size: 48, weight: 700, color: scene.mark, lh: 1.2 })] }); }
  if (a.title) { const el = s.say(title, room.x, y, tw, { ...type, color: scene.ink }); beats.push({ els: [el] }); y += el.h + 20; }
  if (under) { const el = s.say(under, room.x, y, w, { size: small, color: scene.soft }); beats.push({ els: [el] }); y += el.h + 26; }
  if (more) beats.push({ els: [s.say(more, room.x, y, w, { size: last, weight: 600, color: scene.ink })] });
  if (file) beats.push({ els: file.vector ? art(job, { x: 800, y: 80, w: 420, h: 560 }) : art(job, { x: 780, y: 0, w: 500, h: H }, 0), effect: 'fade' });
  return beats;
}

/** The number a thing is counted by. On a slide that goes on from the one before, it comes with the thing. */
const nth = (item: Item, i: number): string => (item.when && item.when.length < 4 ? item.when : String(i + 1));

function agenda(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), two = a.items.length > 5, cols = two ? across(box, 2, 64) : [box], half = Math.ceil(a.items.length / cols.length), mark = s.legible(scene.mark, '@bg', 2);
  const each = Math.min(104, box.h / half), tall = each - 12, tw = cols[0].w - 76, both = a.items.some(i => i.title && i.text);
  const parts = (i: Item, size: number) => [s.height(i.title || i.text, tw, { size, weight: 600, lh: 1.3 }), i.title && i.text ? s.height(i.text, tw, { size: Math.max(job.least, size * 0.76), lh: 1.3 }) : 0];
  let size = s.fit(a.items.map(i => ({ words: lines(i.title, i.text), w: tw - 8, h: tall - 2 })), { lh: 1.3 }, 33, both ? 22 : job.least);
  const full = () => a.items.some(i => { const [name, text] = parts(i, size); return name + text > tall; });
  while (size > job.least && full()) size--;
  if (full()) job.crowded();
  return a.items.map((item, i) => {
    const c = cols[Math.floor(i / half)], y = c.y + (i % half) * each, els: SlideElement[] = [];
    els.push(s.say(nth(item, i), c.x, y, 64, { font: '@heading', size: size * 1.5, weight: 700, color: mark, lh: 1.1, v: 'middle' }, tall));
    const [name, text] = parts(item, size), top = text ? Math.max(name, Math.min(tall * 0.52, tall - text)) : tall;
    els.push(s.say(item.title || item.text, c.x + 76, y, tw, { size, weight: 600, lh: 1.3, v: text ? 'bottom' : 'middle' }, top));
    if (text) els.push(s.say(item.text, c.x + 76, y + top, tw, { size: Math.max(job.least, size * 0.76), color: '@text2', lh: 1.3 }, Math.max(text, tall * 0.48)));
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
  const { s, a } = job, { text, beats } = beside(job, heading(job)), w = Math.min(text.w, 1000), size = sized(job, [{ words: a.text, w, h: text.h }], { lh: 1.6, gap: 14 }, 36);
  return [...(a.text ? [{ els: [s.say(a.text, text.x, text.y, w, { size, lh: 1.6, gap: 14 })] }] : []), ...beats];
}

/** Between the edge of a card and the photo on it. */
const RIM = 10;
function cards(job: Job): Beat[] {
  const { s, a, style } = job, box = heading(job), n = a.items.length, cols = n <= 3 ? n : n === 4 ? 2 : 3, count = Math.ceil(n / cols), gap = 22, sideways = cols === 2 && count === 2, photos = a.items.map(i => job.stored(i.picture ?? null)), shown = photos.some(Boolean), icons = !shown && a.items.some(i => s.has(i.icon));
  const cellW = (box.w - gap * (cols - 1)) / cols, room = (box.h - gap * (count - 1)) / count, bold: Say = { ...HEAD, weight: 700 };
  const plan = (tight: boolean) => {
    const pad = tight ? 22 : count === 1 && !shown ? 32 : shown ? 24 : 28, mark = tight ? 44 : count === 1 ? 84 : 60, beside = icons && (tight || sideways) ? mark + (tight ? 14 : 20) : 0;
    // Photos stand at the top of the cards, or at their left where the cards are wide.
    const pw = shown && sideways ? Math.min(cellW * 0.36, room - 2 * RIM) : 0, ph = shown && !sideways ? room * (tight ? 0.36 : count === 1 ? 0.46 : 0.42) : 0;
    const aside = beside + (pw && pw + RIM - pad + 22), above = icons && !beside ? mark + 18 : ph && ph + RIM - pad + 16, nw = cellW - 2 * pad - aside, tw = tight && !shown ? cellW - 2 * pad : nw;
    const big = s.fit(a.items.map(i => ({ words: i.title || i.value, w: nw, h: tight ? 62 : 84 })), bold, tight ? 25 : count === 1 ? 38 : 33, 19);
    // The icon and the name together, down to where the text begins.
    const heads = a.items.map(i => { const name = i.title || i.value; return Math.max(above + (name ? s.height(name, nw, { ...bold, size: big }) + 8 : 0), tight && icons ? mark + 8 : 0); }), most = Math.max(...heads);
    const size = s.fit(a.items.map(i => ({ words: i.text, w: tw, h: room - 2 * pad - most })), { lh: 1.45 }, tight ? 22 : count === 1 ? 32 : 28, job.least - 1);
    return { pad, mark, aside, above, nw, tw, big, heads, size, pw, ph, need: 2 * pad + most + Math.max(...a.items.map(i => (i.text ? s.height(i.text, tw, { size, lh: 1.45 }) : 0))) };
  };
  // With many words the icon stands small beside the name, and the text runs below both.
  let p = plan(false), tight = p.size < 18;
  if (tight) p = plan(true);
  if (p.size < job.least) job.crowded();
  const { pad, mark, aside, nw, tw, big, need, pw } = p, size = Math.max(p.size, job.least);
  const cell = Math.min(room, Math.max(need, Math.min(room, count === 1 ? 420 : 226))), spare = p.ph ? Math.min(cell - need, cell * 0.2) : 0, ph = p.ph + spare, above = p.above + spare, heads = p.heads.map(h => h + spare), drop = Math.min(40, (box.h - cell * count - gap * (count - 1)) / 3);
  return a.items.map((item, i) => {
    const row = Math.floor(i / cols), last = row === count - 1 ? n - row * cols : cols, x = box.x + (i % cols) * (cellW + gap) + (last < cols ? ((cols - last) * (cellW + gap)) / 2 : 0), y = box.y + drop + row * (cell + gap), els: SlideElement[] = [];
    const back: Color = '@bg2', hue = s.legible((['@accent1', '@accent2', '@accent3'] as const)[style.id === 'playful' ? i % 3 : 0], back, 2);
    els.push(s.round(x, y, cellW, cell, style.radius, back));
    if (shown) {
      const place: Rect = pw ? { x: x + RIM, y: y + RIM, w: pw, h: cell - 2 * RIM } : { x: x + RIM, y: y + RIM, w: cellW - 2 * RIM, h: ph }, file = photos[i], round = Math.max(0, style.radius - RIM / 2);
      if (!file || file.vector) els.push(s.round(place.x, place.y, place.w, place.h, round, s.mix(hue, back, 0.82)));
      if (file) els.push(s.add(framed(file, file.vector ? inset(place, 10) : place, round, item.picture!.describe)));
      else { const size = Math.min(place.w, place.h) * 0.5, icon = s.icon(s.has(item.icon) ? item.icon : 'image', place.x + (place.w - size) / 2, place.y + (place.h - size) / 2, size, hue, 1.6); if (icon) els.push(icon); }
    } else if (s.has(item.icon)) { els.push(s.round(x + pad, y + pad, mark, mark, Math.min(style.radius, 14), hue), s.icon(item.icon, x + pad + mark * 0.21, y + pad + mark * 0.21, mark * 0.58, s.on(hue), 2)!); }
    const name = item.title || item.value, middle = tight && icons ? Math.max(0, (heads[i] - 8 - s.height(name, nw, { ...bold, size: big })) / 2) : 0;
    if (name) els.push(s.say(name, x + pad + aside, y + pad + above + middle, nw, { ...bold, size: big, color: s.legible('@text', back) }));
    if (item.text) els.push(s.say(item.text, x + pad + (tight && !shown ? 0 : aside), y + pad + (tight ? Math.max(...heads) : heads[i]), tw, { size, lh: 1.45, color: name ? '@text2' : '@text' }));
    return { els };
  });
}

function columns(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.blocks.length, gap = 60, cells = across(box, n, gap), mark = s.legible(scene.mark, '@bg', 2);
  const room = (b: Block) => cells[0].w - (s.has(b.icon) ? 52 : 0), big = s.fit(a.blocks.map(b => ({ words: b.title, w: room(b), h: Math.min(100, box.h / 4) })), { ...HEAD, weight: 700 }, 37, 22);
  const top = Math.max(...a.blocks.map(b => (b.title ? s.height(b.title, room(b), { ...HEAD, size: big, weight: 700 }) : 0)));
  const beats = a.blocks.map((b, i) => {
    const c = cells[i], els: SlideElement[] = [], icon = s.has(b.icon) ? 52 : 0;
    if (icon) els.push(s.icon(b.icon, c.x, c.y + 2, 40, mark)!);
    if (b.title) els.push(s.say(b.title, c.x + icon, c.y, c.w - icon, { ...HEAD, size: big, weight: 700, color: mark }));
    let y = c.y + (top ? top + 16 : 0);
    if (b.text) { const h = b.items.length ? undefined : c.y + c.h - y, size = b.items.length ? s.fit([{ words: b.text, w: c.w, h: Math.min(160, c.h / 3) }], { lh: 1.55 }, 25, job.least) : sized(job, a.blocks.map(o => ({ words: o.text, w: c.w, h: c.y + c.h - y })), { lh: 1.55 }, 32), el = s.say(b.text, c.x, y, c.w, { size, lh: 1.55 }, h); els.push(el); y += el.h + 14; }
    if (b.items.length) els.push(...rows(job, b.items, { ...c, y, h: c.y + c.h - y }, { ink: '@text', soft: '@text2', mark, max: 32 }).flatMap(r => r.els));
    return { els };
  });
  // Columns that leave much of the slide empty sit a little lower.
  const used = Math.max(200, ...beats.flatMap(b => b.els.map(e => e.y + e.h - box.y))), drop = Math.min(90, Math.max(0, (box.h - used) * 0.35)), foot = Math.min(box.y + box.h, box.y + used + drop);
  for (const e of beats.flatMap(b => b.els)) e.y += drop;
  cells.slice(1).forEach(c => s.line(c.x - gap / 2, box.y + drop + 4, c.x - gap / 2, foot, ink(s.mix('@text2', '@bg', 0.7), 1.5)));
  return beats;
}

function steps(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, lots = n > 5 ? 2 : 1, per = Math.ceil(n / lots), hue = s.legible(scene.mark, '@bg', 2), r = lots > 1 ? 34 : 52, bands = down(box, lots, 24), out: Beat[] = [];
  const cells = bands.flatMap(b => across(b, per, 28)).slice(0, n), tw = cells[0].w, most = (size: number) => Math.max(...a.items.map(i => (i.title ? s.height(i.title, tw, { ...HEAD, size, weight: 700 }) + 6 : 0)));
  let big = s.fit(a.items.map(i => ({ words: i.title, w: tw, h: 72 })), { ...HEAD, weight: 700 }, 36, job.least);
  const text = () => s.fit(a.items.map(i => ({ words: i.text, w: tw, h: cells[0].h - 2 * r - 24 - most(big) })), { lh: 1.45 }, 31, job.least - 1);
  // Names give way before the text gets small.
  while (big > 22 && text() < 18) big -= 2;
  if (text() < job.least) job.crowded();
  const th = most(big), size = Math.max(text(), job.least);
  // A row that leaves much of the slide empty sits a little lower.
  const need = 2 * r + 24 + th + Math.max(...a.items.map(i => (i.text ? s.height(i.text, tw, { size, lh: 1.45 }) : 0))), drop = lots === 1 ? Math.min(110, Math.max(0, (box.h - need) * 0.4)) : 0;
  a.items.forEach((item, i) => {
    const c = cells[i], y = c.y + drop, els: SlideElement[] = [], next = cells[i + 1];
    if (next && next.y === c.y) els.push(s.line(c.x + 2 * r + 12, y + r, next.x - 12, y + r, ink(s.mix(hue, '@bg', 0.45), 4), { endHead: 'triangle' }));
    els.push(s.dot(c.x + r, y + r, r, hue));
    const inside = s.has(item.icon) ? s.icon(item.icon, c.x + r * 0.45, y + r * 0.45, r * 1.1, s.on(hue), 2.2)! : s.say(nth(item, i), c.x, y, 2 * r, { font: '@heading', size: r * 0.95, weight: 700, color: s.on(hue), align: 'center', v: 'middle', lh: 1.1 }, 2 * r);
    els.push(inside);
    let at = y + 2 * r + 20;
    if (item.title) { const el = s.say(item.title, c.x, at, tw, { ...HEAD, size: big, weight: 700 }); els.push(el); at += el.h + 6; }
    if (item.text) els.push(s.say(item.text, c.x, at, tw, { size, lh: 1.45, color: item.title ? '@text2' : '@text' }));
    out.push({ els });
  });
  return out;
}

function timeline(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, hue = s.legible(scene.mark, '@bg', 2), split = n > 3, mid = split ? box.y + box.h / 2 : box.y + 74, room = split ? box.h / 2 - 34 : box.h - 100, text = (i: Item) => lines(i.title && `**${i.title}**`, i.text);
  let slot = box.w / n, tw = split ? 330 : slot - 36;
  // Six wide texts would run into each other, so their points stand closer together and leave the last one its room.
  if (n > 5) { tw = Math.min((2 * box.w - 24 * (n - 1)) / (n + 1), 2 + Math.max(...a.items.map(i => Math.max(s.width(text(i), { size: 30 }), s.width(i.when, { font: '@heading', size: 37, weight: 700 }))))); slot = Math.min(slot, (box.w - tw) / (n - 1)); }
  s.line(box.x, mid, box.x + box.w, mid, ink(s.mix(hue, '@bg', 0.55), 6), {}, 'axis');
  const size = sized(job, a.items.map(i => ({ words: text(i), w: tw, h: room - 52 })), { lh: 1.4 }, 30);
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
    if (b.text) { const el = s.say(b.text, rest.x, y, rest.w, { size: b.items.length ? s.fit([{ words: b.text, w: rest.w, h: 120 }], {}, 28, job.least) : sized(job, [{ words: b.text, w: rest.w, h: rest.h }], {}, 28), color: soft }); els.push(el); rest.y += el.h + 14; rest.h -= el.h + 14; }
    if (b.items.length) els.push(...rows(job, b.items, rest, { ink: color, soft, mark: strong ? color : s.legible('@accent1', back, 2), max: 31 }).flatMap(r => r.els));
    return { els };
  });
  if (verdict) beats.push({ els: [s.say(verdict, box.x, box.y + box.h + 16, box.w, { size: 25, weight: 600, align: 'center' })] });
  return beats;
}

function numbers(job: Job): Beat[] {
  const { s, a, scene } = job, box = heading(job), n = a.items.length, hue = s.legible(scene.mark, '@bg', 2.4), value = (i: Item) => i.value || i.when || i.title;
  const long = (size: number, w: number) => a.items.every(i => s.width(value(i), { font: '@heading', size, weight: 700 }) <= w);
  if (n === 1) {
    const [item] = a.items, w = box.w, label = item.value ? item.title : '', under = lines(item.text, a.text), wide = Math.min(w, 900);
    const big = s.fit([{ words: label, w, h: 110 }], { weight: 700 }, 36, 24), lh = label ? s.height(label, w, { size: big, weight: 700 }) + 8 : 6, small = sized(job, [{ words: under, w: wide, h: box.h - 100 - lh }], {}, 24), rest = 4 + lh + (under ? s.height(under, wide, { size: small }) : 0);
    let size = 250;
    while (size > 60 && !(long(size, w) && size * 1.18 + rest <= box.h)) size -= 6;
    const h = size * 1.18, y = box.y + Math.max(0, (box.h - h - Math.max(150, rest)) / 3), out: Beat[] = [{ els: [s.say(value(item), box.x, y, w, { font: '@heading', size, weight: 700, color: hue, lh: 1.15 }, h)], effect: 'zoomIn' }];
    if (label) out.push({ els: [s.say(label, box.x, y + h + 4, w, { size: big, weight: 700 })] });
    if (under) out.push({ els: [s.say(under, box.x, y + h + 4 + lh, wide, { size: small, color: '@text2' })] });
    return out;
  }
  const cols = n === 4 ? 2 : Math.min(3, n), cells = down(box, Math.ceil(n / cols), 30).flatMap(b => across(b, cols, 56)).slice(0, n), w = cells[0].w, h = cells[0].h;
  let size = n <= 3 ? 132 : 92;
  while (size > 34 && !long(size, w)) size -= 2;
  const body = (i: Item) => lines(i.value ? i.title && `**${i.title}**` : '', i.text), under = () => s.fit(a.items.map(i => ({ words: body(i), w, h: h - size * 1.25 - 16 })), { lh: 1.42 }, 32, job.least - 1);
  let small = under();
  while (small < 24 && size > 56) { size -= 6; small = under(); }
  if (small < job.least) { job.crowded(); small = job.least; }
  const need = size * 1.2 + 10 + Math.max(...a.items.map(i => s.height(body(i), w, { size: small, lh: 1.42 }))), drop = n <= 3 ? Math.max(0, Math.min(100, h * 0.17, h - need)) : 0;
  return a.items.map((item, i) => {
    const c = cells[i], y = c.y + drop, els: SlideElement[] = [];
    if (i % cols) s.line(c.x - 28, y + 10, c.x - 28, Math.min(c.y + c.h, y + size * 1.25 + 130), ink(s.mix('@text2', '@bg', 0.7), 1.5));
    els.push(s.say(value(item), c.x, y, w, { font: '@heading', size, weight: 700, color: hue, lh: 1.15 }, size * 1.2));
    if (body(item)) els.push(s.say(body(item), c.x, y + size * 1.2 + 10, w, { size: small, lh: 1.42 }));
    return { els };
  });
}

function chart(job: Job): Beat[] {
  const { s, a } = job, box = heading(job), side = lines(a.text), has = side || a.items.length, w = has ? box.w * 0.64 : box.w, beats = drawChart(s, a.chart!, { ...box, w });
  if (!has) return beats;
  let rest: Rect = { x: box.x + w + 52, y: box.y + 10, w: box.w - w - 52, h: box.h - 10 };
  if (side) { const size = a.items.length ? s.fit([{ words: side, w: rest.w, h: rest.h * 0.5 }], { lh: 1.5 }, 31, job.least) : sized(job, [{ words: side, w: rest.w, h: rest.h }], { lh: 1.5 }, 31), el = s.say(side, rest.x, rest.y, rest.w, { size, lh: 1.5 }); beats.push({ els: [el] }); rest = { ...rest, y: rest.y + el.h + 20, h: rest.h - el.h - 20 }; }
  return a.items.length ? [...beats, ...plainRows(job, rest)] : beats;
}

function table(job: Job): Beat[] {
  const { s, a, scene, style } = job;
  let box = heading(job);
  const { head, rows: body } = a.table!, all = head.length ? [head, ...body] : body, n = all[0].length, pad = 14, foot = a.text ? s.height(a.text, box.w, { size: 21 }) + 18 : 0;
  box = { ...box, h: box.h - foot };
  let size = 30, widths: number[] = [], heights: number[] = [];
  for (;; size--) {
    // Columns are as wide as what they hold asks for, and long ones share what is left.
    const want = Array.from({ length: n }, (_, i) => Math.min(460, Math.max(60, ...all.map((r, k) => s.width(r[i], { size, weight: k ? 400 : 700 })))) + 2 * pad), sum = want.reduce((x, y) => x + y, 0);
    widths = want.map(v => (v / sum) * box.w);
    heights = all.map((r, k) => Math.max(...r.map((c, i) => (c ? s.height(c, widths[i] - 2 * pad, { size, lh: 1.32, weight: k || !head.length ? 400 : 700 }) : 0))) + (size > 23 ? 20 : 12));
    if (heights.reduce((x, y) => x + y, 0) <= box.h) break;
    if (size <= job.least) { job.crowded(); break; }
  }
  const used = heights.reduce((x, y) => x + y, 0), extra = Math.min(30, Math.max(0, (box.h - used) / all.length)), figures = Array.from({ length: n }, (_, i) => i > 0 && body.every(r => !r[i] || /^[-+−]?[\d.,\s]+(?:%|°C|฿)?$/.test(r[i])));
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

const unquoted = (text: string): string => { let from = 0, to = text.length; while (from < to && '"“”\''.includes(text[from])) from++; while (to > from && '"“”\''.includes(text[to - 1])) to--; return text.slice(from, to); };
function quote(job: Job): Beat[] {
  const { s, a, scene, style } = job, said = unquoted(a.text || a.title), { room } = scene, full = Math.min(room.w, 1040), type: Say = { ...HEAD, weight: 600, lh: 1.4 };
  // A title without a name beside it tells who said it. Whatever is not under the quote stands above it.
  const by = a.by || (a.text ? a.title : '') || a.subtitle, over = lines(...[a.text ? a.title : '', a.subtitle].filter(v => v !== by)), top = over ? s.height(over, full, { size: 24, weight: 600 }) + 28 : 0, under = by ? s.height(by, full, { size: 27, weight: 600 }) + 24 : 0, left = room.h - top - sourced(job);
  const size = s.fit([{ words: said, w: full, h: Math.min(330, left - 110 - under) }], type, 62, job.least), words = s.phrased(said, full, { ...type, size }), w = s.balance(words, full, { ...type, size }), h = s.height(words, w, { ...type, size }), y = room.y + top + Math.max(110, (left - h - 60) / 2);
  const out: Beat[] = [{ els: [s.say('“', room.x - 8, y - 130, 200, { font: 'Trirong', size: 220, weight: 700, color: s.legible(scene.mark, '@bg', 2), lh: 1 }, 170)], effect: 'fade' }, { els: [s.say(words, room.x, y, w, { ...HEAD, size, weight: style.weight >= 600 ? 600 : 400, lh: 1.4 })] }];
  if (over) out.unshift({ els: [s.say(over, room.x, room.y, full, { size: 24, weight: 600, color: scene.soft })] });
  if (by) out.push({ els: [s.say(by, room.x, y + h + 24, full, { size: 27, weight: 600, color: s.legible(scene.mark, '@bg') })] });
  return out;
}

function picture(job: Job): Beat[] {
  const { s, a, scene, style } = job, file = job.stored(a.picture);
  if (a.side === 'full' && file && !file.vector) {
    const els = art(job, { x: 0, y: 0, w: W, h: H }, 0), w = 760, words = lines(a.subtitle, a.text, ...a.items.map(inOne)), from = sourceOf(a), size = s.fit([{ words: a.title, w, h: 110 }], { ...HEAD, weight: style.weight }, 44, 26), th = a.title ? s.height(a.title, w, { ...HEAD, size, weight: style.weight }) : 0;
    const small = sized(job, [{ words, w, h: 380 - th }], {}, 22), bh = words ? s.height(words, w, { size: small }) + 8 : 0, fh = from ? s.height(from, w, { size: 17 }) + 8 : 0, end = H - 68 - fh;
    const panel = s.rect(0, end - th - bh - 36, w + 144, th + bh + fh + 56, '@bg'), out: SlideElement[] = [panel];
    if (a.title) out.push(s.say(a.title, 72, end - th - bh - 8, w, { ...HEAD, size, weight: style.weight }));
    if (words) out.push(s.say(words, 72, end - bh, w, { size: small, color: '@text2' }));
    if (from) out.push(s.say(from, 72, end + 8, w, { size: 17, color: '@text2' }));
    return [{ els, effect: 'fade' }, { els: th + bh ? out : [] }];
  }
  const left = a.side === 'left', half = file?.vector && file.w > file.h * 1.15 ? 660 : 540, box: Rect = { x: left ? 0 : W - half, y: 0, w: half, h: H }, els = file?.vector ? art(job, inset(box, 44, 80)) : art(job, box, 0), show = els.length > 0;
  const inner: Job = { ...job, scene: { ...scene, room: show ? { x: left ? half + 60 : scene.room.x, y: 110, w: W - half - 60 - (left ? 72 : scene.room.x), h: H - 180 } : scene.room } }, rest = heading(inner, inner.scene.room.w), beats: Beat[] = [];
  let at = rest;
  if (a.text) { const size = sized(job, [{ words: a.text, w: at.w, h: a.items.length ? at.h * 0.5 : at.h }], { lh: 1.55, gap: 10 }, 29), el = s.say(a.text, at.x, at.y, at.w, { size, lh: 1.55, gap: 10 }); beats.push({ els: [el] }); at = { ...at, y: at.y + el.h + 22, h: at.h - el.h - 22 }; }
  if (a.items.length) beats.push(...plainRows(inner, at));
  return show ? [{ els, effect: 'fade' }, ...beats] : beats;
}

function quiz(job: Job): Beat[] {
  const { s, a, style } = job, box = heading(job), n = a.items.length, letters = THAI.test(a.title + a.items[0]?.text) ? 'กขคงจฉ' : 'ABCDEF', explain = a.text, count = Math.ceil(n / 2), words = (i: Item) => lines(i.title, i.text);
  const plan = (told: number) => {
    const eh = explain ? Math.min(150, s.height(explain, box.w, { size: told }) + 24) : 0, cells = down({ ...box, h: Math.min(box.h - eh, count * 176) }, count, told > 20 ? 20 : 12).flatMap(b => across(b, 2, 24));
    return { told, eh, cells, size: s.fit(a.items.map(i => ({ words: words(i), w: cells[0].w - 130, h: cells[0].h - Math.min(24, cells[0].h * 0.18) })), { lh: 1.35 }, 34, job.least - 1) };
  };
  let p = plan(25);
  // The explanation gives way before the choices get small.
  while (p.told > 18 && p.size < 18) p = plan(p.told - 1);
  if (p.size < job.least) job.crowded();
  const { eh, cells } = p, size = Math.max(p.size, job.least);
  const tile = (i: number, back: Color, mark: Color): SlideElement[] => {
    const c = cells[i], color = s.on(back), r = Math.min(26, c.h * 0.3);
    return [s.round(c.x, c.y, c.w, c.h, style.radius, back), s.dot(c.x + 28 + r, c.y + c.h / 2, r, mark), s.say(letters[i], c.x + 28, c.y + c.h / 2 - r, 2 * r, { font: '@heading', size: r, weight: 700, color: s.on(mark), align: 'center', v: 'middle', lh: 1.1 }, 2 * r), s.say(words(a.items[i]), c.x + 46 + 2 * r, c.y, c.w - 130, { size, lh: 1.35, v: 'middle', color }, c.h)];
  };
  const beats: Beat[] = a.items.map((_, i) => ({ els: tile(i, '@bg2', s.legible('@accent1', '@bg2', 2)) }));
  // The answer lies over its choice and shows with a click.
  const right = a.answer >= 0 && a.answer < n ? [s.together(tile(a.answer, '@accent1', s.on('@accent1')))] : [], told = explain ? [s.say(explain, box.x, cells[n - 1].y + cells[n - 1].h + 20, box.w, { size: p.told }, eh - 20)] : [];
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
