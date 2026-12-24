import { createEffect, effectOf, EFFECTS } from '../../engine/presets';
import { makeAnimation } from '../../model/factory';
import { hslToRgb, rgbToHsl } from './color';
import { parseHex, paintColor, toHex } from '../../model/color';
import type { Animation, AnimClass, Color, Easing, Id, MotionPath, PathNode, Pt, SlideElement, TextBody, TextSplit } from '../../model/types';
import { note, type Ctx } from './context';
import { matchEffect } from './effects';
import { attr, bool, child, children, descendants, has, local, num, path } from './xml';

/* Reads p:timing: a tree of time containers that holds click steps, groups that start together, and effects. */

interface Effect {
  node: Element;
  cls: AnimClass;
  target: Id;
  paragraph?: number;
  /** clickEffect, withEffect or afterEffect */
  kind: 'click' | 'with' | 'after';
  /** group of effects that start together, counted within the step */
  group: number;
  delay: number;
  duration: number;
  split?: TextSplit;
}
interface StepNode { effects: Effect[]; click: boolean }

const MAX_ANIMATIONS = 4000;

/* ------------------------------------------------------------- the tree */

const cTnOf = (el: Element): Element | undefined => child(el, 'cTn');

function delayOf(cTn: Element | undefined): number {
  const cond = child(child(cTn, 'stCondLst'), 'cond');
  const raw = attr(cond, 'delay');
  if (raw === undefined || raw === 'indefinite') return 0;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(86_400_000, Math.max(0, v)) : 0;
}

const time = (raw: string | undefined): number | undefined => {
  const v = raw === undefined || raw === 'indefinite' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? Math.min(v, 3_600_000) : undefined;
};

const BEHAVIOURS = ['anim', 'animEffect', 'animScale', 'animRot', 'animClr', 'animMotion', 'set'];
const behaviours = (node: Element) => [...descendants(child(node, 'childTnLst') ?? node, ...BEHAVIOURS)];
const behaviourTiming = (b: Element) => cTnOf(child(b, 'cBhvr') ?? b);

/** How long one pass takes: the latest end among everything the effect changes. */
function passOf(node: Element): number {
  let end = 0, sets = true;
  for (const b of behaviours(node)) {
    const cTn = behaviourTiming(b);
    if (local(b) === 'set') continue;
    sets = false;
    const once = time(attr(cTn, 'dur')) ?? 0;
    const repeats = Math.max(1, (num(cTn, 'repeatCount') ?? 1000) / 1000);
    end = Math.max(end, delayOf(cTn) + once * (bool(cTn, 'autoRev') ? 2 : 1) * repeats);
  }
  return sets ? 0 : end || (time(attr(node, 'dur')) ?? 500);
}

function targetOf(ctx: Ctx, node: Element): { id: Id; paragraph?: number } | null {
  for (const b of behaviours(node)) {
    const sp = path(child(b, 'cBhvr'), 'tgtEl', 'spTgt');
    const id = ctx.ids.get(attr(sp, 'spid') ?? '');
    if (!id) continue;
    const range = path(sp, 'txEl', 'pRg');
    return range ? { id, paragraph: num(range, 'st') ?? 0 } : { id };
  }
  return null;
}

const CLASSES: Record<string, AnimClass> = { entr: 'entrance', exit: 'exit', emph: 'emphasis', path: 'path' };

function iteration(node: Element, duration: number): TextSplit | undefined {
  const it = child(node, 'iterate');
  const type = attr(it, 'type');
  if (type !== 'lt' && type !== 'wd') return undefined;
  const pct = num(child(it, 'tmPct'), 'val'), abs = num(child(it, 'tmAbs'), 'val');
  return {
    by: type === 'lt' ? 'letter' : 'word', stagger: Math.round(abs ?? ((pct ?? 10_000) / 100_000) * duration),
    order: bool(it, 'backwards') ? 'backward' : 'forward',
  };
}

