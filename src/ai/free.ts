import { ink, lin, LOOP, type Play } from '../home/templates/kit';
import { effectsFor } from '../engine/presets';
import { makeImage, NONE, solid } from '../model/factory';
import type { Animation, Color, Paint, Rect, SlideElement, Stroke } from '../model/types';
import { SHAPES } from '../render/shapes';
import { parsePathData } from '../render/pathdata';
import { textHeight, textWidth } from '../render/text/layout';
import type { Job } from './layouts';
import { numberOf, readPicture, words, type Raw } from './read';
import { bodyOf, H, W, type Sheet } from './sheet';
import { hexOf } from './styles';

/* Things an assistant places by itself, on a slide of its own or on top of a layout. */

const NAMED: Record<string, string> = {
  white: '#ffffff', black: '#000000', red: '#e03131', green: '#2f9e44', blue: '#1c7ed6', yellow: '#fcc419', orange: '#f76707', purple: '#7048e8', pink: '#e64980', gray: '#868e96', grey: '#868e96', brown: '#8b5e3c', teal: '#0c8599', gold: '#e0a82e', navy: '#1b2a4e',
};
const THEME = /^@?(bg2?|text2?|accent[1-6])$/i;

export function colorOf(v: unknown): Color | undefined {
  if (typeof v !== 'string') return undefined;
  const text = v.trim().toLowerCase(), own = THEME.exec(text);
  if (own) return `@${own[1]}`;
  if (/^#[0-9a-f]{8}$/.test(text)) return text;
  return hexOf(text) ?? (Object.hasOwn(NAMED, text) ? NAMED[text] : text === 'accent' ? '@accent1' : undefined);
}
/** One colour, or several for a blend from the first to the last. */
export function paintOf(v: unknown, angle: unknown): Paint | undefined {
  if (v === 'none' || v === 'transparent') return NONE;
  if (Array.isArray(v)) { const stops = v.map(colorOf).filter(c => c !== undefined).slice(0, 8); return stops.length > 1 ? lin(angle === undefined ? 90 : numberOf(angle), ...stops) : stops.length ? solid(stops[0]) : undefined; }
  const color = colorOf(v);
  return color ? solid(color) : undefined;
}

const has = (r: Raw, name: string): boolean => r[name] !== undefined && r[name] !== null && r[name] !== '';
const within = (v: unknown, low: number, high: number, other: number): number => (v === undefined || v === null || v === '' ? other : Math.min(high, Math.max(low, numberOf(v))));

function strokeOf(r: Raw, color: Color | undefined, width: number): Stroke {
  const dash = words(r.dash);
  return ink(color ?? '@text', width, dash === 'dot' || dash === 'dotted' ? { dash: 'dot' } : dash && dash !== 'none' && dash !== 'solid' && dash !== 'false' ? { dash: 'dash' } : {});
}

const PRESETS: Record<string, string> = { circle: 'ellipse', oval: 'ellipse', square: 'rect', rectangle: 'rect', rounded: 'roundRect', roundedrect: 'roundRect', roundrect: 'roundRect', arrow: 'arrowRight', checkmark: 'check' };
const shapeName = (v: unknown): string => {
  const name = words(v), key = name.toLowerCase().replace(/[^a-z\d]/g, '');
  return Object.hasOwn(PRESETS, key) ? PRESETS[key] : SHAPES.find(x => x.id.toLowerCase() === key)?.id ?? 'rect';
};

function make(job: Job, r: Raw): SlideElement | null {
  const { s, a } = job;
  const kind = (words(r.type) || (has(r, 'text') ? 'text' : has(r, 'd') ? 'path' : has(r, 'icon') ? 'icon' : has(r, 'shape') ? 'shape' : 'picture')).toLowerCase();
  const x = within(r.x, -4000, 5000, 72), y = within(r.y, -4000, 5000, 72), w = within(r.w ?? r.width, 1, 6000, 0), h = within(r.h ?? r.height, 1, 6000, 0), color = colorOf(r.color);
  const say = (size: number) => ({
    size: within(r.size ?? r.fontSize, 6, 600, size), weight: has(r, 'weight') ? within(r.weight, 100, 900, 400) : r.bold === true ? 700 : 400, ...(r.italic === true && { italic: true }), font: /^head/i.test(words(r.font)) ? '@heading' : '@body',
    align: /center|centre/.test(words(r.align)) ? 'center' as const : /right/.test(words(r.align)) ? 'right' as const : 'left' as const, lh: within(r.lineHeight, 0.7, 3, 1.35),
  });
  switch (kind) {
    case 'text': case 'heading': case 'title': {
      const text = words(r.text ?? r.content);
      if (!text) return null;
      return s.say(text, x, y, w || Math.max(80, W - x - 60), { ...say(kind === 'text' ? 26 : 44), color: color ?? job.scene.ink, v: /middle|center/.test(words(r.valign)) ? 'middle' : 'top' }, h || undefined);
    }
    case 'line': case 'arrow': case 'connector': {
      const x1 = within(r.x1 ?? r.x, -4000, 5000, 72), y1 = within(r.y1 ?? r.y, -4000, 5000, 72), x2 = within(r.x2, -4000, 5000, x1 + w), y2 = within(r.y2, -4000, 5000, y1 + h), head = words(r.arrow) || (kind === 'arrow' ? 'end' : '');
      return s.line(x1, y1, x2, y2, strokeOf(r, color ?? colorOf(r.stroke), within(r.width ?? r.strokeWidth, 0.5, 80, 4)), { ...(/end|both|true/.test(head) && { endHead: 'triangle' }), ...(/start|both/.test(head) && { startHead: 'triangle' }) });
    }
    case 'icon': {
      const size = w || h || within(r.size, 8, 1500, 80), el = s.icon(words(r.icon ?? r.name), x, y, size, color ?? '@accent1', within(r.weight ?? r.strokeWidth, 0.5, 5, 2));
      if (!el) job.issue('icon', words(r.icon ?? r.name));
      return el;
    }
    case 'path': case 'drawing': {
      const d = words(r.d ?? r.path);
      if (d.length > 20_000 || !/^\s*m/i.test(d) || !parsePathData(d).some(p => p.nodes.length > 1)) { job.issue('element', kind); return null; }
      const fill = paintOf(r.fill, r.angle), stroke = colorOf(r.stroke) ?? (fill ? undefined : color ?? '@text');
      // The outline is written in slide units; x and y move it as a whole.
      const el = s.draw(d, fill, stroke ? { stroke: strokeOf(r, stroke, within(r.strokeWidth ?? r.width, 0.5, 80, 4)) } : {});
      if (has(r, 'x')) el.x += x;
      if (has(r, 'y')) el.y += y;
      return el;
    }
    case 'picture': case 'image': case 'svg': {
      const picture = readPicture(r.svg ?? r.data ?? r.picture ?? r.src ?? r.describe ?? r), file = job.stored(picture);
      if (!picture) return null;
      const bw = w || 420, bh = h || (file ? (bw * file.h) / file.w : 300);
      if (!file) { job.issue('picture-wanted', picture.describe); return picture.describe ? s.wanted({ x, y, w: bw, h: bh }, picture.describe, '@bg2') : null; }
      const k = Math.min(bw / file.w, bh / file.h);
      return s.add(makeImage(file.id, x + (bw - file.w * k) / 2, y + (bh - file.h * k) / 2, file.w * k, file.h * k, { alt: picture.describe || a.title }));
    }
    default: {
      const name = shapeName(kind === 'shape' ? r.shape ?? r.name ?? r.preset : r.shape ?? kind), line = colorOf(r.stroke), fill = paintOf(r.fill ?? r.color, r.angle) ?? (line ? NONE : solid('@accent1'));
      const text = words(r.text), sw = w || h || 160, sh = h || w || 160, round: Record<string, number> = has(r, 'radius') ? { r: Math.min(0.5, numberOf(r.radius) / Math.min(sw, sh)) } : {};
      const back = fill.type === 'solid' ? fill.color : '@accent1', ownInk = colorOf(r.textColor) ?? s.on(back.length === 9 ? '@bg' : back);
      const body = text ? { ...bodyOf(text, { ...say(24), align: has(r, 'align') ? say(24).align : 'center', color: ownInk, v: 'middle' }, true), padding: [10, 14, 10, 14] as [number, number, number, number] } : undefined;
      return s.shape(has(r, 'radius') && name === 'rect' ? 'roundRect' : name, x, y, sw, sh, fill, { ...(line && { stroke: strokeOf(r, line, within(r.strokeWidth, 0.5, 80, 3)) }), ...(body && { text: body }) }, round);
    }
  }
}

const effectName = (cls: 'entrance' | 'emphasis' | 'exit', v: unknown): string | undefined => { const key = words(v).toLowerCase().replace(/[^a-z]/g, ''); return key ? effectsFor(cls).find(e => e.id.toLowerCase() === key)?.id : undefined; };

/** Movement written as a distance [dx, dy] or as an outline that starts where the thing rests. */
function moveOf(v: unknown): string | undefined {
  if (Array.isArray(v) && v.length >= 2) return `M0 0L${numberOf(v[0])} ${numberOf(v[1])}`;
  const d = words(v);
  return d.length < 5000 && /^\s*m/i.test(d) && parsePathData(d)[0]?.nodes.length > 1 ? d : undefined;
}

/** Once around a point, as an outline that starts where the thing rests. */
function orbitOf(el: SlideElement, v: unknown): string | undefined {
  if (!Array.isArray(v) || v.length < 2) return undefined;
  const cx = numberOf(v[0]) - el.x - el.w / 2, cy = numberOf(v[1]) - el.y - el.h / 2, k = 0.5523, at = (x: number, y: number) => `${(cx + x).toFixed(1)} ${(cy + y).toFixed(1)}`;
  if (Math.hypot(cx, cy) < 5) return undefined;
  let [x, y] = [-cx, -cy], d = 'M0 0';
  for (let i = 0; i < 4; i++) { const [p, q] = [-y, x]; d += `C${at(x + k * p, y + k * q)} ${at(p + k * x, q + k * y)} ${at(p, q)}`; [x, y] = [p, q]; }
  return d;
}

/** Where the words themselves are, which is often less than their box. */
function wordsAt(s: Sheet, el: SlideElement): Rect | null {
  if ((el.type !== 'text' && el.type !== 'shape') || !el.text || el.rotation) return null;
  const { padding: [top, right, bottom, left], paragraphs, vAlign } = el.text, room = el.w - left - right, w = Math.min(room, textWidth(el.text, s.colors) - left - right), h = textHeight(el.text, el.w, s.colors) - top - bottom, { align } = paragraphs[0];
  const x = align === 'center' ? (room - w) / 2 : align === 'right' ? room - w : 0, y = vAlign === 'middle' ? (el.h - top - bottom - h) / 2 : 0;
  return { x: el.x + left + x, y: el.y + top + y, w, h };
}
/** Tells about words that nobody could read. Things that move or go away again may well share a place. */
function checkWords(job: Job, made: { el: SlideElement; r: Raw }[]): void {
  const seen: Rect[] = [];
  for (const { el, r } of made) {
    if (['out', 'exit', 'move', 'orbit'].some(name => has(r, name))) continue;
    const a = wordsAt(job.s, el);
    if (!a) continue;
    const slack = 10, meets = seen.some(b => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > slack && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > slack);
    if (meets || a.x < -slack || a.y < -slack || a.x + a.w > W + slack || a.y + a.h > H + slack) job.issue('overlap', words(r.text ?? r.content));
    seen.push(a);
  }
}

/** Draws them and gives them their motion. Things with `step` wait for a click: 1 for the first click, 2 for the next. */
export function drawFree(job: Job, still: boolean, from: number): void {
  const { s } = job, made: { el: SlideElement; r: Raw; step: number }[] = [];
  for (const r of job.a.elements) {
    const el = make(job, r);
    if (!el) continue;
    if (has(r, 'rotate') || has(r, 'rotation')) el.rotation = numberOf(r.rotate ?? r.rotation) % 360;
    if (has(r, 'opacity')) { const o = numberOf(r.opacity); el.opacity = Math.min(1, Math.max(0, o > 1 ? o / 100 : o)); }
    const key = words(r.key).slice(0, 60);
    if (key) el.morphKey = key;
    made.push({ el, r, step: Math.min(99, Math.max(0, Math.round(numberOf(r.step ?? r.click)))) });
  }
  checkWords(job, made);
  if (still) return;
  let clicked = 0;
  const layout = s.animations.splice(0), first0 = layout.findIndex(a => a.start.on === 'click'), later = first0 < 0 ? [] : layout.splice(first0);
  s.animations.push(...layout);
  let placed = false;
  for (const { el, r, step } of [...made].sort((a, b) => a.step - b.step)) {
    // What needs no click comes before the clicks of the layout.
    if (step && !placed) { s.animations.push(...later); placed = true; }
    const wait = within(r.delay, 0, 60_000, 0), orbit = orbitOf(el, r.orbit), ms = !orbit && (has(r, 'ms') || has(r, 'duration')) ? within(r.ms ?? r.duration, 50, 60_000, 600) : undefined, enter = effectName('entrance', r.in ?? r.enter ?? r.entrance) ?? (step ? 'fade' : undefined);
    const first = step > 0 && step !== clicked, base = step ? 0 : from;
    let lead: Animation | undefined;
    const play = (at: number): Play => (step ? lead ? { on: lead, delay: at } : { on: first ? 'click' : 'with', delay: at } : { at: base + at });
    if (enter) { lead = s.enter(el, enter, { ...play(wait), ...(ms !== undefined && { ms }) }); clicked = step; }
    const after = (enter ? ms ?? 600 : 0), move = moveOf(r.move), stress = effectName('emphasis', r.emphasis ?? r.effect), loop = effectName('emphasis', r.loop), gone = effectName('exit', r.out ?? r.exit);
    if (move) s.move(el, move, { ...play(wait + after), ms: ms && !enter ? ms : 1600, ...(r.loop === true && { repeat: LOOP, auto: true }) });
    if (orbit) s.move(el, orbit, { ...play(wait), ms: within(r.ms ?? r.duration, 500, 600_000, 12_000), ease: 'linear', repeat: LOOP });
    if (stress) s.stress(el, stress, play(wait + after));
    if (loop) s.stress(el, loop, { ...play(wait + after), repeat: LOOP });
    if (gone) s.leave(el, gone, play(wait + after + 1600));
  }
  if (!placed) s.animations.push(...later);
}
