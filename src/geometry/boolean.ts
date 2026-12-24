import type { Geometry, ImageElement, Paint, Rect, ShapeElement, SlideElement, SubPath, Theme } from '../model/types';
import { uid } from '../model/factory';
import { parseHex, resolveColor } from '../model/color';
import { apply, elementMatrix, invert, type Mat } from '../model/transform';
import { dist, insideOutline, mapSubpaths, pathBounds, signedArea } from './cubic';
import { closePath, insertNode, normalizePath } from './edit';
import { flattenElement, localOutline, type Leaf, type LeafElement } from './outline';

export { elementOutline } from './outline';

export type BooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude' | 'fragment';

/** Pieces smaller than this are rounding left-overs, in square px. */
const SLIVER = 0.5;

// `paper` in type positions is the global namespace that Paper.js declares.
type Scope = paper.PaperScope;
type PathItem = paper.PathItem;

let scope: Promise<Scope> | undefined;
/** Paper.js is only needed for these operations, so it is fetched on first use. */
function loadPaper(): Promise<Scope> {
  scope ??= import('paper/dist/paper-core').then(module => {
    const library = ((module as { default?: unknown }).default ?? module) as { PaperScope: new () => Scope };
    const own = new library.PaperScope();
    own.setup(new own.Size(1, 1));
    return own;
  }).catch((error: unknown) => { scope = undefined; throw error; });
  return scope;
}

/* ------------------------------------------------------------- conversion */

function toPaper(paper: Scope, subpaths: SubPath[], evenOdd: boolean): PathItem {
  const item = new paper.CompoundPath({ insert: false });
  for (const s of subpaths) {
    if (s.nodes.length < 2) continue;
    const path = new paper.Path({ insert: false });
    path.addSegments(s.nodes.map(n => new paper.Segment(
      new paper.Point(n.x, n.y),
      n.hin ? new paper.Point(n.hin.x - n.x, n.hin.y - n.y) : new paper.Point(0, 0),
      n.hout ? new paper.Point(n.hout.x - n.x, n.hout.y - n.y) : new paper.Point(0, 0),
    )));
    path.closed = true;
    item.addChild(path);
  }
  item.fillRule = evenOdd ? 'evenodd' : 'nonzero';
  return item;
}

function fromPaper(item: PathItem): SubPath[] {
  const paths = (item.className === 'CompoundPath' ? item.children : [item]) as unknown as paper.Path[];
  const out: SubPath[] = [];
  for (const path of paths) {
    if (!path.segments || path.segments.length < 2) continue;
    const nodes = path.segments.map(s => {
      const { x, y } = s.point, a = s.handleIn, b = s.handleOut;
      const node: SubPath['nodes'][number] = { x, y };
      if (Math.hypot(a.x, a.y) > 1e-6) node.hin = { x: x + a.x, y: y + a.y };
      if (Math.hypot(b.x, b.y) > 1e-6) node.hout = { x: x + b.x, y: y + b.y };
      if (node.hin && node.hout) {
        const cross = a.x * b.y - a.y * b.x, dot = a.x * b.x + a.y * b.y;
        if (dot < 0 && Math.abs(cross) < 0.02 * Math.abs(dot)) node.smooth = true;
      }
      return node;
    });
    const sub: SubPath = { closed: true, nodes };
    if (Math.abs(signedArea(sub)) >= SLIVER) out.push(sub);
  }
  return out;
}

/** Splits an outline into its separate islands. Each island keeps its own holes. */
export function islands(subpaths: SubPath[]): SubPath[][] {
  const area = subpaths.map(s => Math.abs(signedArea(s)));
  const order = subpaths.map((_, i) => i).sort((a, b) => area[b] - area[a]);
  const out: { outer: number; parts: SubPath[] }[] = [];
  const depth = new Map<number, number>();
  for (const i of order) {
    // A point just off the outline's middle would be ambiguous on touching pieces, so several nodes vote.
    const around = order.filter(j => area[j] > area[i] && majorityInside(subpaths[j], subpaths[i]));
    depth.set(i, around.length);
    if (around.length % 2 === 0) { out.push({ outer: i, parts: [subpaths[i]] }); continue; }
    const holder = around.filter(j => depth.get(j)! % 2 === 0).sort((a, b) => area[a] - area[b])[0];
    out.find(o => o.outer === holder)?.parts.push(subpaths[i]);
  }
  return out.map(o => o.parts);
}