function readEffect(ctx: Ctx, node: Element, group: number): Effect | null {
  const presetClass = attr(node, 'presetClass') ?? '';
  if (presetClass === 'mediacall' || has(child(node, 'childTnLst'), 'cmd')) { note(ctx, 'media'); return null; }
  if (has(child(node, 'childTnLst'), 'audio') || has(child(node, 'subTnLst'), 'audio')) note(ctx, 'media');
  let cls = CLASSES[presetClass];
  if (!cls) {
    if (!behaviours(node).length) return null;
    // Without a class, the effect's own behaviour tells what it is.
    const fades = [...descendants(node, 'animEffect')].map(e => attr(e, 'transition'));
    cls = has(node, 'animMotion') ? 'path' : fades.includes('in') ? 'entrance' : fades.includes('out') ? 'exit' : 'emphasis';
  }
  const target = targetOf(ctx, node);
  if (!target) { note(ctx, 'animation-skipped'); return null; }
  const type = attr(node, 'nodeType') ?? '';
  const duration = passOf(node);
  return {
    node, cls, target: target.id, paragraph: target.paragraph, group, delay: delayOf(node), duration, split: iteration(node, duration),
    kind: type.startsWith('click') ? 'click' : type.startsWith('after') ? 'after' : 'with',
  };
}

/** Collects the effects of one click step. Every inner container that holds effects directly is one group. */
function readStep(ctx: Ctx, step: Element): Effect[] {
  const out: Effect[] = [];
  let group = -1;
  const visit = (el: Element, depth: number) => {
    if (depth > 40) return;
    const list = children(child(cTnOf(el) ?? el, 'childTnLst'));
    let opened = false;
    for (const c of list) {
      const cTn = cTnOf(c);
      if (!cTn) continue;
      if (attr(cTn, 'presetClass') !== undefined || attr(cTn, 'presetID') !== undefined || /Effect$/.test(attr(cTn, 'nodeType') ?? '')) {
        if (!opened) { group++; opened = true; }
        const effect = readEffect(ctx, cTn, group);
        if (effect) out.push(effect);
      } else visit(c, depth + 1);
    }
  };
  visit(step, 0);
  return out;
}

/* ------------------------------------------------------- one text, many paragraphs */

const plain = (body: TextBody) => body.paragraphs.map(p => p.runs.map(r => r.text).join(''));
const bodyOf = (el: SlideElement | undefined): TextBody | undefined => (el?.type === 'text' || el?.type === 'shape' ? el.text : undefined);

/**
 * PowerPoint animates each paragraph as its own effect. Here one animation covers the whole text and
 * its parts follow each other, so the effects of one text are gathered into the first of them.
 */
function gatherParagraphs(ctx: Ctx, steps: StepNode[], elements: Map<Id, SlideElement>): void {
  const lead = new Map<string, { effect: Effect; step: number; joined: number }>();
  steps.forEach((step, si) => {
    step.effects = step.effects.filter(e => {
      const key = `${e.target}|${e.cls}|${attr(e.node, 'presetID') ?? ''}`;
      const first = lead.get(key);
      if (e.paragraph === undefined) {
        if (!first) lead.set(key, { effect: e, step: si, joined: 1 });
        return true;
      }
      if (!first) { lead.set(key, { effect: e, step: si, joined: 1 }); return true; }
      // The panel behind the text already has this effect; the text comes along with it.
      if (first.effect.paragraph === undefined) return false;
      if (first.joined++ === 1 && !first.effect.split) {
        const together = first.step === si && first.effect.group === e.group;
        const stagger = together ? Math.max(0, e.delay - first.effect.delay) : first.effect.duration + e.delay;
        if (stagger > 0) first.effect.split = { by: 'paragraph', stagger: Math.round(stagger), order: 'forward' };
      }
      if (first.step !== si) note(ctx, 'paragraph-build');
      return false;
    });
  });
  for (const { effect } of lead.values()) {
    const body = bodyOf(elements.get(effect.target));
    if (effect.paragraph === undefined || effect.split || !body) continue;
    // Only some of the paragraphs are animated, which cannot be told apart from the rest.
    if (plain(body).filter(t => t.trim()).length > 1) note(ctx, 'paragraph-build');
  }
}

