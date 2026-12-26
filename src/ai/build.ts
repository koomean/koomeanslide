import { deckOf, MORPH } from '../home/templates/kit';
import { FONTS } from '../fonts';
import { paintColor } from '../model/color';
import { walk } from '../model/transform';
import { DeckError, LIMITS } from '../model/validate';
import type { AssetMeta, Deck, Slide, SlideElement, Transition, TransitionType } from '../model/types';
import { paintOf } from './colors';
import { drawFree } from './free';
import { findIcon, type IconSet } from './icons';
import { creditSlides, type Credit } from './credits';
import { art, DRAW, MOST, MOST_ROWS, type Beat, type Job, type Stored } from './layouts';
import type { Photo } from './photos';
import { oneLine, type AiDeck, type AiSlide, type Issue, type Item, type Layout, type Picture } from './read';
import { H, inset, Sheet, W } from './sheet';
import { styleOf, type Kind, type Scene, type Style } from './styles';

/** A picture goes by the text it came as, a photo by the words to find it with. */
export const pictureKey = (p: Picture): string => p.svg || p.data || `photo:${(p.search || p.describe).toLowerCase()}`;
/** `photos` tells who made the photos from the library, by the id of the asset. */
export interface Parts { icons: IconSet; pictures: ReadonlyMap<string, AssetMeta>; photos?: ReadonlyMap<string, Photo> }

const THAI = /[\u0e00-\u0e7f]/;
const join = (...parts: string[]): string => parts.filter(Boolean).join('\n');
const flat = (items: Item[]): string => items.map(i => [i.value || i.when, i.title, i.text].filter(Boolean).join(': ')).join('\n');

/* ---------------------------------------------------- content to layouts */

const LISTS: ReadonlySet<Layout> = new Set(['agenda', 'bullets', 'cards', 'steps', 'timeline', 'numbers', 'diagram', 'quiz']);
const SHOWS_PICTURE: ReadonlySet<Layout> = new Set(['bullets', 'text', 'picture', 'cover', 'section', 'end']);
/** With little on them, these leave a side of the slide free for a picture. */
const hasSide = (s: AiSlide): boolean => (s.layout === 'agenda' && s.items.length < 7) || (s.layout === 'quote' && s.text.length < 260) || (s.layout === 'numbers' && s.items.length < 3) || (s.layout === 'columns' && s.blocks.length === 2 && s.blocks.every(b => b.items.length < 5));
const SIDE = 400;
/** These have no place of their own for a paragraph, so it goes under the title. */
const LEADS: ReadonlySet<Layout> = new Set(['agenda', 'cards', 'columns', 'steps', 'timeline', 'numbers']);
const NO_ITEMS: ReadonlySet<Layout> = new Set(['cover', 'section', 'quote', 'table', 'columns', 'compare', 'free']);
const COUNTED: ReadonlySet<Layout> = new Set(['agenda', 'steps']);

/** A slide that holds only what moves away from another one. */
const aside = (a: AiSlide, over: Partial<AiSlide>): AiSlide => ({ ...a, subtitle: '', text: '', by: '', items: [], blocks: [], chart: null, table: null, picture: null, elements: [], notes: '', ...over });

