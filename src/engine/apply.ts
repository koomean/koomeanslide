import type { SlideElement } from '../model/types';
import { type Frame, type PartialFrame, restFrame } from './frame';
import { clearTracking, setTracking } from './tracking';
import type { SideFrame } from './transition';

/** Writes frames onto the elements drawn by render/ElementView. See the DOM contract in docs/ARCHITECTURE.md. */

/** Last values written to a node, so a frame that changes nothing touches nothing. */
interface Seen {
  transform: string;
  origin: string;
  opacity: string;
  visibility: string;
  filter: string;
  clip: string;
  fill: string;
  stroke: string;
  text: string;
  willChange: string;
  zIndex: string;
  /** calls in a row that moved nothing */
  quiet: number;
  drawing: boolean;
  tracked: boolean;
  hasParts: boolean;
  parts?: HTMLCollectionOf<Element>;
}

type Styled = HTMLElement | SVGElement;
const nodes = new WeakMap<Element, Seen>();
const REST: Readonly<Frame> = restFrame();

function seenOf(node: Element): Seen {
  let seen = nodes.get(node);
  if (!seen) {
    seen = {
      transform: '', origin: '', opacity: '', visibility: '', filter: '', clip: '', fill: '', stroke: '', text: '', willChange: '', zIndex: '',
      quiet: 0, drawing: false, tracked: false, hasParts: false,
    };
    nodes.set(node, seen);
  }
  return seen;
}

const n = (v: number): number => Math.round(v * 1000) / 1000 + 0;
const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const shift = (px: number | undefined, pct: number | undefined): string =>
  (pct ? (px ? `calc(${n(pct)}% + ${n(px)}px)` : `${n(pct)}%`) : `${n(px ?? 0)}px`);

/** Order: move, turn in depth, turn flat, skew, scale. */
function transformOf(f: PartialFrame, depth: number | null): string {
  const { x, y, xPct, yPct, rotateX = 0, rotateY = 0, rotate, skewX, skewY } = f;
  let { scaleX = 1, scaleY = 1 } = f, out = '';
  if (x || y || xPct || yPct) out = depth === null ? `translate(${shift(x, xPct)}, ${shift(y, yPct)})` : `translate3d(${shift(x, xPct)}, ${shift(y, yPct)}, 0)`;
  if (rotateX || rotateY) {
    if (depth === null) {
      // SVG has no depth, so a turning letter gets narrower instead.
      scaleX *= Math.cos((rotateY * Math.PI) / 180); scaleY *= Math.cos((rotateX * Math.PI) / 180);
    } else {
      out += ` perspective(${n(depth)}px)`;
      if (rotateX) out += ` rotateX(${n(rotateX)}deg)`;
      if (rotateY) out += ` rotateY(${n(rotateY)}deg)`;
    }
  }
  if (rotate) out += ` rotate(${n(rotate)}deg)`;
  if (skewX || skewY) out += ` skew(${n(skewX ?? 0)}deg, ${n(skewY ?? 0)}deg)`;
  if (scaleX !== 1 || scaleY !== 1) out += ` scale(${n(scaleX)}, ${n(scaleY)})`;
  return out.trimStart();
}

function filterOf({ blur = 0, brightness = 1, saturate = 1 }: PartialFrame): string {
  let out = '';
  if (blur > 0.01) out = `blur(${n(blur)}px)`;
  if (Math.abs(brightness - 1) > 0.001) out += ` brightness(${n(Math.max(0, brightness))})`;
  if (Math.abs(saturate - 1) > 0.001) out += ` saturate(${n(Math.max(0, saturate))})`;
  return out.trimStart();
}

const opacityOf = (f: PartialFrame): string => (f.opacity === undefined || f.opacity >= 1 ? '' : String(n(clamp(f.opacity))));

