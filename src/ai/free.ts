import { ink } from '../home/templates/kit';
import { refitLine } from '../editor/inspector/lineKind';
import { FONTS } from '../fonts';
import { NONE, solid } from '../model/factory';
import type { Color, ElementBase, LineElement, Rect, SlideElement, Stroke } from '../model/types';
import { SHAPES } from '../render/shapes';
import { parsePathData } from '../render/pathdata';
import { textHeight, textWidth } from '../render/text/layout';
import { drawChart } from './chart';
import { colorOf, paintOf } from './colors';
import { dress, has, within } from './extras';
import { framed, type Job } from './layouts';
import { animate, type Placed } from './motion';
import { DEEPEST, isRaw, numberOf, partsOf, pictureIn, readChart, words, type Raw } from './read';
import { bodyOf, H, W, type Sheet } from './sheet';

/* Things an assistant places by itself, on a slide of its own or on top of a layout. */

function strokeOf(r: Raw, color: Color | undefined, width: number): Stroke {
  const dash = words(r.dash);
  return ink(color ?? '@text', width, dash === 'dot' || dash === 'dotted' ? { dash: 'dot' } : dash && dash !== 'none' && dash !== 'solid' && dash !== 'false' ? { dash: 'dash' } : {});
}

/** A line that bows to one side by `bend` px, or goes around corners. */
function bent(x1: number, y1: number, x2: number, y2: number, r: Raw): Partial<LineElement> {
  if (r.elbow === true) return { kind: 'elbow' };
  const bend = within(r.bend, -2000, 2000, 0), dx = x2 - x1, dy = y2 - y1, long = Math.hypot(dx, dy);
  if (!bend || !long) return {};
  // Handles stand 4/3 as far out as the middle of the curve.
  const out = { x: (dy / long) * bend * (4 / 3), y: (-dx / long) * bend * (4 / 3) }, left = Math.min(x1, x2), top = Math.min(y1, y2), at = (t: number) => ({ x: x1 + dx * t + out.x - left, y: y1 + dy * t + out.y - top });
  return { kind: 'curve', c1: at(0.25), c2: at(0.75) };
}

const PRESETS: Record<string, string> = { circle: 'ellipse', oval: 'ellipse', square: 'rect', rectangle: 'rect', rounded: 'roundRect', roundedrect: 'roundRect', roundrect: 'roundRect', arrow: 'arrowRight', checkmark: 'check' };
const shapeName = (v: unknown): string => {
  const name = words(v), key = name.toLowerCase().replace(/[^a-z\d]/g, '');
  return Object.hasOwn(PRESETS, key) ? PRESETS[key] : SHAPES.find(x => x.id.toLowerCase() === key)?.id ?? SHAPES.find(x => key.length > 3 && x.id.toLowerCase().startsWith(key.replace(/\d+$/, '')))?.id ?? 'rect';
};

/** "heading", "body" or the name of a font the app has. */
const fontName = (v: unknown): string => { const name = words(v).toLowerCase(); return name.startsWith('head') ? '@heading' : FONTS.find(f => f.family.toLowerCase() === name)?.family ?? '@body'; };