/** Finds a layout that can hold everything a slide has. What cannot stay goes on a slide right after it, so nothing is lost. */
function place(a: AiSlide, stored: (p: Picture | null) => Stored | undefined): AiSlide[] {
  const s: AiSlide = { ...a }, more: AiSlide[] = [], extra = (over: Partial<AiSlide>) => more.push(aside(a, over));
  if (s.layout === 'numbers' && !s.items.some(i => i.value || i.when)) s.layout = s.items.some(i => i.title) ? 'cards' : 'bullets';
  if (s.layout === 'compare' && s.blocks.length > 3) s.layout = 'columns';
  if ((s.layout === 'columns' && s.blocks.length > 4) || ((s.layout === 'columns' || s.layout === 'compare') && s.blocks.length === 1)) {
    s.items = [...s.blocks.map(b => ({ title: b.title, icon: b.icon, value: '', when: '', text: join(b.text, ...b.items.map(i => `• ${[i.title, i.text].filter(Boolean).join(': ')}`)) })), ...s.items];
    s.blocks = []; s.layout = 'cards';
  }
  if (s.chart && s.layout !== 'chart') { if (['bullets', 'text', 'section', 'picture'].includes(s.layout) && !s.picture) s.layout = 'chart'; else { extra({ layout: 'chart', chart: s.chart }); s.chart = null; } }
  if (s.table && s.layout !== 'table') { if (['text', 'section'].includes(s.layout)) s.layout = 'table'; else { extra({ layout: 'table', table: s.table }); s.table = null; } }
  if (LISTS.has(s.layout) && !s.items.length) s.layout = s.blocks.length ? 'columns' : s.text || stored(s.picture) ? (s.text ? 'text' : 'picture') : s.elements.length ? 'free' : 'section';
  if ((s.layout === 'columns' || s.layout === 'compare') && !s.blocks.length) s.layout = s.text ? 'text' : 'section';
  if (s.layout === 'text' && s.items.length) s.layout = 'bullets';
  if (s.layout === 'quote' && !s.text && !s.title) s.layout = 'bullets';
  if (NO_ITEMS.has(s.layout) && s.items.length) { if (s.layout === 'quote') s.by = join(s.by, flat(s.items)); else s.text = join(s.text, flat(s.items)); s.items = []; }
  if (LEADS.has(s.layout) && (s.layout !== 'numbers' || s.items.length > 1)) { s.subtitle = join(s.subtitle, s.text); s.text = ''; }
  // A drawing explains something, so it is never left out. A photo is.
  if (s.picture && !SHOWS_PICTURE.has(s.layout) && !hasSide(s)) { if (stored(s.picture)?.vector) extra({ layout: 'picture', picture: s.picture, text: s.picture.describe }); s.picture = null; }
  // They go on counting on the next slide.
  if (COUNTED.has(s.layout)) s.items = s.items.map((item, i) => ({ ...item, when: item.when && item.when.length < 4 ? item.when : String(i + 1) }));
  return [s, ...more].flatMap(split);
}

/** More columns than this make the letters of a table too small. */
const MOST_COLUMNS = 8;
const evenly = <T>(list: T[], most: number): T[][] => { const n = Math.ceil(list.length / most), size = Math.ceil(list.length / n); return Array.from({ length: n }, (_, i) => list.slice(i * size, (i + 1) * size)).filter(p => p.length); };

const goesOn = (title: string): string => (!title || /\((ต่อ|continued)\)$/.test(title) ? title : `${title} ${THAI.test(title) ? '(ต่อ)' : '(continued)'}`);
/** The same slide several times over, each with its own part of the whole. */
const again = (s: AiSlide, parts: Partial<AiSlide>[]): AiSlide[] => parts.map((p, i) => ({ ...s, ...(i && { title: goesOn(s.title), notes: '', elements: [], text: '', subtitle: '' }), ...p }));
/** By paragraph, or by sentence where one paragraph is too long by itself. */
function parted(text: string, most: number): string[] {
  const out: string[] = [];
  for (const piece of text.split(/\n+/).flatMap(p => (p.length > most ? p.split(/(?<=[.!?。]\s)|(?<=ๆ\s)|(?<=[\u0e00-\u0e7f]{40,}\s)/) : [p]))) {
    if (out.length && out[out.length - 1].length + piece.length < most) out[out.length - 1] += (/\s$/.test(out[out.length - 1]) ? '' : '\n') + piece; else out.push(piece);
  }
  return out.map(t => t.trim());
}

