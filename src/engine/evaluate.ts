import { mixColor, paintColor, resolveColor } from '../model/color';
import { elementBounds, elementMatrix, type Mat, multiply, walk } from '../model/transform';
import type { Animation, AnimProp, Deck, Easing, Id, MotionPath, Pt, Rect, Slide, SlideElement, Theme, Track } from '../model/types';
import { ease } from './easing';
import { combine, type Frame, type PartialFrame, restFrame } from './frame';
import { headingOn, pointAt } from './path';
import { type EffectCtx, type EffectDef, effectOf } from './presets';
import { metaOf, type PartPlan, type Playhead, repeatCount, type TimedAnim, type Timeline } from './schedule';

/* ------------------------------------------------------------ preparation */

interface Key { at: number; value: number | string; easing: Easing }
interface Channel { prop: AnimProp; keys: Key[] }

/** One animation, prepared once per timeline. The last five fields are scratch space for the call in progress. */
interface Item {
  anim: Animation;
  order: number;
  /** index of the main step, or of the step inside its object sequence */
  step: number;
  sequence: number;
  offset: number;
  pass: number;
  total: number;
  cycle: number;
  infinite: TimedAnim['infinite'];
  plan?: PartPlan;
  def?: EffectDef;
  ctx: EffectCtx;
  channels?: Channel[];
  path?: MotionPath;
  /** what the effect leaves behind has to be worked out; a plain entrance ends at rest and a plain exit ends hidden */
  leavesTrace: boolean;
  began: number;
  time: number;
  until: number;
  ended: boolean;
}
interface Target {
  id: Id;
  w: number; h: number;
  /** upright bounds on the slide, at rest */
  box: Rect;
  hidden: boolean;
  /** Undoes the turn of the parent groups, so slide directions stay slide directions. */
  toParent: Linear | null;
  toBody: Linear | null;
  /** draws something besides its text */
  hasBody: boolean;
  colors: { fill?: string; stroke?: string; text?: string };
  items: Item[];
  active: Item[];
}
type Linear = readonly [number, number, number, number];
interface Compiled { slide: Slide; theme: Theme; w: number; h: number; targets: Target[] }

const compiled = new WeakMap<Timeline, Compiled>();
const COLOR_PROPS = new Set<AnimProp>(['fill', 'stroke', 'textColor']);

function inverseTurn(m: Mat): Linear | null {
  const [a, b, c, d] = m, det = a * d - b * c;
  if (Math.abs(det) < 1e-9 || (Math.abs(a - 1) < 1e-9 && Math.abs(b) < 1e-9 && Math.abs(c) < 1e-9 && Math.abs(d - 1) < 1e-9)) return null;
  return [d / det, -b / det, -c / det, a / det];
}

/** How far outlines, shadows and glows reach outside the element's box, px. A generous estimate. */
function inkOf(el: SlideElement): number {
  let ink = 0;
  if (el.type === 'group') for (const child of el.children) ink = Math.max(ink, inkOf(child));
  else if (el.stroke && el.stroke.paint.type !== 'none') ink = el.stroke.width * (el.type === 'line' ? 4 : 1);
  if (el.type === 'text' || el.type === 'shape') {
    const fx = el.text?.effects, size = el.text?.style.size ?? 0;
    if (fx) {
      let glow = el.type === 'text' ? size * 0.2 : 0;
      if (el.text?.curve) glow += size;
      if (fx.neon) glow = Math.max(glow, size * 0.8);
      if (fx.shadow) glow = Math.max(glow, Math.abs(fx.shadow.dx) + Math.abs(fx.shadow.dy) + fx.shadow.blur * 1.5);
      if (fx.echo) glow = Math.max(glow, Math.max(Math.abs(fx.echo.dx), Math.abs(fx.echo.dy)) * fx.echo.count);
      if (fx.extrude) glow = Math.max(glow, fx.extrude.depth);
      if (fx.background) glow = Math.max(glow, fx.background.padding);
      ink = Math.max(ink, glow);
    }
  }
  if (el.shadow) ink += Math.max(Math.abs(el.shadow.dx), Math.abs(el.shadow.dy)) + el.shadow.blur * 1.5 + Math.max(0, el.shadow.spread);
  return ink + (el.blur ?? 0) * 2;
}

function channelsOf(tracks: Track[], fallback: Easing, theme: Theme): Channel[] {
  const channels: Channel[] = [];
  for (const { prop, keys } of tracks) {
    const isColor = COLOR_PROPS.has(prop), list: Key[] = [];
    for (const key of keys) {
      const value = isColor ? resolveColor(theme, String(key.value)) : Number(key.value);
      if (typeof value === 'number' && !Number.isFinite(value)) continue;
      list.push({ at: Math.min(1, Math.max(0, key.at || 0)), value, easing: key.easing ?? fallback });
    }
    if (list.length) channels.push({ prop, keys: list.sort((a, b) => a.at - b.at) });
  }
  return channels;
}

