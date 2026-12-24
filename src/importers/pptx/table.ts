import type { Color, Paint, SlideElement, Stroke } from '../../model/types';
import { makeGroup, makeLine, makeShape, NONE, RECT } from '../../model/factory';
import { note, ptPx, px, type Ctx } from './context';
import { fillElement, readFill, readLine } from './fill';
import type { Placed } from './place';
import { readText } from './text';
import { attr, bool, child, children, descendants, num, path, textOf } from './xml';

/** Built-in styles PowerPoint names by id without writing them into the file, in the format of tableStyles.xml. */
const MEDIUM_2: Record<string, string> = {
  '{073A0DAA-6AF3-43AB-8588-CEC1D06C72B9}': 'dk1', '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}': 'accent1', '{21E4AEA4-8DFA-4A89-87EB-49C32662AFE0}': 'accent2',
  '{F5AB1C69-6EDB-4FF4-983F-18BD219EF322}': 'accent3', '{00A15C55-8517-42AA-B614-E9B94910E393}': 'accent4',
  '{7DF18680-E054-41AD-8BC1-D1AEF772440D}': 'accent5', '{93296810-A885-4BE3-A3E7-6D5BEEA58F35}': 'accent6',
};
const GRID = '{5940675A-B579-460E-94D1-54222C63F5DA}';

function builtIn(id: string): string | undefined {
  const side = (names: string[], width: number, color: string) =>
    names.map(n => `<${n}><ln w="${width}"><solidFill><schemeClr val="${color}"/></solidFill></ln></${n}>`).join('');
  if (id === GRID) return `<tblStyle><wholeTbl><tcTxStyle><schemeClr val="tx1"/></tcTxStyle><tcStyle><tcBdr>${side(['left', 'right', 'top', 'bottom', 'insideH', 'insideV'], 12700, 'tx1')}</tcBdr></tcStyle></wholeTbl></tblStyle>`;
  const accent = MEDIUM_2[id];
  if (!accent) return undefined;
  const all = side(['left', 'right', 'top', 'bottom', 'insideH', 'insideV'], 12700, 'lt1');
  const fill = (tint?: number) => `<fill><solidFill><schemeClr val="${accent}">${tint ? `<tint val="${tint}"/>` : ''}</schemeClr></solidFill></fill>`;
  const strong = (name: string, edge: string) =>
    `<${name}><tcTxStyle b="on"><schemeClr val="lt1"/></tcTxStyle><tcStyle><tcBdr>${edge ? side([edge], 38100, 'lt1') : ''}</tcBdr>${fill()}</tcStyle></${name}>`;
  return `<tblStyle><wholeTbl><tcTxStyle><schemeClr val="dk1"/></tcTxStyle><tcStyle><tcBdr>${all}</tcBdr>${fill(20000)}</tcStyle></wholeTbl>`
    + `<band1H><tcStyle>${fill(40000)}</tcStyle></band1H><band1V><tcStyle>${fill(40000)}</tcStyle></band1V>`
    + `${strong('lastCol', '')}${strong('firstCol', '')}${strong('lastRow', 'top')}${strong('firstRow', 'bottom')}</tblStyle>`;
}

interface Cell { tc: Element; row: number; col: number; rows: number; cols: number }
interface Part { el: Element; top: boolean; bottom: boolean; left: boolean; right: boolean }
interface Edge { stroke: Stroke | null; rank: number }

/**
 * PowerPoint grows a row until its text fits, and some programs rely on that and write no height. The estimate is only
 * used for rows too low for a single line, since in all others the stored height already includes the growth.
 */
function neededHeight(ctx: Ctx, tr: Element, widths: number[]): number {
  let need = 0, single = 0;
  children(tr, 'tc').forEach((tc, col) => {
    if (bool(tc, 'hMerge') || bool(tc, 'vMerge') || (num(tc, 'rowSpan') ?? 1) > 1) return;
    const pr = child(tc, 'tcPr'), margins = px(ctx, (num(pr, 'marT') ?? 45720) + (num(pr, 'marB') ?? 45720));
    const room = Math.max(10, widths.slice(col, col + Math.max(1, num(tc, 'gridSpan') ?? 1)).reduce((a, b) => a + b, 0) - px(ctx, (num(pr, 'marL') ?? 91440) + (num(pr, 'marR') ?? 91440)));
    let height = margins;
    for (const p of children(child(tc, 'txBody'), 'p')) {
      const size = ptPx(ctx, num([...descendants(p, 'rPr', 'endParaRPr')].find(r => attr(r, 'sz')), 'sz') ?? 1800);
      const letters = textOf(p).replace(/\p{M}/gu, '').length;
      height += Math.max(1, Math.ceil((letters * size * 0.48) / room)) * size * 1.2;
      single = Math.max(single, margins + size * 1.2);
    }
    need = Math.max(need, height);
  });
  const stored = px(ctx, Math.max(0, num(tr, 'h') ?? 0));
  return stored < single * 0.9 ? need : 0;
}