/** Cuts slides that hold more than people can read into several. */
function split(s: AiSlide): AiSlide[] {
  if (s.layout === 'table' && s.table) {
    // With too many columns there are several tables, and each begins with the first column, which names the rows.
    const { table } = s, ids = table.rows[0].map((_, i) => i), parts = (ids.length > MOST_COLUMNS ? evenly(ids.slice(1), MOST_COLUMNS - 1).map(p => [0, ...p]) : [ids]).flatMap(at => {
      const pick = (r: string[]) => at.map(i => r[i]), head = table.head.length ? pick(table.head) : [], rows = table.rows.map(pick), long = rows.reduce((n, r) => n + r.join('').length, 0) / rows.length, most = long > 220 ? 5 : long > 130 ? 7 : MOST_ROWS;
      return (rows.length > most + 1 ? evenly(rows, most) : [rows]).map(part => ({ table: { head, rows: part } }));
    });
    return parts.length > 1 ? again(s, parts) : [s];
  }
  if (s.layout === 'chart' && s.chart) {
    // A pie shows one series, and more than six lines or groups are hard to tell apart.
    const { chart } = s, pie = chart.type === 'pie' || chart.type === 'donut', most = pie ? 1 : 6;
    return chart.series.length > most ? again(s, evenly(chart.series, most).map((series, i) => ({ chart: { ...chart, series }, ...(pie && { subtitle: join(i ? '' : s.subtitle, series[0].name) }), ...(i && { items: [] }) }))) : [s];
  }
  if (s.layout === 'text') {
    const most = s.picture ? 520 : 900;
    return s.text.length <= most * 1.15 ? [s] : again(s, parted(s.text, most).map(text => ({ text })));
  }
  let most = MOST[s.layout];
  if (!most || s.layout === 'quiz' || !s.items.length) return [s];
  if (s.layout === 'bullets') {
    const wide = s.picture || s.icon ? 58 : 92, lines = s.items.reduce((n, i) => n + (i.title ? 1 : 0) + Math.ceil(i.text.length / wide) + 0.4, s.text.length / wide);
    if (lines > 13) most = Math.min(most, Math.max(2, Math.floor((s.items.length * 13) / lines)));
  }
  // A cycle or a pyramid is one drawing, so it is never cut.
  if (s.layout === 'diagram') return s.items.length > most ? again(s, evenly(s.items, 6).map(items => ({ items, layout: 'cards' as const }))) : [s];
  return s.items.length > most + (s.layout === 'bullets' ? 1 : 0) || (s.layout === 'bullets' && most < 7 && s.items.length > most) ? again(s, evenly(s.items, most).map(items => ({ items }))) : [s];
}

/** The same slide in up to n parts, for words that did not fit. Null when nothing is left to divide. */
function cut(s: AiSlide, n: number): AiSlide[] | null {
  const part = <T>(list: T[]): T[][] => (list.length ? evenly(list, Math.ceil(list.length / n)) : []), { items, blocks, table, text, layout } = s;
  if (table) return n > table.rows.length ? null : again(s, part(table.rows).map(rows => ({ table: { ...table, rows } })));
  if (layout === 'text' || (layout === 'picture' && !items.length)) {
    if (n > 8) return null;
    let most = text.length / n;
    while (parted(text, most).length > n) most *= 1.1;
    return again(s, parted(text, most).map(t => ({ text: t })));
  }
  if (KINDS[layout] || layout === 'chart') {
    // What stands beside a chart, or under a large title, gets a slide of its own. The end stays last.
    if (n > 2 || !(items.length || text)) return null;
    const moved = aside(s, items.length ? { layout: 'bullets', items } : { layout: 'text', text }), kept = { ...s, ...(items.length ? { items: [] } : { text: '' }) };
    return layout === 'end' ? [moved, kept] : [kept, { ...moved, title: goesOn(s.title) }];
  }
  if (blocks.length) {
    if (blocks.length > 3 && n === 2) return again(s, part(blocks).map(b => ({ blocks: b })));
    // A paragraph above the points takes the room of one of them.
    const lead = blocks.some(b => b.text) ? [null] : [], lists = blocks.map(b => part([...lead, ...b.items]).map(p => p.filter(i => i !== null))), count = Math.max(...lists.map(l => l.length));
    // The verdict comes after all there is to compare.
    return n > Math.max(...blocks.map(b => b.items.length && b.items.length + lead.length)) ? null : again(s, Array.from({ length: count }, (_, i) => ({ blocks: blocks.map((b, k) => ({ ...b, text: i ? '' : b.text, items: lists[k][i] ?? [] })), text: i < count - 1 ? '' : text })));
  }
  return n > items.length || layout === 'diagram' || layout === 'quiz' || layout === 'quote' ? null : again(s, part(items).map(list => ({ items: list })));
}

/** Smaller type than this cannot be read from the back of a room. */
const READABLE = 17;
/** Draws a slide, in as few parts as it takes to show all words at a size people can read. Only what cannot be divided gets smaller type. */
function divide<T extends { full: boolean }>(s: AiSlide, draw: (a: AiSlide, least: number) => T): T[] {
  for (const least of [READABLE, 12]) {
    for (let n = 2, parts: AiSlide[] | null = [s]; parts; parts = cut(s, n++)) { const drawn = parts.map(p => draw(p, least)); if (!drawn.some(d => d.full)) return drawn; }
  }
  return [draw(s, 12)];
}

/* ---------------------------------------------------------------- motion */