function majorityInside(outer: SubPath, inner: SubPath): boolean {
  let yes = 0;
  const probes = inner.nodes.flatMap((n, i) => {
    const m = inner.nodes[(i + 1) % inner.nodes.length];
    return [n, { x: (n.x + m.x) / 2, y: (n.y + m.y) / 2 }];
  });
  for (const p of probes) if (insideOutline(outer, p)) yes++;
  return yes * 2 > probes.length;
}

/* ----------------------------------------------------------------- inputs */

interface Input { leaf: Leaf; order: number; path: PathItem }

function isVisibleFill(fill: Paint, theme: Theme): boolean {
  if (fill.type === 'none') return false;
  if (fill.type === 'image') return fill.opacity > 0;
  if (fill.type === 'solid') return parseHex(resolveColor(theme, fill.color)).a > 0;
  return fill.stops.some(s => parseHex(resolveColor(theme, s.color)).a > 0);
}

/** Text without a panel and strokes that do not close have no area to work with. */
function hasArea(el: LeafElement, theme: Theme): boolean {
  if (el.type === 'text') return isVisibleFill(el.fill, theme);
  if (el.type === 'line') return el.kind === 'curve' && dist(el.a, el.b) <= 1;
  if (el.type === 'image' || el.geom.kind === 'preset' || isVisibleFill(el.fill, theme)) return true;
  // A drawn stroke without a fill only counts when its ends meet.
  return el.geom.subpaths.some(s => s.closed || (s.nodes.length > 2 && dist(s.nodes[0], s.nodes[s.nodes.length - 1]) <= 1));
}

/** Ends that meet become one node. A single looping curve gets a second node first, as one node cannot hold a closed path. */
function closeLoop(s: SubPath): SubPath {
  const n = s.nodes.length;
  if (s.closed || n < 2 || dist(s.nodes[0], s.nodes[n - 1]) > 1) return s;
  return closePath(n === 2 ? insertNode([s], 0, 0, 0.5) : [s], 0, 1)[0];
}

function collect(paper: Scope, elements: SlideElement[], theme: Theme): { inputs: Input[]; untouched: Set<number> } {
  const inputs: Input[] = [];
  const untouched = new Set<number>();
  elements.forEach((el, order) => {
    const leaves = flattenElement(el);
    const usable = leaves.flatMap(leaf => {
      if (!hasArea(leaf.el, theme)) return [];
      const { subpaths, evenOdd } = localOutline(leaf.el);
      const world = mapSubpaths(subpaths.map(closeLoop), p => apply(leaf.matrix, p));
      if (!world.some(s => Math.abs(signedArea(s)) >= SLIVER)) return [];
      return [{ leaf, order, path: toPaper(paper, world, evenOdd) }];
    });
    // A group is taken apart only when all of it can take part, so nothing in it is lost.
    if (!usable.length || usable.length < leaves.length) untouched.add(order);
    else inputs.push(...usable);
  });
  return { inputs, untouched };
}

/* ---------------------------------------------------------------- results */

/**
 * Crop for a box that now covers `b` of the old box, in local px. The picture stays exactly where it was
 * while the new box lies on it. A union can reach past the picture; then it is enlarged just enough to cover.
 */
function recrop(el: ImageElement, b: Rect): Rect {
  const c = el.crop;
  let pw = el.w / (c.w || 1), ph = el.h / (c.h || 1);
  let px = -c.x * pw, py = -c.y * ph;
  const lies = (on: Rect) => b.x >= on.x - 0.01 && b.y >= on.y - 0.01 && b.x + b.w <= on.x + on.w + 0.01 && b.y + b.h <= on.y + on.h + 0.01;
  if (!lies({ x: 0, y: 0, w: el.w, h: el.h }) && !lies({ x: px, y: py, w: pw, h: ph })) {
    const k = Math.max(1, b.w / pw, b.h / ph);
    px -= (pw * (k - 1)) / 2; py -= (ph * (k - 1)) / 2;
    pw *= k; ph *= k;
    px = Math.min(b.x, Math.max(b.x + b.w - pw, px));
    py = Math.min(b.y, Math.max(b.y + b.h - ph, py));
  }
  return { x: (b.x - px) / pw, y: (b.y - py) / ph, w: b.w / pw, h: b.h / ph };
}