/* --------------------------------------------------------------- values */

/** Position over time for a start and an end that ease over the given shares of the duration. */
function trapezoid(t: number, accel: number, decel: number): number {
  const v = 1 / (1 - accel / 2 - decel / 2);
  if (t < accel) return (v * t * t) / (2 * accel);
  if (t > 1 - decel) return 1 - (v * (1 - t) ** 2) / (2 * decel);
  return v * (t - accel / 2);
}

const easings = new Map<string, Easing>();
/** Closest cubic-bezier to PowerPoint's smooth start and smooth end. */
export function easingFor(accel: number, decel: number): Easing {
  let a = Math.min(1, Math.max(0, accel)), d = Math.min(1, Math.max(0, decel));
  if (a + d > 1) { const s = a + d; a /= s; d /= s; }
  if (a < 0.01 && d < 0.01) return 'linear';
  if (a > 0.99) return 'quadIn';
  if (d > 0.99) return 'quadOut';
  const key = `${a.toFixed(2)},${d.toFixed(2)}`;
  const known = easings.get(key);
  if (known) return known;
  const speed = 1 / (1 - a / 2 - d / 2);
  let best = Infinity, p: [number, number, number, number] = [0, 0, 1, 1];
  for (let x1 = 0; x1 <= 1.001; x1 += 0.05) {
    for (let x2 = 0; x2 <= 1.001; x2 += 0.05) {
      const y1 = a ? 0 : Math.min(1, x1 * speed), y2 = d ? 1 : Math.max(0, 1 - (1 - x2) * speed);
      let miss = 0;
      for (let s = 0.1; s < 0.95; s += 0.1) {
        const u = 1 - s, k1 = 3 * u * u * s, k2 = 3 * u * s * s, k3 = s ** 3;
        miss += (k1 * y1 + k2 * y2 + k3 - trapezoid(Math.min(1, k1 * x1 + k2 * x2 + k3), a, d)) ** 2;
      }
      if (miss < best) { best = miss; p = [round(x1), round(y1), round(x2), round(y2)]; }
    }
  }
  const easing: Easing = { type: 'bezier', p };
  easings.set(key, easing);
  return easing;
}

const round = (v: number, digits = 3) => { const k = 10 ** digits; const r = Math.round(v * k) / k; return r === 0 ? 0 : r; };

function easingOf(node: Element): Easing {
  const all = [node, ...behaviours(node).map(behaviourTiming).filter(e => e !== undefined)];
  const bounce = Math.max(num(node, 'p14:presetBounceEnd') ?? 0, ...behaviours(node).map(b => num(b, 'p14:bounceEnd') ?? 0));
  if (bounce > 0) return { type: 'spring', bounce: Math.min(1, 0.25 + bounce / 200_000) };
  const pick = (name: string) => all.map(e => num(e, name)).find(v => v !== undefined && v > 0) ?? 0;
  return easingFor(pick('accel') / 100_000, pick('decel') / 100_000);
}