/** Brings the parts of a slide in, one after another, or one with each click. */
function bring(s: Sheet, beats: Beat[], style: Style, how: AiSlide['animate']): number {
  const one = (els: SlideElement[]): SlideElement[] => { const seen = els.filter(e => !e.placeholder); return seen.length > 1 ? [s.together(seen)] : seen; };
  const ready = beats.map(b => ({ ...b, els: b.effect ? b.els.filter(e => !e.placeholder) : one(b.els), along: b.along?.length ? one(b.along) : [] })).filter(b => b.els.length);
  // What a click uncovers lies over the rest, however the rest was put together.
  const over = new Set(ready.flatMap(b => (b.click ? [...b.els, ...b.along] : [])));
  if (over.size) s.elements.push(...s.elements.splice(0).sort((a, b) => Number(over.has(a)) - Number(over.has(b))));
  if (how === 'none') { for (const b of ready.filter(x => x.click)) { const [lead, ...rest] = [...b.els, ...b.along]; s.enter(lead, b.effect ?? 'fade', { on: 'click' }); for (const el of rest) s.enter(el, 'fade'); } return 0; }
  const gap = Math.min(240, Math.max(80, 1500 / Math.max(1, ready.length)));
  let at = 0;
  for (const b of ready) {
    const effect = b.effect ?? style.enter, ms = b.ms ?? (effect === 'bounceIn' ? 700 : 520), inner = b.els.length > 1 ? Math.min(90, 500 / b.els.length) : 0, options = b.options;
    if (b.click || how === 'click') {
      const lead = s.enter(b.els[0], effect, { on: 'click', ms, options });
      b.els.slice(1).forEach((el, i) => s.enter(el, effect, { on: lead, delay: (i + 1) * inner, ms, options }));
      for (const el of b.along) s.enter(el, 'fade', { on: lead, delay: ms * 0.55, ms: 360 });
    } else {
      b.els.forEach((el, i) => s.enter(el, effect, { at: at + i * inner, ms, options }));
      for (const el of b.along) s.enter(el, 'fade', { at: at + ms * 0.55 + (b.els.length - 1) * inner, ms: 360 });
      at += gap;
    }
  }
  return at;
}

const TRANSITIONS: TransitionType[] = ['none', 'fade', 'dissolve', 'push', 'cover', 'uncover', 'wipe', 'split', 'iris', 'clock', 'blinds', 'zoom', 'flip', 'cube', 'swing', 'blur', 'fadeBlack', 'morph'];
function transitionOf({ transition: name, turn }: AiSlide, first: boolean): Partial<Transition> {
  const type = TRANSITIONS.find(t => t.toLowerCase() === name.toLowerCase().replace(/[^a-z]/g, ''));
  const direction = (['left', 'right', 'up', 'down', 'in', 'out'] as const).find(d => d === turn.direction), ms = turn.ms > 0 ? Math.min(20_000, turn.ms) : undefined;
  return {
    ...(type && type !== 'morph' ? { type, duration: ms ?? 700 } : first ? { type: 'fade', duration: 500 } : MORPH(ms ?? 800)), ...(direction && { direction }),
    ...(turn.advance >= 0 && { autoAdvance: Math.min(3600, turn.advance) * 1000 }),
  };
}

/* ------------------------------------------------------------------ deck */

const KINDS: Partial<Record<Layout, Kind>> = { cover: 'cover', section: 'section', end: 'end' };

function ownScene(s: Sheet, a: AiSlide): Scene | undefined {
  const back = a.background !== undefined && (a.layout === 'free' || KINDS[a.layout]) ? paintOf(a.background, undefined) : undefined;
  if (!back || back.type === 'none') return undefined;
  const ink = s.on(paintColor(s.colors, back));
  return { back, ink, soft: s.see(ink, 0.8), mark: ink, room: { x: 72, y: a.layout === 'free' ? 56 : 120, w: a.layout === 'free' ? 1136 : 1000, h: a.layout === 'free' ? 608 : 480 } };
}