export async function readTable(ctx: Ctx, tbl: Element, box: Placed): Promise<SlideElement | null> {
  const props = child(tbl, 'tblPr');
  const id = child(props, 'tableStyleId')?.textContent?.trim() ?? '';
  let style = ctx.job.tableStyles.get(id);
  if (!style && id) {
    const source = builtIn(id);
    style = source ? new DOMParser().parseFromString(source, 'application/xml').documentElement : undefined;
  }
  const flag = (name: string) => bool(props, name) === true;

  const kx = box.emuW ? box.w / box.emuW : ctx.job.scale, ky = box.emuH ? box.h / box.emuH : ctx.job.scale;
  const widths = children(child(tbl, 'tblGrid'), 'gridCol').slice(0, 200).map(c => Math.max(0, num(c, 'w') ?? 0) * kx);
  const rows = children(tbl, 'tr').slice(0, 500);
  if (!widths.length || !rows.length) return null;
  const heights = rows.map(r => Math.max(neededHeight(ctx, r, widths), Math.max(0, num(r, 'h') ?? 0) * ky));
  const xs = widths.reduce((a, w) => [...a, a[a.length - 1] + w], [0]), ys = heights.reduce((a, h) => [...a, a[a.length - 1] + h], [0]);

  const cells: Cell[] = [];
  rows.forEach((tr, row) => children(tr, 'tc').slice(0, widths.length).forEach((tc, col) => {
    if (bool(tc, 'hMerge') || bool(tc, 'vMerge')) return;
    cells.push({ tc, row, col, cols: Math.min(widths.length - col, Math.max(1, num(tc, 'gridSpan') ?? 1)), rows: Math.min(rows.length - row, Math.max(1, num(tc, 'rowSpan') ?? 1)) });
  }));

  /** Style parts that cover a cell, weakest first, with the sides on which the cell touches the part's outline. */
  const partsOf = (c: Cell): Part[] => {
    const first = c.row === 0, last = c.row + c.rows === rows.length, left = c.col === 0, right = c.col + c.cols === widths.length;
    const out: Part[] = [];
    const add = (name: string, sides: Omit<Part, 'el'>) => { const el = child(style, name); if (el) out.push({ el, ...sides }); };
    const row = { top: true, bottom: true, left, right }, col = { top: first, bottom: last, left: true, right: true };
    add('wholeTbl', { top: first, bottom: last, left, right });
    if (flag('bandCol') && !(flag('firstCol') && left)) add((c.col - (flag('firstCol') ? 1 : 0)) % 2 ? 'band2V' : 'band1V', col);
    if (flag('bandRow') && !(flag('firstRow') && first)) add((c.row - (flag('firstRow') ? 1 : 0)) % 2 ? 'band2H' : 'band1H', row);
    if (flag('lastCol') && right) add('lastCol', col);
    if (flag('firstCol') && left) add('firstCol', col);
    if (flag('lastRow') && last) add('lastRow', row);
    if (flag('firstRow') && first) add('firstRow', row);
    return out;
  };

  const edges = new Map<string, Edge>();
  const claim = (key: string, stroke: Stroke | null, rank: number) => {
    const have = edges.get(key);
    if (!have || rank > have.rank || (rank === have.rank && stroke && !have.stroke)) edges.set(key, { stroke, rank });
  };

  const made: SlideElement[] = [];
  for (const cell of cells) {
    const tcPr = child(cell.tc, 'tcPr'), parts = partsOf(cell);
    const sides = [
      { own: 'lnT', outer: 'top', inner: 'insideH', touches: (p: Part) => p.top, keys: Array.from({ length: cell.cols }, (_, i) => `h:${cell.row}:${cell.col + i}`) },
      { own: 'lnB', outer: 'bottom', inner: 'insideH', touches: (p: Part) => p.bottom, keys: Array.from({ length: cell.cols }, (_, i) => `h:${cell.row + cell.rows}:${cell.col + i}`) },
      { own: 'lnL', outer: 'left', inner: 'insideV', touches: (p: Part) => p.left, keys: Array.from({ length: cell.rows }, (_, i) => `v:${cell.col}:${cell.row + i}`) },
      { own: 'lnR', outer: 'right', inner: 'insideV', touches: (p: Part) => p.right, keys: Array.from({ length: cell.rows }, (_, i) => `v:${cell.col + cell.cols}:${cell.row + i}`) },
    ];
    for (const side of sides) {
      const own = child(tcPr, side.own);
      if (own && fillElement(own)) { const s = await readLine(ctx, own); for (const k of side.keys) claim(k, s ?? null, 100); continue; }
      for (let i = parts.length - 1; i >= 0; i--) {
        const line = path(parts[i].el, 'tcStyle', 'tcBdr', side.touches(parts[i]) ? side.outer : side.inner);
        if (!line) continue;
        const ref = child(line, 'lnRef');
        const s = await readLine(ctx, child(line, 'ln'), ref && ctx.theme.lines[(num(ref, 'idx') ?? 0) - 1], ref && ctx.colors.within(ref));
        for (const k of side.keys) claim(k, s ?? null, i + 1);
        break;
      }
    }

    let fill: Paint = NONE, color: Color | undefined, bold = false;
    for (const { el } of parts) {
      const cellStyle = child(el, 'tcStyle'), words = child(el, 'tcTxStyle');
      const given = fillElement(child(cellStyle, 'fill')), ref = child(cellStyle, 'fillRef');
      if (given) fill = await readFill(ctx, given);
      else if (ref) fill = await readFill(ctx, ctx.theme.fills[(num(ref, 'idx') ?? 0) - 1], ctx.colors.within(ref));
      color = ctx.colors.within(words) ?? ctx.colors.within(child(words, 'fontRef')) ?? color;
      const b = attr(words, 'b');
      if (b) bold = b === 'on';
    }
    const ownFill = fillElement(tcPr);
    if (ownFill) fill = await readFill(ctx, ownFill);

    const x = xs[cell.col], y = ys[cell.row], w = xs[cell.col + cell.cols] - x, h = ys[cell.row + cell.rows] - y;
    const shape = makeShape(RECT, x, y, Math.max(1, w), Math.max(1, h), { fill, name: `Cell ${cell.row + 1}, ${cell.col + 1}` });
    const words = child(cell.tc, 'txBody');
    if (words) {
      const { text, empty } = await readText(ctx, { body: words, boxes: [], styles: [], color, bold });
      const margin = (name: string, fallback: number) => px(ctx, num(tcPr, name) ?? fallback);
      const anchor = attr(tcPr, 'anchor');
      text.padding = [margin('marT', 45720), margin('marR', 91440), margin('marB', 45720), margin('marL', 91440)];
      text.vAlign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';
      text.fit = 'none';
      if (!empty) shape.text = text;
    }
    if (attr(tcPr, 'vert') && attr(tcPr, 'vert') !== 'horz') note(ctx, 'text-vertical');
    made.push(shape);
    if (--ctx.budget.left <= 0) { note(ctx, 'elements-limit'); break; }
  }

  addBorders(ctx, made, edges, xs, ys);
  return makeGroup(made, box.x, box.y, Math.max(1, xs[xs.length - 1]), Math.max(1, ys[ys.length - 1]), { rotation: box.rotation, name: 'Table' });
}