/** transform, opacity and visibility. True when something changed. */
function writeBox(node: Styled, seen: Seen, f: PartialFrame, transform: string, origin: string, filter: string): boolean {
  const opacity = opacityOf(f), visibility = f.visible === false ? 'hidden' : '', { style } = node;
  let changed = false;
  if (seen.transform !== transform) { style.transform = seen.transform = transform; changed = true; }
  if (seen.origin !== origin) style.transformOrigin = seen.origin = origin;
  if (seen.opacity !== opacity) { style.opacity = seen.opacity = opacity; changed = true; }
  if (seen.visibility !== visibility) style.visibility = seen.visibility = visibility;
  if (seen.filter !== filter) { style.filter = seen.filter = filter; changed = true; }
  return changed;
}

function writeVariable(node: Styled, seen: Seen, key: 'fill' | 'stroke' | 'text', value: string | undefined): void {
  const next = value ?? '';
  if (seen[key] === next) return;
  seen[key] = next;
  if (next) node.style.setProperty(`--ks-${key}`, next); else node.style.removeProperty(`--ks-${key}`);
}

function writeClip(node: Styled | null, seen: Seen, clip = ''): void {
  if (!node || seen.clip === clip) return;
  seen.clip = clip;
  node.style.clipPath = clip;
}

const originCss = (f: PartialFrame): string => (f.origin ? `${n(f.origin.x * 100)}% ${n(f.origin.y * 100)}%` : '');

function animLayer(node: HTMLElement): HTMLElement | null {
  for (const child of node.children) if (child.classList.contains('ks-anim')) return child as HTMLElement;
  return null;
}

/* ---------------------------------------------------------------- outline */

const outlines = new WeakMap<Element, { dash: string; offset: string; opacity: string }>();

function writeDraw(node: HTMLElement, seen: Seen, draw: number | undefined): void {
  const on = draw !== undefined && draw < 1;
  if (!on && !seen.drawing) return;
  seen.drawing = on;
  for (const path of node.getElementsByClassName('ks-draw')) {
    const { style } = path as SVGElement;
    let before = outlines.get(path);
    if (!on) {
      if (!before) continue;
      style.strokeDasharray = before.dash; style.strokeDashoffset = before.offset; style.strokeOpacity = before.opacity;
      outlines.delete(path);
      continue;
    }
    if (!before) outlines.set(path, before = { dash: style.strokeDasharray, offset: style.strokeDashoffset, opacity: style.strokeOpacity });
    const part = clamp(draw), offset = String(n(1 - part));
    if (style.strokeDasharray !== '1, 1') style.strokeDasharray = '1, 1';
    if (style.strokeDashoffset !== offset) style.strokeDashoffset = offset;
    // Round line ends would leave a dot where nothing is drawn yet.
    style.strokeOpacity = part > 0 ? before.opacity : '0';
  }
  // Arrow heads are separate shapes: each appears when the drawing gets to its end of the line.
  for (const head of node.getElementsByClassName('ks-head')) {
    const reached = !on || ((head as SVGElement).dataset.at === 'start' ? draw > 0 : draw > 0.96);
    (head as SVGElement).style.visibility = reached ? '' : 'hidden';
  }
}

/* ------------------------------------------------------------- text parts */

function writeParts(node: HTMLElement, seen: Seen, frames: Frame[] | undefined): void {
  if (!frames && !seen.hasParts) return;
  seen.hasParts = !!frames;
  // A live list, so it stays right when the text is drawn again.
  seen.parts ??= node.getElementsByClassName('ks-part');
  for (let i = 0; i < seen.parts.length; i++) {
    const part = seen.parts[i] as SVGElement, index = Number(part.dataset.i ?? i);
    const f = frames?.[index] ?? REST, own = seenOf(part);
    const transform = transformOf(f, null);
    writeBox(part, own, f, transform, transform ? originCss(f) || '50% 50%' : '', filterOf(f));
    writeClip(part, own, f.clip);
    writeVariable(part, own, 'fill', f.fill);
    writeVariable(part, own, 'stroke', f.stroke);
    writeVariable(part, own, 'text', f.textColor);
  }
}