/** The deck for an answer. The same answer always gives the same slides, apart from their ids. */
export function buildAiDeck(ai: AiDeck, { icons, pictures, photos }: Parts): { deck: Deck; issues: Issue[] } {
  const style = styleOf(ai.look, FONTS.map(f => f.family)), issues = [...ai.issues], assets: Deck['assets'] = {}, slides: Slide[] = [], links: Job['links'] = [], firsts = new Map<number, string>();
  const stored = (p: Picture | null): Stored | undefined => {
    const meta = p ? pictures.get(pictureKey(p)) : undefined;
    if (!meta) return undefined;
    assets[meta.id] = meta;
    return { id: meta.id, w: meta.w || 800, h: meta.h || 600, vector: meta.mime === 'image/svg+xml' };
  };
  let part = 0;
  const draw = (a: AiSlide, least: number) => {
    const s = new Sheet(style.theme, icons), n = part + (a.layout === 'section' ? 1 : 0), whole = ownScene(s, a) ?? style.draw(s, KINDS[a.layout] ?? 'page', n), found: Omit<Issue, 'slide'>[] = [];
    const side = hasSide(a) && stored(a.picture), scene: Scene = side ? { ...whole, room: { ...whole.room, w: W - SIDE - 52 - whole.room.x } } : whole;
    let full = false;
    const job: Job = { s, a, style, scene, part: n, least, stored, crowded: () => { full = true; }, issue: (code, detail) => found.push({ code, ...(detail && { detail }) }), links };
    const beats = DRAW[a.layout](job), box = { x: W - SIDE, y: 0, w: SIDE, h: H };
    if (side) beats.push({ els: art(job, side.vector ? inset(box, 24, 90) : box, 0), effect: 'fade' });
    return { job, beats, found, full };
  };
  const placed = ai.slides.map(whole => ({ whole, parts: place(whole, stored) })), full = () => { throw new DeckError('too-large'); };
  if (placed.reduce((n, p) => n + p.parts.length, 0) > LIMITS.slides) full();
  for (const { whole, parts } of placed) {
    const pieces = parts.flatMap(a => divide(a, draw));
    if (slides.length + pieces.length > LIMITS.slides) full();
    if (pieces.length > 1) issues.push({ slide: whole.n, code: 'split', detail: String(pieces.length) });
    if (pieces.some(p => p.full)) issues.push({ slide: whole.n, code: 'long' });
    for (const name of new Set([whole.icon, ...[...whole.items, ...whole.blocks, ...whole.blocks.flatMap(b => b.items)].map(i => i.icon)])) if (name && !findIcon(icons, name)) issues.push({ slide: whole.n, code: 'icon', detail: name });
    for (const p of [whole.picture, ...whole.items.map(i => i.picture)]) if (p && (p.svg || p.data || p.link) && !stored(p)) issues.push({ slide: whole.n, code: 'picture' });
    for (const { job, beats, found } of pieces) {
      const { s, a, scene } = job, end = bring(s, beats, style, a.animate);
      if (a.layout === 'section') part++;
      if (a.elements.length) drawFree(job, a.animate === 'none', end);
      issues.push(...found.map(i => ({ slide: whole.n, ...i })));
      slides.push(s.slide({ back: scene.back, notes: a.notes, transition: transitionOf(a, !slides.length), name: oneLine(a.title).replaceAll('**', '').slice(0, 80) }));
      if (a.hidden) slides.at(-1)!.hidden = true;
      if (!firsts.has(whole.n)) firsts.set(whole.n, slides.at(-1)!.id);
    }
  }
  for (const { link, n } of links) link.slideId = firsts.get(n) ?? '';
  /** On which slides each picture stands. Some had no room, and do not travel with the deck. */
  const shown = new Map<string, Set<number>>();
  slides.forEach((slide, i) => walk(slide.elements, el => { if (el.type === 'image') { const on = shown.get(el.assetId); if (on) on.add(i + 1); else shown.set(el.assetId, new Set([i + 1])); } }));
  for (const id of Object.keys(assets)) if (!shown.has(id)) delete assets[id];
  const credits: Credit[] = [...photos ?? []].flatMap(([id, photo]) => { const on = shown.get(id); return on ? [{ slides: [...on], photo }] : []; }).sort((a, b) => a.slides[0] - b.slides[0]);
  if (credits.length) {
    slides.push(...creditSlides(credits, () => new Sheet(style.theme, icons), style, ai.slides.some(a => THAI.test(a.title + a.text))));
    issues.push({ slide: 0, code: 'photos' });
  }
  const deck = deckOf(ai.title, style.theme, slides, { showSlideNumbers: ai.numbers, loop: ai.loop });
  return { deck: { ...deck, assets }, issues };
}