function make(job: Job, r: Raw): SlideElement | null {
  const { s, a } = job;
  const kind = (words(r.type) || (has(r, 'text') ? 'text' : has(r, 'd') ? 'path' : has(r, 'icon') ? 'icon' : has(r, 'shape') ? 'shape' : 'picture')).toLowerCase();
  const x = within(r.x, -4000, 5000, 72), y = within(r.y, -4000, 5000, 72), w = within(r.w ?? r.width, 1, 6000, 0), h = within(r.h ?? r.height, 1, 6000, 0), color = colorOf(r.color);
  const say = (size: number) => ({
    size: within(r.size ?? r.fontSize, 6, 600, size), weight: has(r, 'weight') ? within(r.weight, 100, 900, 400) : r.bold === true ? 700 : 400, ...(r.italic === true && { italic: true }), font: fontName(r.font),
    align: /center|centre/.test(words(r.align)) ? 'center' as const : /right/.test(words(r.align)) ? 'right' as const : 'left' as const, lh: within(r.lineHeight, 0.7, 3, 1.35),
  });
  switch (kind) {
    case 'text': case 'heading': case 'title': {
      const text = words(r.text ?? r.content);
      if (!text) return null;
      const el = s.say(text, x, y, w || Math.max(80, W - x - 60), { ...say(kind === 'text' ? 26 : 44), color: color ?? (Array.isArray(r.color) ? colorOf(r.color[0]) : undefined) ?? job.scene.ink, v: /middle|center/.test(words(r.valign)) ? 'middle' : 'top' }, h || undefined);
      const back = paintOf(r.fill, r.angle), line = colorOf(r.stroke);
      if (back) el.fill = back;
      if (line) el.stroke = strokeOf(r, line, within(r.strokeWidth, 0.5, 80, 3));
      if (has(r, 'radius')) el.radius = within(r.radius, 0, 2000, 0);
      return el;
    }
    case 'chart': case 'graph': {
      const chart = readChart(r, code => job.issue(code));
      if (!chart) { job.issue('chart'); return null; }
      const els = drawChart(s, chart, { x, y, w: w || 560, h: h || 360 }).flatMap(b => [...b.els, ...b.along ?? []]);
      return els.length ? s.together(els) : null;
    }
    case 'line': case 'arrow': case 'connector': {
      const x1 = within(r.x1 ?? r.x, -4000, 5000, 72), y1 = within(r.y1 ?? r.y, -4000, 5000, 72), x2 = within(r.x2, -4000, 5000, x1 + w), y2 = within(r.y2, -4000, 5000, y1 + h), head = words(r.arrow) || (kind === 'arrow' ? 'end' : '');
      const el = s.line(x1, y1, x2, y2, strokeOf(r, color ?? colorOf(r.stroke), within(r.width ?? r.strokeWidth, 0.5, 80, 4)), { ...(/end|both|true/.test(head) && { endHead: 'triangle' }), ...(/start|both/.test(head) && { startHead: 'triangle' }), ...bent(x1, y1, x2, y2, r) });
      if (el.c1) refitLine(el);
      return el;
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
    case 'picture': case 'image': case 'photo': case 'svg': {
      const picture = pictureIn(r), file = job.stored(picture);
      if (!picture) return null;
      const bw = w || 420, bh = h || (file ? (bw * file.h) / file.w : 300);
      if (!file) { job.issue('picture-wanted', picture.describe); return picture.describe ? s.wanted({ x, y, w: bw, h: bh }, picture.describe, '@bg2') : null; }
      return s.add(framed(file, { x, y, w: bw, h: bh }, has(r, 'radius') ? numberOf(r.radius) || 0 : 0, picture.describe || a.title));
    }
    default: {
      const name = shapeName(kind === 'shape' ? r.shape ?? r.name ?? r.preset : r.shape ?? kind), line = colorOf(r.stroke), fill = paintOf(r.fill ?? r.color, r.angle) ?? (line ? NONE : solid('@accent1'));
      const text = words(r.text), sw = w || h || 160, sh = h || w || 160, round: Record<string, number> = has(r, 'radius') ? { r: Math.min(0.5, numberOf(r.radius) / Math.min(sw, sh)) } : {};
      for (const [key, v] of isRaw(r.adjust) ? Object.entries(r.adjust).slice(0, 8) : []) if (Number.isFinite(v)) round[key] = v as number;
      const back = fill.type === 'solid' ? fill.color : '@accent1', ownInk = colorOf(r.textColor) ?? s.on(back.length === 9 ? '@bg' : back);
      const body = text ? { ...bodyOf(text, { ...say(24), align: has(r, 'align') ? say(24).align : 'center', color: ownInk, v: 'middle' }, true), padding: [10, 14, 10, 14] as [number, number, number, number] } : undefined;
      return s.shape(has(r, 'radius') && name === 'rect' ? 'roundRect' : name, x, y, sw, sh, fill, { ...(line && { stroke: strokeOf(r, line, within(r.strokeWidth, 0.5, 80, 3)) }), ...(body && { text: body }) }, round);
    }
  }
}

/** Where the words themselves are, which is often less than their box. */
function wordsAt(s: Sheet, el: SlideElement): Rect | null {
  if ((el.type !== 'text' && el.type !== 'shape') || !el.text || el.rotation) return null;
  const { padding: [top, right, bottom, left], paragraphs, vAlign } = el.text, room = el.w - left - right, w = Math.min(room, textWidth(el.text, s.colors) - left - right), h = textHeight(el.text, el.w, s.colors) - top - bottom, { align } = paragraphs[0];
  const x = align === 'center' ? (room - w) / 2 : align === 'right' ? room - w : 0, y = vAlign === 'middle' ? (el.h - top - bottom - h) / 2 : 0;
  return { x: el.x + left + x, y: el.y + top + y, w, h };
}
/** Tells about words that nobody could read. Things that move or go away again may well share a place. */
function checkWords(job: Job, made: Placed[]): void {
  const seen: Rect[] = [];
  for (const { el, r } of made) {
    if (['out', 'exit', 'until', 'on', 'move', 'orbit', 'keys', 'then', 'curve'].some(name => has(r, name))) continue;
    const a = wordsAt(job.s, el);
    if (!a) continue;
    const slack = 10, meets = seen.some(b => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > slack && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > slack);
    if (meets || a.x < -slack || a.y < -slack || a.x + a.w > W + slack || a.y + a.h > H + slack) job.issue('overlap', words(r.text ?? r.content));
    seen.push(a);
  }
}

/** Draws them, and lets them move unless the slide stays `still`. What moves by itself waits `from` ms for the layout. */
export function drawFree(job: Job, still: boolean, from: number): void {
  const { s } = job, made: Placed[] = [], named = new Map<string, SlideElement>();
  const toSlide = (n: number): NonNullable<ElementBase['link']> => { const link = { type: 'slide' as const, slideId: '' }; job.links.push({ link, n }); return link; };
  const add = (r: Raw, depth = 0): SlideElement | null => {
    const parts = partsOf(r), kids = parts.length || Array.isArray(r.elements) || Array.isArray(r.children) ? (depth < DEEPEST ? parts : []).flatMap(k => add(k, depth + 1) ?? []) : undefined;
    const el = !kids ? make(job, r) : kids.length ? s.together(kids) : null;
    if (!el) return null;
    if (has(r, 'rotate') || has(r, 'rotation')) el.rotation = numberOf(r.rotate ?? r.rotation) % 360;
    if (has(r, 'opacity')) { const o = numberOf(r.opacity); el.opacity = Math.min(1, Math.max(0, o > 1 ? o / 100 : o)); }
    const key = words(r.key).slice(0, 60), name = words(r.name).slice(0, 80);
    if (key) el.morphKey = key;
    if (name && (has(r, 'icon') || words(r.type).toLowerCase() !== 'icon')) { el.name = name; if (!named.has(name)) named.set(name, el); }
    dress(el, r, toSlide);
    made.push({ el, r });
    return el;
  };
  for (const r of job.a.elements) add(r);
  checkWords(job, made);
  if (!still) animate(s, made, named, from);
}