/** One plain grid is drawn as outlines of the cells. Anything else becomes separate lines, joined where they continue. */
function addBorders(ctx: Ctx, made: SlideElement[], edges: Map<string, Edge>, xs: number[], ys: number[]): void {
  const looks = new Set([...edges.values()].map(e => JSON.stringify(e.stroke)));
  const total = xs.length * (ys.length - 1) + ys.length * (xs.length - 1);
  if (looks.size === 1 && edges.size === total) {
    const stroke = edges.values().next().value?.stroke;
    if (stroke) for (const el of made) if (el.type === 'shape') el.stroke = structuredClone(stroke);
    return;
  }
  for (const axis of ['h', 'v'] as const) {
    const across = axis === 'h' ? ys : xs, along = axis === 'h' ? xs : ys;
    for (let i = 0; i < across.length; i++) {
      let start = 0;
      let look: string | null = null, stroke: Stroke | null = null;
      for (let j = 0; j < along.length; j++) {
        const next = j < along.length - 1 ? edges.get(`${axis}:${i}:${j}`)?.stroke ?? null : null;
        const key = next && JSON.stringify(next);
        if (key === look) continue;
        if (stroke && ctx.budget.left > 0) {
          const a = axis === 'h' ? { x: along[start], y: across[i] } : { x: across[i], y: along[start] };
          const b = axis === 'h' ? { x: along[j], y: across[i] } : { x: across[i], y: along[j] };
          made.push(makeLine(a, b, { stroke: { ...structuredClone(stroke), cap: 'square' }, name: 'Border' }));
          ctx.budget.left--;
        }
        start = j; look = key; stroke = next;
      }
    }
  }
}