function compile(tl: Timeline, slide: Slide, deck: Pick<Deck, 'size' | 'theme'>): Compiled {
  const { theme, size } = deck, hit = compiled.get(tl);
  if (hit && hit.slide === slide && hit.theme === theme && hit.w === size.w && hit.h === size.h) return hit;

  const targets = new Map<Id, Target>();
  const contexts = new Map<Id, Omit<EffectCtx, 'box' | 'options' | 'index' | 'count'>>();
  const wanted = new Set<Id>();
  const each = (visit: (t: TimedAnim, step: number, sequence: number) => void): void => {
    for (const step of tl.steps) for (const t of step.items) visit(t, step.index, -1);
    tl.sequences.forEach((seq, s) => { for (const step of seq.steps) for (const t of step.items) visit(t, step.index, s); });
  };
  each(t => wanted.add(t.anim.target));

  const color = (c: string): string => resolveColor(theme, c);
  walk(slide.elements, (el, _parent, matrix) => {
    if (!wanted.has(el.id)) return;
    const ink = inkOf(el), upright = elementBounds(el);
    const body = el.type === 'text' || el.type === 'shape' ? el.text : undefined;
    const paint = el.type === 'text' || el.type === 'shape' ? el.fill : undefined;
    const stroke = el.type === 'group' ? undefined : el.stroke;
    const outlined = !!stroke && stroke.width > 0 && stroke.paint.type !== 'none';
    const colors = {
      fill: paint && paintColor(theme, paint, 'transparent'),
      stroke: stroke && paintColor(theme, stroke.paint, 'transparent'),
      text: body && resolveColor(theme, body.paragraphs[0]?.runs[0]?.style?.color ?? body.style.color),
    };
    targets.set(el.id, {
      id: el.id, w: el.w, h: el.h, box: elementBounds(el, matrix), hidden: tl.hidden.has(el.id), colors,
      toParent: inverseTurn(matrix), toBody: inverseTurn(multiply(matrix, elementMatrix(el))),
      hasBody: (!!paint && paint.type !== 'none') || (outlined && !!body), items: [], active: [],
    });
    contexts.set(el.id, {
      slide: { w: size.w, h: size.h }, color, ink,
      pad: { x: (upright.w - el.w) / 2 + ink, y: (upright.h - el.h) / 2 + ink },
      outline: outlined, plainFill: !el.shadow && !el.glass && (!paint || paint.type === 'none' || paint.type === 'solid') && el.type !== 'image', ...colors,
    });
  });

  each((t, step, sequence) => {
    const { anim } = t, target = targets.get(anim.target);
    if (!target) return;
    const { order, plan } = metaOf(t);
    target.items.push({
      anim, order, step, sequence, offset: t.start, pass: t.pass, infinite: t.infinite, plan,
      total: t.pass * (t.infinite ? 1 : repeatCount(anim)),
      cycle: Math.max(0, anim.duration || 0) * (anim.autoReverse ? 2 : 1),
      def: effectOf(anim),
      ctx: { ...contexts.get(anim.target)!, box: { ...target.box }, options: anim.options, index: 0, count: plan?.count ?? 1 },
      channels: anim.cls === 'keyframes' ? channelsOf(anim.tracks ?? [], anim.easing, theme) : undefined,
      path: anim.cls === 'path' ? anim.path : undefined,
      leavesTrace: (anim.cls !== 'entrance' && anim.cls !== 'exit') || anim.autoReverse || repeatCount(anim) % 1 !== 0,
      began: 0, time: 0, until: 0, ended: false,
    });
  });
  const result: Compiled = { slide, theme, w: size.w, h: size.h, targets: [...targets.values()] };
  compiled.set(tl, result);
  return result;
}

/* ----------------------------------------------------------------- clocks */

/** When each step of a chain began, and when the next one did. NaN and Infinity mean not yet. */
interface Clock { start: number[]; next: number[] }

function clockOf(count: number, starts: number[], now: number): Clock {
  const start: number[] = [], next: number[] = [];
  let later = Infinity;
  for (let i = count - 1; i >= 0; i--) {
    const at = starts[i], begun = at !== undefined && at <= now;
    start[i] = begun ? at : NaN;
    next[i] = later;
    if (begun && at < later) later = at;
  }
  return { start, next };
}