/* ---------------------------------------------------------------- element */

/** Calls without movement after which the element gives its own layer back, so text is drawn sharp again. */
const QUIET = 3;

function willChange(el: SlideElement, seen: Seen, moving: boolean, atRest: boolean): string {
  seen.quiet = moving ? 0 : seen.quiet + 1;
  // A blended element is painted together with the slide underneath, so a layer of its own gains nothing.
  if (atRest || seen.quiet >= QUIET || (el.blend && el.blend !== 'normal')) return '';
  // Announcing opacity would cut a glass panel off from what is behind it.
  return el.glass ? 'transform' : 'transform, opacity';
}

/** Draws an element as the frame says. Without a frame the element goes back to rest and every trace is removed. */
export function applyFrame(node: HTMLElement, el: SlideElement, frame: Frame | undefined): void {
  if (!frame && !nodes.has(node)) return;
  const f = frame ?? REST, seen = seenOf(node);
  const transform = transformOf(f, Math.max(900, 2 * Math.max(el.w, el.h)));
  const filter = filterOf(f);
  const moved = writeBox(node, seen, f, transform, originCss(f), filter);
  writeClip(seen.clip || f.clip ? animLayer(node) : null, seen, f.clip);
  writeVariable(node, seen, 'fill', f.fill);
  writeVariable(node, seen, 'stroke', f.stroke);
  writeVariable(node, seen, 'text', f.textColor);
  writeDraw(node, seen, f.draw);
  writeParts(node, seen, f.parts?.frames);
  if (f.letterSpacing) { setTracking(node, el, f.letterSpacing); seen.tracked = true; }
  else if (seen.tracked) { clearTracking(node); seen.tracked = false; }

  const atRest = !frame || !f.visible || (!transform && !filter && !seen.opacity);
  const layer = willChange(el, seen, moved, atRest);
  if (seen.willChange !== layer) node.style.willChange = seen.willChange = layer;
  if (!frame) nodes.delete(node);
}

/* ------------------------------------------------------------ transitions */

/** Places a whole slide during a transition. node is a layer of the slide's size, in slide px. undefined clears it. */
export function applySideFrame(node: HTMLElement, side: SideFrame | undefined, size: { w: number; h: number }): void {
  if (!side && !nodes.has(node)) return;
  const f: PartialFrame = side?.frame ?? {}, seen = seenOf(node);
  let transform: string, origin: string;
  if (side?.perspective) {
    // Depth is seen from the middle of the slide, wherever the slide itself turns.
    const cx = size.w / 2, cy = size.h / 2, ox = (f.origin?.x ?? 0.5) * size.w, oy = (f.origin?.y ?? 0.5) * size.h;
    const turn = transformOf({ ...f, x: 0, y: 0, rotateX: 0, rotateY: 0 }, 1);
    transform = `translate3d(${n(cx)}px, ${n(cy)}px, 0) perspective(${n(side.perspective)}px) `
      + `translate3d(${n((f.x ?? 0) + ox - cx)}px, ${n((f.y ?? 0) + oy - cy)}px, 0) `
      + `rotateX(${n(f.rotateX ?? 0)}deg) rotateY(${n(f.rotateY ?? 0)}deg) ${turn ? `${turn} ` : ''}translate3d(${n(-ox)}px, ${n(-oy)}px, 0)`;
    origin = '0 0';
  } else {
    transform = transformOf(f, 1200);
    origin = originCss(f);
  }
  writeBox(node, seen, f, transform, origin, filterOf(f));
  writeClip(node, seen, f.clip);
  const z = side ? String(side.z) : '', layer = side ? 'transform, opacity' : '';
  if (seen.zIndex !== z) node.style.zIndex = seen.zIndex = z;
  if (seen.willChange !== layer) node.style.willChange = seen.willChange = layer;
  if (!side) nodes.delete(node);
}
