import { deckOf, MORPH } from '../home/templates/kit';
import { FONTS } from '../fonts';
import { paintColor } from '../model/color';
import type { AssetMeta, Deck, Slide, SlideElement, Transition, TransitionType } from '../model/types';
import { drawFree, paintOf } from './free';
import { findIcon, type IconSet } from './icons';
import { DRAW, MOST, MOST_ROWS, type Beat, type Job, type Stored } from './layouts';
import type { AiDeck, AiSlide, Issue, Item, Layout, Picture } from './read';
import { Sheet } from './sheet';
import { styleOf, type Kind, type Scene, type Style } from './styles';

/** A picture goes by the text it came as. */
export const pictureKey = (p: Picture): string => p.svg || p.data;
export interface Parts { icons: IconSet; pictures: ReadonlyMap<string, AssetMeta> }

const THAI = /[\u0e00-\u0e7f]/;
const join = (...parts: string[]): string => parts.filter(Boolean).join('\n');
const flat = (items: Item[]): string => items.map(i => [i.value || i.when, i.title, i.text].filter(Boolean).join(': ')).join('\n');

/* ---------------------------------------------------- content to layouts */

const LISTS: ReadonlySet<Layout> = new Set(['agenda', 'bullets', 'cards', 'steps', 'timeline', 'numbers', 'diagram', 'quiz']);
const SHOWS_PICTURE: ReadonlySet<Layout> = new Set(['bullets', 'text', 'picture', 'cover', 'section', 'end']);
/** These have no place of their own for a paragraph, so it goes under the title. */
const LEADS: ReadonlySet<Layout> = new Set(['agenda', 'cards', 'columns', 'steps', 'timeline', 'numbers']);
const NO_ITEMS: ReadonlySet<Layout> = new Set(['cover', 'section', 'quote', 'table', 'columns', 'compare', 'free']);

/** Finds a layout that can hold everything a slide has. What cannot stay goes on a slide right after it, so nothing is lost. */
function place(a: AiSlide, stored: (p: Picture | null) => Stored | undefined): AiSlide[] {
  const s: AiSlide = { ...a }, more: AiSlide[] = [], extra = (over: Partial<AiSlide>) => more.push({ ...a, subtitle: '', text: '', by: '', items: [], blocks: [], chart: null, table: null, picture: null, elements: [], notes: '', ...over });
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
  if (s.picture && !SHOWS_PICTURE.has(s.layout)) { if (stored(s.picture)) extra({ layout: 'picture', picture: s.picture, text: s.picture.describe }); s.picture = null; }
  return [s, ...more].flatMap(split);
}

/** More columns than this make the letters of a table too small. */
const MOST_COLUMNS = 8;
const evenly = <T>(list: T[], most: number): T[][] => { const n = Math.ceil(list.length / most), size = Math.ceil(list.length / n); return Array.from({ length: n }, (_, i) => list.slice(i * size, (i + 1) * size)).filter(p => p.length); };

/** Cuts slides that hold more than people can read into several. */
function split(s: AiSlide): AiSlide[] {
  const again = (parts: Partial<AiSlide>[]): AiSlide[] => parts.map((p, i) => ({ ...s, ...p, ...(i && { title: s.title && `${s.title} ${THAI.test(s.title) ? '(ต่อ)' : '(continued)'}`, notes: '', elements: [], ...(s.layout !== 'text' && { text: '' }), subtitle: p.subtitle ?? '' }) }));
  if (s.layout === 'table' && s.table) {
    // With too many columns there are several tables, and each begins with the first column, which names the rows.
    const { table } = s, ids = table.rows[0].map((_, i) => i), parts = (ids.length > MOST_COLUMNS ? evenly(ids.slice(1), MOST_COLUMNS - 1).map(p => [0, ...p]) : [ids]).flatMap(at => {
      const pick = (r: string[]) => at.map(i => r[i]), head = table.head.length ? pick(table.head) : [], rows = table.rows.map(pick), long = rows.reduce((n, r) => n + r.join('').length, 0) / rows.length, most = long > 220 ? 5 : long > 130 ? 7 : MOST_ROWS;
      return (rows.length > most + 1 ? evenly(rows, most) : [rows]).map(part => ({ table: { head, rows: part } }));
    });
    return parts.length > 1 ? again(parts) : [s];
  }
  if (s.layout === 'chart' && s.chart) {
    // A pie shows one series, and more than six lines or groups are hard to tell apart.
    const { chart } = s, pie = chart.type === 'pie' || chart.type === 'donut', most = pie ? 1 : 6;
    return chart.series.length > most ? again(evenly(chart.series, most).map((series, i) => ({ chart: { ...chart, series }, ...(pie && { subtitle: join(i ? '' : s.subtitle, series[0].name) }), ...(i && { items: [] }) }))) : [s];
  }
  if (s.layout === 'text') {
    // By paragraph, or by sentence where one paragraph is too long by itself.
    const most = s.picture ? 520 : 900, out: string[] = [];
    if (s.text.length <= most * 1.15) return [s];
    for (const piece of s.text.split(/\n+/).flatMap(p => (p.length > most ? p.split(/(?<=[.!?。]\s)|(?<=ๆ\s)|(?<=[\u0e00-\u0e7f]{40,}\s)/) : [p]))) {
      if (out.length && out[out.length - 1].length + piece.length < most) out[out.length - 1] += (/\s$/.test(out[out.length - 1]) ? '' : '\n') + piece; else out.push(piece);
    }
    return again(out.map(text => ({ text: text.trim() })));
  }
  let most = MOST[s.layout];
  if (!most || s.layout === 'quiz' || !s.items.length) return [s];
  if (s.layout === 'bullets') {
    const wide = s.picture || s.icon ? 58 : 92, lines = s.items.reduce((n, i) => n + (i.title ? 1 : 0) + Math.ceil(i.text.length / wide) + 0.4, s.text.length / wide);
    if (lines > 13) most = Math.min(most, Math.max(2, Math.floor((s.items.length * 13) / lines)));
  }
  // Numbers and steps go on counting only within one slide, so a cycle or a pyramid is never cut.
  if (s.layout === 'diagram') return s.items.length > most ? again(evenly(s.items, 6).map(items => ({ items, layout: 'cards' as const }))) : [s];
  return s.items.length > most + (s.layout === 'bullets' ? 1 : 0) || (s.layout === 'bullets' && most < 7 && s.items.length > most) ? again(evenly(s.items, most).map(items => ({ items }))) : [s];
}