/** Works out where an animation is in time. False when it has not begun. */
function begin(item: Item, clock: Clock, main: Clock, head: Playhead, overlap: boolean): boolean {
  const stepStart = clock.start[item.step];
  if (!(stepStart <= head.now)) return false;
  const began = stepStart + item.offset, next = clock.next[item.step], endless = item.infinite === 'until-slide-end';
  item.began = began;
  item.until = item.total;
  if (head.frozen || (item.sequence < 0 && item.step < (head.settled ?? 0) && !endless)) {
    item.time = item.total; item.ended = true;
    return true;
  }
  const cut = !overlap && next !== Infinity;
  // The next step came before this one's turn: it was over at that moment, and stays so when its own time comes round.
  if (cut && !endless && began > next) {
    item.began = next; item.time = item.total; item.ended = true;
    return true;
  }
  if (head.now < began) return false;
  item.time = head.now - began;
  if (!item.infinite) {
    item.ended = cut || item.time >= item.total;
  } else if (endless) {
    item.ended = false;
  } else {
    let stop = next;
    if (item.sequence >= 0) for (const s of main.start) if (s > stepStart && s < stop) stop = s;
    if (stop === Infinity) item.ended = false;
    else {
      item.until = Math.max(1, Math.ceil((stop - began) / item.pass - 1e-6)) * item.pass;
      item.ended = item.time >= item.until;
    }
  }
  return true;
}

/** Raw progress 0..1 of a part within the running pass, after autoReverse and before easing. */
function progress(item: Item, delay: number): number {
  const { pass, cycle } = item, { duration, autoReverse } = item.anim;
  let local: number;
  if (item.ended) local = pass > 0 ? item.until - Math.max(0, Math.ceil(item.until / pass - 1e-9) - 1) * pass : 0;
  else local = item.time - Math.floor(item.time / pass) * pass;
  const t = local - delay;
  if (t < 0 || (t === 0 && cycle > 0)) return 0;
  if (t >= cycle - 1e-9) return autoReverse ? 0 : 1;
  return t > duration ? 1 - (t - duration) / duration : t / duration;
}

/* ------------------------------------------------------------ composition */

function sample({ keys }: Channel, u: number): number | string {
  let i = keys.length - 1;
  while (i >= 0 && keys[i].at > u) i--;
  if (i < 0) return keys[0].value;
  if (i === keys.length - 1) return keys[i].value;
  const a = keys[i], b = keys[i + 1], t = ease(b.easing, (u - a.at) / (b.at - a.at));
  return typeof a.value === 'number' ? a.value + ((b.value as number) - a.value) * t : mixColor(a.value, b.value as string, t);
}

function keyframes(channels: Channel[], u: number): PartialFrame {
  const out: PartialFrame = {};
  for (const channel of channels) {
    const { prop } = channel, value = sample(channel, u);
    if (prop === 'fill' || prop === 'stroke' || prop === 'textColor') out[prop] = value as string;
    else if (prop === 'scale') { out.scaleX = (out.scaleX ?? 1) * (value as number); out.scaleY = (out.scaleY ?? 1) * (value as number); }
    else if (prop === 'scaleX' || prop === 'scaleY') out[prop] = (out[prop] ?? 1) * (value as number);
    else out[prop] = value as number;
  }
  return out;
}

const RAD = Math.PI / 180;

/**
 * Where the box has to move so that turning and scaling about its centre looks like doing so about `origin`.
 * This lets effects with different origins play on one element at the same time.
 */
function originShift(add: PartialFrame, origin: Pt, w: number, h: number): Pt {
  const x = (origin.x - 0.5) * w, y = (origin.y - 0.5) * h;
  const sx = x * (add.scaleX ?? 1), sy = y * (add.scaleY ?? 1);
  const kx = sx + Math.tan((add.skewX ?? 0) * RAD) * sy, ky = Math.tan((add.skewY ?? 0) * RAD) * sx + sy;
  const r = (add.rotate ?? 0) * RAD, cos = Math.cos(r), sin = Math.sin(r);
  return { x: x - (cos * kx - sin * ky), y: y - (sin * kx + cos * ky) };
}

/** Where the element is by now, so that something moved along a path still flies all the way off the slide. */
function placeBox(out: Rect, rest: Rect, frame: Frame, dx: number, dy: number): void {
  out.w = rest.w * Math.abs(frame.scaleX);
  out.h = rest.h * Math.abs(frame.scaleY);
  out.x = rest.x + (rest.w - out.w) / 2 + frame.x + dx;
  out.y = rest.y + (rest.h - out.h) / 2 + frame.y + dy;
}

/** Text fades its background in and out over this time while the letters come and go, ms. */
const BODY_FADE = 240;

/**
 * Whether a plays after b. What a click cut short began for everyone at the moment of that click, so then the plan decides:
 * the earlier step, the earlier planned start, and the list order only for a real tie.
 */
const playsAfter = (a: Item, b: Item): boolean =>
  (a.began - b.began || a.sequence - b.sequence || a.step - b.step || a.offset - b.offset || a.order - b.order) > 0;

