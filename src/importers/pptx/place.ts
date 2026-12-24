import type { Box } from '../../model/transform';
import type { Ctx } from './context';
import { attr, bool, child, children, local, num, path } from './xml';

/** Maps the coordinates of a shape tree to px relative to the element's parent. */
export interface Frame { ox: number; oy: number; sx: number; sy: number }

export const slideFrame = (ctx: Ctx): Frame => ({ ox: 0, oy: 0, sx: ctx.job.scale, sy: ctx.job.scale });

export interface Placed extends Box { emuW: number; emuH: number }

const EMPTY = { rotation: 0, skewX: 0, skewY: 0, flipX: false, flipY: false };

/** Box from an a:xfrm element. null when it has no size. */
export function readBox(xfrm: Element | undefined, frame: Frame): Placed | null {
  const off = child(xfrm, 'off'), ext = child(xfrm, 'ext');
  const emuW = num(ext, 'cx'), emuH = num(ext, 'cy');
  if (emuW === undefined || emuH === undefined || !off) return null;
  const rotation = (num(xfrm, 'rot') ?? 0) / 60_000;
  const cx = ((num(off, 'x') ?? 0) + emuW / 2 - frame.ox) * frame.sx, cy = ((num(off, 'y') ?? 0) + emuH / 2 - frame.oy) * frame.sy;
  // A shape lying on its side inside a stretched group is stretched along its own other axis.
  const quarter = (((rotation % 180) + 180) % 180);
  const sideways = quarter >= 45 && quarter < 135;
  const w = Math.max(0, emuW) * (sideways ? frame.sy : frame.sx), h = Math.max(0, emuH) * (sideways ? frame.sx : frame.sy);
  return { ...EMPTY, rotation: ((rotation % 360) + 360) % 360, flipX: !!bool(xfrm, 'flipH'), flipY: !!bool(xfrm, 'flipV'), x: cx - w / 2, y: cy - h / 2, w, h, emuW, emuH };
}

/** Frame for the children of a group, whose own coordinate range is stretched to the group's box. */
export function groupFrame(xfrm: Element | undefined, box: Placed): Frame {
  const off = child(xfrm, 'chOff'), ext = child(xfrm, 'chExt');
  const cw = num(ext, 'cx') || box.emuW || 1, ch = num(ext, 'cy') || box.emuH || 1;
  return { ox: num(off, 'x') ?? num(child(xfrm, 'off'), 'x') ?? 0, oy: num(off, 'y') ?? num(child(xfrm, 'off'), 'y') ?? 0, sx: box.w / cw, sy: box.h / ch };
}

/* --------------------------------------------------------- placeholders */

const nonVisual = (sp: Element): Element | undefined => children(sp).find(c => /^nv/.test(local(c)));
export const drawingProps = (sp: Element): Element | undefined => child(nonVisual(sp), 'cNvPr');
export const placeholderOf = (sp: Element): Element | undefined => path(nonVisual(sp), 'nvPr', 'ph');
export const nonVisualOf = nonVisual;

/** Kind of master placeholder each type inherits from. */
const MASTER_TYPE: Record<string, string> = {
  title: 'title', ctrTitle: 'title', vertTitle: 'title', dt: 'dt', ftr: 'ftr', sldNum: 'sldNum',
};
const masterType = (type: string) => MASTER_TYPE[type] ?? 'body';

function* shapesIn(tree: Element | undefined): Generator<Element> {
  for (const c of children(tree)) {
    if (local(c) === 'grpSp') yield* shapesIn(c);
    else if (/^(sp|pic|graphicFrame)$/.test(local(c))) yield c;
  }
}

const treeOf = (root: Element | undefined): Element | undefined => path(root, 'cSld', 'spTree');

/** The placeholders a shape inherits from, farthest first: master, then layout. */
export function inherited(ctx: Ctx, ph: Element | undefined): Element[] {
  if (!ph) return [];
  const type = attr(ph, 'type') ?? 'obj', idx = attr(ph, 'idx');
  const out: Element[] = [];
  let kind = type;
  if (ctx.origin === 'slide') {
    const all = [...shapesIn(treeOf(ctx.layout))].filter(s => placeholderOf(s));
    const typeOf = (s: Element) => attr(placeholderOf(s), 'type') ?? 'obj';
    const found = (idx !== undefined ? all.find(s => attr(placeholderOf(s), 'idx') === idx) : undefined)
      ?? all.find(s => typeOf(s) === type) ?? (idx === undefined ? all.find(s => masterType(typeOf(s)) === masterType(type) && masterType(type) !== 'body') : undefined);
    if (found) { out.push(found); if (type === 'obj') kind = typeOf(found); }
  }
  if (ctx.origin !== 'master') {
    const parent = [...shapesIn(treeOf(ctx.master))].find(s => { const p = placeholderOf(s); return p && masterType(attr(p, 'type') ?? 'obj') === masterType(kind); });
    if (parent) out.unshift(parent);
  }
  return out;
}

/** Name of the master text style a placeholder uses. */
export function styleName(ph: Element | undefined): 'titleStyle' | 'bodyStyle' | 'otherStyle' {
  if (!ph) return 'otherStyle';
  const kind = masterType(attr(ph, 'type') ?? 'obj');
  return kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle';
}