/** Motion path text, in fractions of the slide, to nodes in slide px. */
export function readMotionPath(text: string, size: { w: number; h: number }): MotionPath | null {
  const tokens = text.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z]/g) ?? [];
  const nodes: PathNode[] = [];
  let at: Pt = { x: 0, y: 0 }, i = 0, command = '', closed = false;
  const px = (p: Pt): Pt => ({ x: round(p.x * size.w, 2), y: round(p.y * size.h, 2) });
  const read = (relative: boolean): Pt | null => {
    const x = Number(tokens[i]), y = Number(tokens[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    i += 2;
    return relative ? { x: at.x + x, y: at.y + y } : { x, y };
  };
  while (i < tokens.length && nodes.length < 5000) {
    if (/^[a-zA-Z]$/.test(tokens[i])) command = tokens[i++];
    const kind = command.toUpperCase(), relative = command !== kind;
    if (kind === 'Z') { closed = true; command = ''; continue; }
    if (kind === 'M' || kind === 'L') {
      const p = read(relative);
      if (!p) break;
      nodes.push(px(p)); at = p;
      if (kind === 'M') command = relative ? 'l' : 'L';
    } else if (kind === 'C') {
      const c1 = read(relative), c2 = c1 && read(relative), p = c2 && read(relative);
      if (!c1 || !c2 || !p) break;
      if (!nodes.length) nodes.push({ x: 0, y: 0 });
      nodes[nodes.length - 1].hout = px(c1);
      nodes.push({ ...px(p), hin: px(c2) }); at = p;
    } else if (kind === 'E' || tokens[i] === undefined) break;
    else i++;
  }
  if (nodes.length < 2) return null;
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (closed && nodes.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 0.5) {
    if (last.hin) first.hin = last.hin;
    nodes.pop();
  }
  return { nodes, closed, orient: false };
}

function motionPath(ctx: Ctx, node: Element): MotionPath | null {
  const motion = [...descendants(node, 'animMotion')][0];
  if (!motion) return null;
  const text = attr(motion, 'path');
  if (text) return readMotionPath(text, ctx.job.size);
  const by = child(motion, 'by') ?? child(motion, 'to');
  if (!by) return null;
  return {
    nodes: [{ x: 0, y: 0 }, { x: round(((num(by, 'x') ?? 0) / 100_000) * ctx.job.size.w, 2), y: round(((num(by, 'y') ?? 0) / 100_000) * ctx.job.size.h, 2) }],
    closed: false, orient: false,
  };
}

/** Colour an effect ends on. Some effects give it as a change in hue instead of a colour. */
function targetColor(ctx: Ctx, node: Element, el: SlideElement | undefined): Color | undefined {
  for (const change of descendants(node, 'animClr')) {
    const direct = ctx.colors.within(child(change, 'to'));
    if (direct) return direct;
    const by = path(change, 'by', 'hsl');
    if (!by) continue;
    const start = el && 'fill' in el ? paintColor(ctx.job.theme, el.fill, '#808080') : '#808080';
    const hsl = rgbToHsl(parseHex(start));
    const next = (v: number, add: number) => Math.min(1, Math.max(0, v + add / 100_000));
    return toHex(hslToRgb({ h: hsl.h + (num(by, 'h') ?? 0) / 21_600_000, s: next(hsl.s, num(by, 's') ?? 0), l: next(hsl.l, num(by, 'l') ?? 0) }));
  }
  return undefined;
}

function ownValues(ctx: Ctx, effect: string, node: Element, el: SlideElement | undefined): Animation['options'] {
  const first = (name: string) => [...descendants(node, name)][0];
  switch (effect) {
    case 'grow': {
      const by = child(first('animScale'), 'by') ?? child(first('animScale'), 'to');
      if (!by) return {};
      const x = (num(by, 'x') ?? 100_000) / 100_000, y = (num(by, 'y') ?? 100_000) / 100_000;
      const axis = x === y ? 'both' : y === 1 ? 'horizontal' : x === 1 ? 'vertical' : 'both';
      return { axis, amount: round(axis === 'vertical' ? y : axis === 'horizontal' ? x : Math.max(x, y) > 1 ? Math.max(x, y) : Math.min(x, y)) };
    }
    case 'spin': { const by = num(first('animRot'), 'by'); return by ? { degrees: round(by / 60_000) } : {}; }
    case 'transparency': {
      const shown = /opacity:\s*([\d.]+)/.exec(attr(first('animEffect'), 'prLst') ?? '');
      const set = [...descendants(node, 'strVal', 'fltVal')].map(v => num(v, 'val')).find(v => v !== undefined);
      const left = shown ? Number(shown[1]) : set;
      return left !== undefined && left >= 0 && left <= 1 ? { amount: round(1 - left) } : {};
    }
    case 'colorFill': case 'colorText': case 'colorStroke': {
      const color = targetColor(ctx, node, el);
      return color && color !== 'transparent' ? { color } : {};
    }
    default: return {};
  }
}

/* ------------------------------------------------------------ building */

function repeatOf(node: Element): Animation['repeat'] {
  const raw = attr(node, 'repeatCount');
  if (raw === undefined && attr(node, 'repeatDur') !== 'indefinite') return { mode: 'count', count: 1 };
  if (raw === 'indefinite' || raw === undefined) {
    const untilNext = children(child(node, 'endCondLst'), 'cond').some(c => attr(c, 'evt') === 'onNext');
    return { mode: untilNext ? 'until-next' : 'until-slide-end' };
  }
  const count = Number(raw) / 1000;
  return { mode: 'count', count: Number.isFinite(count) && count > 0 ? Math.min(count, 100_000) : 1 };
}

function afterOf(node: Element, cls: AnimClass): Animation['after'] {
  const later = child(node, 'subTnLst');
  for (const set of later ? descendants(later, 'set') : []) {
    if ([...descendants(set, 'attrName')].some(n => n.textContent === 'style.visibility') && [...descendants(set, 'strVal')].some(v => attr(v, 'val') === 'hidden')) return 'hide';
  }
  return attr(node, 'fill') === 'remove' && cls !== 'entrance' ? 'reset' : 'hold';
}

function build(ctx: Ctx, e: Effect, el: SlideElement | undefined): Animation | null {
  const { node, cls, target } = e;
  const shared = { duration: Math.round(e.duration), autoReverse: bool(node, 'autoRev') ?? false, repeat: repeatOf(node), after: afterOf(node, cls) };
  if (cls === 'path') {
    const motion = motionPath(ctx, node);
    if (!motion) { note(ctx, 'animation-skipped'); return null; }
    return makeAnimation(target, { ...shared, cls, effect: 'path', options: {}, easing: easingOf(node), path: motion, ...(e.split ? { split: e.split } : {}) });
  }
  const kind = cls as 'entrance' | 'emphasis' | 'exit';
  const filter = [...descendants(node, 'animEffect')].map(a => attr(a, 'filter')).find(Boolean);
  const match = matchEffect(kind, num(node, 'presetID') ?? 0, num(node, 'presetSubtype') ?? 0, filter);
  const anim = createEffect(kind, match.effect, target);
  Object.assign(anim, shared);
  if (anim.effect === 'pulse' && match.name === 'Pulse') anim.duration = anim.duration || 500;
  anim.options = { ...anim.options, ...match.options, ...ownValues(ctx, match.effect, node, el) };
  if (!match.ownEasing) anim.easing = easingOf(node);
  delete anim.split;
  if (e.split) anim.split = e.split;
  // Effects that only make sense letter by letter keep their own way of splitting.
  else if ((match.effect === 'typewriter' || match.effect === 'erase') && bodyOf(el)) anim.split = { by: 'letter', stagger: 40, order: 'forward' };
  if (!match.same) note(ctx, 'animation-replaced', `${match.name} → ${(EFFECTS[anim.effect] ?? effectOf(anim))?.label.en ?? anim.effect}`);
  return anim;
}

function partCount(el: SlideElement | undefined, by: TextSplit['by']): number {
  const body = bodyOf(el);
  if (!body) return 1;
  const lines = plain(body).filter(t => t.trim());
  if (by === 'paragraph') return lines.length;
  const parts = new Intl.Segmenter(undefined, { granularity: by === 'word' ? 'word' : 'grapheme' });
  return lines.reduce((n, l) => n + [...parts.segment(l)].filter(s => s.segment.trim()).length, 0);
}

/** Turns the steps of one sequence into animations, each tied to what it starts with or after. */
function emit(ctx: Ctx, steps: StepNode[], elements: Map<Id, SlideElement>, trigger: Id | undefined, out: Animation[]): void {
  for (const step of steps) {
    const groups = new Map<number, { effect: Effect; anim: Animation }[]>();
    for (const effect of step.effects) {
      if (out.length + step.effects.length > MAX_ANIMATIONS) return;
      const anim = build(ctx, effect, elements.get(effect.target));
      if (!anim) continue;
      const list = groups.get(effect.group);
      if (list) list.push({ effect, anim }); else groups.set(effect.group, [{ effect, anim }]);
    }
    /** The animation that ends last so far, which the next group waits for. */
    let latest: { id: Id; end: number } | undefined;
    for (const list of groups.values()) {
      // They start together, so the one with the shortest delay can lead and no delay has to be negative.
      list.sort((a, b) => a.effect.delay - b.effect.delay);
      const lead = list[0];
      const base = latest?.end ?? 0;
      for (const item of list) {
        const { anim, effect } = item;
        const previous = out[out.length - 1]?.id;
        const link = (ref: Id) => (ref === previous ? {} : { ref });
        if (item !== lead) {
          anim.start = { on: 'with', ...link(lead.anim.id) };
          anim.delay = effect.delay - lead.effect.delay;
        } else if (latest) {
          anim.start = { on: 'after', ...link(latest.id) };
          anim.delay = effect.delay;
        } else {
          anim.start = trigger ? { on: 'object', elementId: trigger } : step.click ? { on: 'click' } : { on: effect.kind === 'after' ? 'after' : 'with' };
          anim.delay = effect.delay;
        }
        out.push(anim);
        const cycle = anim.duration * (anim.autoReverse ? 2 : 1) + (anim.split ? anim.split.stagger * Math.max(0, partCount(elements.get(anim.target), anim.split.by) - 1) : 0);
        const end = base + effect.delay + cycle * (anim.repeat.mode === 'count' ? anim.repeat.count : 1);
        if (!latest || end >= latest.end) latest = { id: anim.id, end };
      }
    }
  }
}

/** All animations of a slide in play order: the main sequence first, then the ones started by clicking an object. */
export function readTiming(ctx: Ctx, timing: Element | undefined, elements: Map<Id, SlideElement>): Animation[] {
  if (!timing) return [];
  const main: StepNode[] = [], triggered: { trigger: Id; steps: StepNode[] }[] = [];
  for (const seq of descendants(timing, 'seq')) {
    const cTn = cTnOf(seq);
    const type = attr(cTn, 'nodeType');
    if (type !== 'mainSeq' && type !== 'interactiveSeq') continue;
    const steps = children(child(cTn, 'childTnLst')).map((par): StepNode => {
      const effects = readStep(ctx, par);
      return { effects, click: effects[0]?.kind === 'click' };
    });
    if (type === 'mainSeq') {
      // Only the first step can start by itself.
      steps.forEach((s, i) => { if (i > 0 || main.length) s.click = true; });
      main.push(...steps);
      continue;
    }
    const spid = attr([...descendants(child(cTn, 'stCondLst') ?? cTn!, 'spTgt')][0], 'spid');
    const trigger = ctx.ids.get(spid ?? '');
    if (trigger) triggered.push({ trigger, steps }); else note(ctx, 'animation-skipped');
  }
  const out: Animation[] = [];
  gatherParagraphs(ctx, main, elements);
  emit(ctx, main, elements, undefined, out);
  for (const { trigger, steps } of triggered) {
    gatherParagraphs(ctx, steps, elements);
    emit(ctx, steps, elements, trigger, out);
  }
  return out;
}