/** Puts an outline given in the parent's space onto a copy of `source`, inside the source's own rotated frame. */
function build(source: LeafElement, outline: SubPath[], keep: { id: boolean; text: boolean }): SlideElement {
  const matrix: Mat = elementMatrix(source);
  const back = invert(matrix);
  const { geom, rect } = normalizePath(mapSubpaths(outline, p => apply(back, p)), outline.length > 1);
  const centre = apply(matrix, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });
  const id = keep.id ? source.id : uid();
  const base = {
    id, name: source.name, x: centre.x - rect.w / 2, y: centre.y - rect.h / 2, w: rect.w, h: rect.h,
    rotation: source.rotation, skewX: source.skewX, skewY: source.skewY, flipX: source.flipX, flipY: source.flipY,
    opacity: source.opacity, locked: false, hidden: false, morphKey: keep.id ? source.morphKey : id,
    ...pick(source, ['shadow', 'glass', 'blur', 'blend', 'link', 'alt'] as const),
  };
  if (source.type === 'image') {
    return structuredClone<ImageElement>({
      ...base, type: 'image', assetId: source.assetId, crop: recrop(source, rect), mask: geom as Geometry, filters: source.filters,
      ...pick(source, ['stroke'] as const),
    });
  }
  const shape: ShapeElement = {
    ...base, type: 'shape', geom,
    fill: source.type === 'line' ? source.stroke.paint : source.fill,
    ...pick(source, ['stroke'] as const),
  };
  if (keep.text && source.type !== 'line' && source.text) {
    shape.text = source.type === 'text' && source.text.fit === 'height' ? { ...source.text, fit: 'none' } : source.text;
  }
  return structuredClone(shape);
}

function pick<T extends object, K extends keyof T>(from: T, keys: readonly K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (from[k] !== undefined) out[k] = from[k];
  return out;
}

const QUIET = { insert: false } as const;
const totalArea = (subpaths: SubPath[]): number => Math.abs(subpaths.reduce((sum, s) => sum + signedArea(s), 0));

function fragment(inputs: Input[]): { source: Input; outline: SubPath[] }[] {
  let pieces: { source: Input; path: PathItem }[] = [];
  let covered: PathItem | null = null;
  const solidEnough = (path: PathItem) => fromPaper(path).length > 0;
  for (const input of inputs) {
    const next: typeof pieces = [];
    for (const piece of pieces) {
      const both = piece.path.intersect(input.path, QUIET);
      if (!solidEnough(both)) { next.push(piece); continue; }
      next.push({ source: input, path: both });
      const rest = piece.path.subtract(input.path, QUIET);
      if (solidEnough(rest)) next.push({ source: piece.source, path: rest });
    }
    const alone: PathItem = covered ? input.path.subtract(covered, QUIET) : input.path.unite(null as never, QUIET);
    if (solidEnough(alone)) next.push({ source: input, path: alone });
    covered = covered ? covered.unite(input.path, QUIET) : input.path;
    pieces = next;
  }
  return pieces.flatMap(p => islands(fromPaper(p.path)).map(outline => ({ source: p.source, outline })));
}

/**
 * Merges or cuts elements, given back to front in one parent's space.
 *
 * - The result of union, subtract, intersect and exclude keeps the id, style and text of the back-most element,
 *   so its animations stay attached. Subtract cuts every element in front out of the back-most one.
 * - Fragment returns every separate region, styled by the top-most element that covers it. The largest region of
 *   each element keeps that element's id and text.
 * - Elements without an area (text without a fill, open lines, groups that hold any of those) are returned unchanged.
 */
export async function combineElements(op: BooleanOp, elements: SlideElement[], theme: Theme): Promise<SlideElement[]> {
  const paper = await loadPaper();
  const { inputs, untouched } = collect(paper, elements, theme);
  const needed = op === 'fragment' ? 1 : 2;
  if (inputs.length < needed) return elements;

  const placed: { order: number; el: SlideElement }[] = [...untouched].map(order => ({ order, el: elements[order] }));
  if (op === 'fragment') {
    const pieces = fragment(inputs).map(p => ({ ...p, area: totalArea(p.outline) }));
    const largest = new Map<Input, (typeof pieces)[number]>();
    for (const p of pieces) if (!largest.has(p.source) || largest.get(p.source)!.area < p.area) largest.set(p.source, p);
    for (const p of pieces) {
      const main = largest.get(p.source) === p;
      placed.push({ order: p.source.order, el: build(p.source.leaf.el, p.outline, { id: main, text: main }) });
    }
  } else {
    const [first, ...rest] = inputs;
    let result = first.path;
    for (const { path } of rest) {
      result = op === 'union' ? result.unite(path, QUIET)
        : op === 'subtract' ? result.subtract(path, QUIET)
        : op === 'intersect' ? result.intersect(path, QUIET)
        : result.exclude(path, QUIET);
    }
    const outline = fromPaper(result);
    if (outline.length && pathBounds(outline)) placed.push({ order: first.order, el: build(first.leaf.el, outline, { id: true, text: true }) });
  }
  return placed.sort((a, b) => a.order - b.order).map(p => p.el);
}