function evaluateTarget(target: Target, count: number): Frame {
  const { active, colors } = target;
  const frame = restFrame();
  let entered = -1;
  for (let i = 0; i < count; i++) if (active[i].anim.cls === 'entrance') entered = i;
  if (entered < 0 && target.hidden) { frame.visible = false; return frame; }

  let visible = true, pathX = 0, pathY = 0, pathTurn = 0, shiftX = 0, shiftY = 0;
  for (let i = 0; i < count; i++) {
    const item = active[i], { anim, plan, def, ctx, ended } = item, { cls } = anim;
    // A new entrance starts over: whatever brought the element in or took it away before no longer counts.
    if (i < entered && (cls === 'entrance' || cls === 'exit')) continue;
    if (ended && anim.after !== 'hold') {
      if (anim.after === 'hide' && i >= entered) visible = false;
      if (cls === 'path') pathX = pathY = pathTurn = 0;
      continue;
    }
    if (ended && !item.leavesTrace) {
      if (cls === 'exit') visible = false;
      continue;
    }

    const parts = plan ? (frame.parts ??= { by: plan.by, frames: Array.from({ length: plan.count }, restFrame) }).frames : undefined;
    for (let k = 0; k < (plan?.count ?? 1); k++) {
      const u = progress(item, plan ? plan.delays[k] : 0), into = parts ? parts[k] : frame;
      let add: PartialFrame;
      if (cls === 'path') {
        if (!item.path) break;
        const p = ease(anim.easing, u), point = pointAt(item.path, p), turn = item.path.orient ? headingOn(item.path, p) : 0;
        if (!parts) { pathX = point.x; pathY = point.y; pathTurn = turn; break; }
        add = { x: point.x, y: point.y, rotate: turn };
      } else if (item.channels) {
        add = keyframes(item.channels, u);
      } else {
        if (k === 0) placeBox(ctx.box, target.box, frame, pathX, pathY);
        ctx.index = k;
        ctx.fill = frame.fill ?? colors.fill;
        ctx.stroke = frame.stroke ?? colors.stroke;
        ctx.text = into.textColor ?? frame.textColor ?? colors.text;
        add = def!.frame(ease(anim.easing, u), ctx);
        if (ended && cls === 'entrance' && u === 0) visible = false;
      }
      const origin = anim.origin ?? add.origin;
      if (parts || add.rotateX || add.rotateY) {
        combine(into, add);
        if (origin) into.origin = origin;
      } else {
        if (origin) { const shift = originShift(add, origin, target.w, target.h); shiftX += shift.x; shiftY += shift.y; }
        const before = frame.origin;
        combine(frame, add);
        if (frame.origin !== before) frame.origin = before;
      }
    }
    if (parts && target.hasBody && !ended && (cls === 'entrance' || cls === 'exit')) {
      const left = cls === 'entrance' ? item.time : item.until - item.time;
      frame.opacity *= Math.min(1, Math.max(0, left / Math.min(BODY_FADE, item.until || 1)));
    }
  }

  frame.visible &&= visible;
  frame.x += pathX; frame.y += pathY; frame.rotate += pathTurn;
  if (target.toParent) turn(frame, target.toParent);
  frame.x += shiftX; frame.y += shiftY;
  if (frame.parts && target.toBody) for (const part of frame.parts.frames) turn(part, target.toBody);
  return frame;
}

function turn(frame: Frame, [a, b, c, d]: Linear): void {
  const { x, y } = frame;
  if (!x && !y) return;
  frame.x = a * x + c * y;
  frame.y = b * x + d * y;
}

/**
 * Every animated element's state at one moment. Depends only on its arguments, so any time can be asked for in any order.
 * Elements that have animations but are at rest are included, so the caller can write every frame it gets.
 */
export function evaluate(tl: Timeline, slide: Slide, deck: Pick<Deck, 'size' | 'theme' | 'settings'>, head: Playhead): Map<Id, Frame> {
  const { targets } = compile(tl, slide, deck), overlap = deck.settings.overlapClicks;
  const main = clockOf(tl.steps.length, head.starts, head.now);
  const sequences = tl.sequences.map(seq => clockOf(seq.steps.length, head.sequences[seq.elementId]?.starts ?? [], head.now));
  const out = new Map<Id, Frame>();
  for (const target of targets) {
    const { active } = target;
    let count = 0;
    for (const item of target.items) {
      if (!begin(item, item.sequence < 0 ? main : sequences[item.sequence], main, head, overlap)) continue;
      let at = count++;
      while (at > 0 && playsAfter(active[at - 1], item)) {
        active[at] = active[at - 1];
        at--;
      }
      active[at] = item;
    }
    out.set(target.id, evaluateTarget(target, count));
  }
  return out;
}