/* ---------------------------------------------------------------- motion */

/** Brings the parts of a slide in, one after another, or one with each click. */
function bring(s: Sheet, beats: Beat[], style: Style, how: AiSlide['animate']): number {
  const one = (els: SlideElement[]): SlideElement[] => { const seen = els.filter(e => !e.placeholder); return seen.length > 1 ? [s.together(seen)] : seen; };
  const ready = beats.map(b => ({ ...b, els: b.effect ? b.els.filter(e => !e.placeholder) : one(b.els), along: b.along?.length ? one(b.along) : [] })).filter(b => b.els.length);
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
function transitionOf(name: string, first: boolean): Partial<Transition> {
  const type = TRANSITIONS.find(t => t.toLowerCase() === name.toLowerCase().replace(/[^a-z]/g, ''));
  return type && type !== 'morph' ? { type, duration: 700 } : first ? { type: 'fade', duration: 500 } : MORPH(800);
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
export function buildAiDeck(ai: AiDeck, { icons, pictures }: Parts): { deck: Deck; issues: Issue[] } {
  const style = styleOf(ai.look, FONTS.map(f => f.family)), issues = [...ai.issues], assets: Deck['assets'] = {}, slides: Slide[] = [];
  const stored = (p: Picture | null): Stored | undefined => {
    const meta = p ? pictures.get(pictureKey(p)) : undefined;
    if (!meta) return undefined;
    assets[meta.id] = meta;
    return { id: meta.id, w: meta.w || 800, h: meta.h || 600, vector: meta.mime === 'image/svg+xml' };
  };
  let part = 0;
  for (const whole of ai.slides) {
    const pieces = place(whole, stored);
    if (pieces.length > 1) issues.push({ slide: whole.n, code: 'split', detail: String(pieces.length) });
    for (const name of new Set([whole.icon, ...[...whole.items, ...whole.blocks, ...whole.blocks.flatMap(b => b.items)].map(i => i.icon)])) if (name && !findIcon(icons, name)) issues.push({ slide: whole.n, code: 'icon', detail: name });
    if (whole.picture && pictureKey(whole.picture) && !stored(whole.picture)) issues.push({ slide: whole.n, code: 'picture' });
    for (const a of pieces) {
      if (a.layout === 'section') part++;
      const s = new Sheet(style.theme, icons), scene = ownScene(s, a) ?? style.draw(s, KINDS[a.layout] ?? 'page', part);
      const job: Job = { s, a, style, scene, part, stored, issue: (code, detail) => issues.push({ slide: whole.n, code, ...(detail && { detail }) }) };
      const beats = DRAW[a.layout](job), end = bring(s, beats, style, a.animate);
      if (a.elements.length) drawFree(job, a.animate === 'none', end);
      slides.push(s.slide({ back: scene.back, notes: a.notes, transition: transitionOf(a.transition, !slides.length), name: a.title.replace(/\s*\n\s*/g, ' ').slice(0, 80) }));
    }
  }
  const deck = deckOf(ai.title, style.theme, slides, { showSlideNumbers: ai.numbers });
  return { deck: { ...deck, assets }, issues };
}
