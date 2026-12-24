import type { OPS as Ops, PDFPageProxy } from 'pdfjs-dist';
import type { Color, ElementBase, GradientStop, Paint, Pt, Rect, Stroke, SubPath } from '../../model/types';
import { withAlpha } from '../../model/color';
import { apply, IDENTITY, multiply, type Mat } from '../../model/transform';
import { mapSubpaths, pathBounds } from '../../geometry/cubic';
import { PathBuilder } from '../pathBuilder';
import { startsWithMark } from './thai';

/* Follows the drawing commands of a page and collects what they put on it, in slide px. */

export interface PdfFont { name: string; bold: boolean; italic: boolean; serif: boolean; mono: boolean }

/** Glyphs drawn side by side without a gap. */
export interface Chunk { text: string; at: Pt; end: Pt; angle: number; size: number; color: Color; font: PdfFont; op: number; hollow: boolean }

export interface Drawing { kind: 'path'; op: number; subpaths: SubPath[]; bounds: Rect; evenOdd: boolean; fill: Paint; stroke?: Stroke; blend?: ElementBase['blend']; clip?: Rect }
export interface Placed { kind: 'image'; op: number; source: ImageSource; matrix: Mat; opacity: number; blend?: ElementBase['blend']; clip?: Rect; clipPath?: SubPath[] }

/** Picture data as pdf.js hands it over: raw pixels, or a bitmap the browser decoded. */
export interface PdfImage { width: number; height: number; kind?: number; data?: Uint8Array | Uint8ClampedArray | null; bitmap?: ImageBitmap | null }
/** `stencil` is the colour for pictures that are only a mask. */
export interface ImageSource { key: string; image: PdfImage; stencil?: Color }

export interface PageArt {
  chunks: Chunk[];
  drawn: (Drawing | Placed)[];
  /** drawing commands with no counterpart in a slide, such as patterns, soft masks and meshes */
  complex: number;
  /** commands that write text, so a background can be drawn without them */
  textOps: Set<number>;
}

interface Gradient { ir: unknown[]; matrix: Mat }
interface Ink { color: Color; gradient?: Gradient }
interface State {
  ctm: Mat; fill: Ink; stroke: Ink; fillAlpha: number; strokeAlpha: number; blend?: ElementBase['blend']; width: number; cap: Stroke['cap']; join: Stroke['join']; dash: Stroke['dash'];
  font?: PdfFont; unit: number; size: number; charSpace: number; wordSpace: number; hScale: number; rise: number; leading: number; mode: number;
  clip?: Rect; clipPath?: SubPath[]; masked: boolean;
}

const BLENDS: Record<string, ElementBase['blend']> = {
  multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', 'color-dodge': 'color-dodge', 'soft-light': 'soft-light',
};

export const intersect = (a: Rect | undefined, b: Rect): Rect => {
  if (!a) return b;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
};

/** True when a path is one upright rectangle. */
export function isBox(subpaths: SubPath[]): boolean {
  if (subpaths.length !== 1) return false;
  const { nodes } = subpaths[0], n = nodes.length;
  if ((n !== 4 && n !== 5) || nodes.some(p => p.hin || p.hout)) return false;
  if (n === 5 && Math.hypot(nodes[0].x - nodes[4].x, nodes[0].y - nodes[4].y) > 0.1) return false;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.1;
  const flat = (i: number, j: number) => (near(nodes[i].x, nodes[j].x) ? 'v' : near(nodes[i].y, nodes[j].y) ? 'h' : '');
  const sides = [flat(0, 1), flat(1, 2), flat(2, 3), flat(3, 0)].join('');
  return sides === 'vhvh' || sides === 'hvhv';
}

/** Path data of pdf.js: a number for the command, then its coordinates. */
function readPath(data: ArrayLike<number>): SubPath[] {
  const b = new PathBuilder();
  const at = (i: number): Pt => ({ x: data[i], y: data[i + 1] });
  for (let i = 0; i < data.length;) {
    const op = data[i++];
    if (op === 0) { b.move(at(i)); i += 2; }
    else if (op === 1) { b.line(at(i)); i += 2; }
    else if (op === 2) { b.curve(at(i), at(i + 2), at(i + 4)); i += 6; }
    else if (op === 3) { b.quad(at(i), at(i + 2)); i += 4; }
    else if (op === 4) b.close();
    else break;
  }
  return b.result();
}

interface Glyph { unicode?: string; width?: number; isSpace?: boolean }
interface FontObject { name?: string; loadedName?: string; bold?: boolean; black?: boolean; italic?: boolean; isSerifFont?: boolean; isMonospace?: boolean; isType3Font?: boolean; fontMatrix?: number[] }

const LIMIT = 200_000;

export async function walkPage(page: PDFPageProxy, OPS: typeof Ops, base: Mat, visible: (group: unknown) => boolean): Promise<PageArt> {
  const list = await page.getOperatorList({ annotationMode: 0 });
  const out: PageArt = { chunks: [], drawn: [], complex: 0, textOps: new Set() };
  /** Objects that never arrive would otherwise wait for ever. */
  const object = (id: string): Promise<unknown> => new Promise(resolve => {
    const store = id.startsWith('g_') ? page.commonObjs : page.objs, timer = setTimeout(() => resolve(null), 15_000);
    try { store.get(id, (value: unknown) => { clearTimeout(timer); resolve(value); }); } catch { clearTimeout(timer); resolve(null); }
  });

  let s: State = {
    ctm: base, fill: { color: '#000000' }, stroke: { color: '#000000' }, fillAlpha: 1, strokeAlpha: 1, width: 1, cap: 'butt', join: 'miter', dash: 'solid',
    unit: 0.001, size: 0, charSpace: 0, wordSpace: 0, hScale: 1, rise: 0, leading: 0, mode: 0, masked: false,
  };
  const stack: State[] = [], layers: boolean[] = [];
  let tm: Mat = IDENTITY, line: Mat = IDENTITY, pendingClip = false, inMask = 0;
  const groups: boolean[] = [];
  const save = () => { stack.push({ ...s }); };
  const restore = () => { s = stack.pop() ?? s; };
  const strokeScale = () => Math.sqrt(Math.abs(s.ctm[0] * s.ctm[3] - s.ctm[1] * s.ctm[2]));
  const moveText = (x: number, y: number) => { line = multiply(line, [1, 0, 0, 1, x, y]); tm = line; };

  const paintOf = (ink: Ink, alpha: number, bounds: Rect): Paint => {
    if (ink.color === 'transparent') return { type: 'none' };
    if (!ink.gradient) return { type: 'solid', color: withAlpha(ink.color, alpha) };
    const paint = gradientPaint(ink.gradient, bounds, alpha);
    if (!paint) out.complex++;
    return paint ?? { type: 'solid', color: withAlpha('#808080', alpha) };
  };
  const setFont = async (id: string, size: number) => {
    const f = (await object(id) ?? {}) as FontObject, name = (f.name ?? f.loadedName ?? '').replace(/^[A-Z]{6}\+/, '');
    s.font = { name, bold: !!(f.bold || f.black), italic: !!f.italic || /ital|obli/i.test(name), serif: !!f.isSerifFont, mono: !!f.isMonospace };
    s.unit = f.isType3Font ? Math.abs(f.fontMatrix?.[0] ?? 0.001) : 0.001;
    s.size = size;
  };

  const showText = (glyphs: (Glyph | number)[], op: number) => {
    out.textOps.add(op);
    const font = s.font, matrix = multiply(s.ctm, tm), size = s.size;
    const right = Math.hypot(matrix[0], matrix[1]), up = Math.hypot(matrix[2], matrix[3]);
    const px = Math.abs(size) * up * (s.unit === 0.001 ? 1 : s.unit * 1000);
    const at = (x: number) => apply(matrix, { x, y: s.rise });
    const turn = size < 0 ? 180 : 0, angle = ((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI + turn + 360) % 360;
    // Slanted text may be an upright font drawn with a skewed matrix.
    const lean = right && up ? Math.abs((matrix[0] * matrix[2] + matrix[1] * matrix[3]) / (right * up)) : 0;
    const shown = !!font && px > 0.5 && right > 0 && (s.mode & 3) !== 3 && layers.every(Boolean) && !inMask;
    const stroked = (s.mode & 3) === 1, ink = stroked ? s.stroke : s.fill, alpha = stroked ? s.strokeAlpha : s.fillAlpha;
    const color = ink.color === 'transparent' ? undefined : withAlpha(ink.gradient ? firstColor(ink.gradient) : ink.color, alpha);
    let x = 0, text = '', from = 0, gap = 0;
    const flush = () => {
      // A lone space only matters as the end of the text before it, where it tells a wrapped Thai line from a cut word.
      const last = out.chunks[out.chunks.length - 1];
      if (shown && text && !text.trim() && last && Math.hypot(last.end.x - at(from).x, last.end.y - at(from).y) < px * 0.6 && !/\s$/.test(last.text)) last.text += ' ';
      if (shown && color && text.trim()) {
        out.chunks.push({ text, at: at(from), end: at(x), angle, size: px, color, op, hollow: stroked, font: lean > 0.12 && lean < 0.6 ? { ...font, italic: true } : font });
      }
      text = '';
    };
    const em = Math.abs(size) * (s.hScale || 1);
    for (const g of glyphs) {
      if (typeof g === 'number') { gap += (-g / 1000) * size * s.hScale; continue; }
      const char = g.unicode ?? '';
      if (text && (gap > em * 0.16 || gap < em * -0.9) && !startsWithMark(char)) flush();
      x += gap; gap = 0;
      if (!text) from = x;
      text += char;
      x += ((g.width ?? 0) * s.unit * size + (g.isSpace ? s.wordSpace : 0) + s.charSpace) * s.hScale;
    }
    flush();
    tm = multiply(tm, [1, 0, 0, 1, x + gap, 0]);
  };

  const hidden = () => layers.some(v => !v) || inMask > 0;
  const outside = (b: Rect) => { const c = s.clip; return !!c && (b.x > c.x + c.w || b.y > c.y + c.h || b.x + b.w < c.x || b.y + b.h < c.y); };

  const drawPath = (paintOp: number, data: ArrayLike<number> | null | undefined, op: number) => {
    const subpaths = data ? mapSubpaths(readPath(data), p => apply(s.ctm, p)) : [];
    const bounds = pathBounds(subpaths);
    const close = paintOp === OPS.closeStroke || paintOp === OPS.closeFillStroke || paintOp === OPS.closeEOFillStroke;
    const fills = paintOp === OPS.fill || paintOp === OPS.eoFill || paintOp === OPS.fillStroke || paintOp === OPS.eoFillStroke || paintOp === OPS.closeFillStroke || paintOp === OPS.closeEOFillStroke;
    const strokes = paintOp === OPS.stroke || paintOp === OPS.closeStroke || (fills && paintOp !== OPS.fill && paintOp !== OPS.eoFill);
    if (bounds && (fills || strokes) && !hidden() && !outside(bounds)) {
      if (s.masked) out.complex++;
      const last = subpaths[subpaths.length - 1];
      if (close || (fills && !strokes)) for (const p of subpaths) if (p === last || fills) p.closed = p.nodes.length > 2;
      const fill = fills ? paintOf(s.fill, s.fillAlpha, bounds) : { type: 'none' } as const;
      const paint = strokes ? paintOf(s.stroke, s.strokeAlpha, bounds) : undefined;
      const stroke = paint && paint.type !== 'none' ? { paint, width: Math.max(0.5, s.width * strokeScale()), dash: s.dash, cap: s.cap, join: s.join } : undefined;
      if (fill.type !== 'none' || stroke) {
        out.drawn.push({
          kind: 'path', op, subpaths, bounds, fill, ...(stroke ? { stroke } : {}), evenOdd: paintOp === OPS.eoFill || paintOp === OPS.eoFillStroke || paintOp === OPS.closeEOFillStroke,
          ...(s.blend ? { blend: s.blend } : {}), ...(s.clip ? { clip: s.clip } : {}),
        });
      }
    }
    if (pendingClip) {
      pendingClip = false;
      s.clip = intersect(s.clip, bounds ?? { x: 0, y: 0, w: 0, h: 0 });
      if (!isBox(subpaths)) s.clipPath = subpaths;
    }
  };

  const place = (image: unknown, key: string, op: number, extra: Mat = IDENTITY, stencil?: Color) => {
    const img = image as PdfImage | null;
    if (!img || hidden() || !(img.width > 0 && img.height > 0) || (!img.data && !img.bitmap)) return;
    if (s.masked) out.complex++;
    out.drawn.push({
      kind: 'image', op, source: { key: stencil ? `${key}|${stencil}` : key, image: img, ...(stencil ? { stencil } : {}) }, matrix: multiply(s.ctm, extra), opacity: s.fillAlpha,
      ...(s.blend ? { blend: s.blend } : {}), ...(s.clip ? { clip: s.clip } : {}), ...(s.clipPath ? { clipPath: s.clipPath } : {}),
    });
  };
  const masks = async (img: PdfImage & { data?: unknown }, op: number, extra: Mat = IDENTITY) => {
    const id = typeof img.data === 'string' ? img.data : undefined;
    if (s.fill.gradient) out.complex++;
    place(id ? await object(id) : img, id ?? `mask${op}|${extra.join()}`, op, extra, s.fill.color === 'transparent' ? '#00000000' : s.fill.color);
  };

  const { fnArray, argsArray } = list;
  for (let i = 0; i < fnArray.length && i < LIMIT; i++) {
    const args = (argsArray[i] ?? []) as never[] & unknown[], n = args as unknown as number[];
    switch (fnArray[i]) {
      case OPS.save: save(); break;
      case OPS.restore: restore(); break;
      case OPS.transform: s.ctm = multiply(s.ctm, n as unknown as Mat); break;
      case OPS.setLineWidth: s.width = n[0]; break;
      case OPS.setLineCap: s.cap = (['butt', 'round', 'square'] as const)[n[0]] ?? 'butt'; break;
      case OPS.setLineJoin: s.join = (['miter', 'round', 'bevel'] as const)[n[0]] ?? 'miter'; break;
      case OPS.setDash: s.dash = dashOf(args[0], s.width); break;
      case OPS.setGState: for (const [key, value] of args[0] as unknown as [string, unknown][]) {
        if (key === 'ca') s.fillAlpha = Number(value); else if (key === 'CA') s.strokeAlpha = Number(value); else if (key === 'LW') s.width = Number(value);
        else if (key === 'BM') s.blend = BLENDS[String(value)];
        else if (key === 'D') s.dash = dashOf((value as unknown[])[0], s.width);
        else if (key === 'SMask') s.masked = !!value;
        else if (key === 'Font') await setFont((value as [string, number])[0], (value as [string, number])[1]);
      } break;
      case OPS.setFillRGBColor: s.fill = { color: args[0] }; break;
      case OPS.setStrokeRGBColor: s.stroke = { color: args[0] }; break;
      case OPS.setFillTransparent: s.fill = { color: 'transparent' }; break;
      case OPS.setStrokeTransparent: s.stroke = { color: 'transparent' }; break;
      case OPS.setFillColorN: case OPS.setStrokeColorN: {
        const ink: Ink = { color: '#808080' };
        if (args[0] === 'Shading') { const ir = await object(args[1]); if (Array.isArray(ir)) ink.gradient = { ir, matrix: args[2] ? multiply(base, args[2] as Mat) : base }; else out.complex++; } else out.complex++;
        if (fnArray[i] === OPS.setFillColorN) s.fill = ink; else s.stroke = ink;
        break;
      }
      case OPS.shadingFill: {
        const ir = await object(args[0]);
        if (hidden() || !Array.isArray(ir)) break;
        const area = intersect(s.clip, boundsOf(base, page.view)), bounds = (s.clipPath && pathBounds(s.clipPath)) ?? area;
        const paint = gradientPaint({ ir, matrix: s.ctm }, bounds, s.fillAlpha);
        if (!paint || s.masked) { out.complex++; break; }
        const box: SubPath = { closed: true, nodes: [{ x: area.x, y: area.y }, { x: area.x + area.w, y: area.y }, { x: area.x + area.w, y: area.y + area.h }, { x: area.x, y: area.y + area.h }] };
        const subpaths = s.clipPath ?? [box];
        out.drawn.push({ kind: 'path', op: i, subpaths, bounds, evenOdd: false, fill: paint, ...(s.blend ? { blend: s.blend } : {}), ...(s.clip ? { clip: s.clip } : {}) });
        break;
      }
      case OPS.clip: case OPS.eoClip: pendingClip = true; break;
      case OPS.constructPath: drawPath(n[0], (args[1] as unknown as (ArrayLike<number> | null)[] | undefined)?.[0], i); break;
      case OPS.beginText: tm = line = IDENTITY; break;
      case OPS.setCharSpacing: s.charSpace = n[0]; break;
      case OPS.setWordSpacing: s.wordSpace = n[0]; break;
      case OPS.setHScale: s.hScale = n[0] / 100; break;
      case OPS.setLeading: s.leading = -n[0]; break;
      case OPS.setFont: await setFont(args[0], args[1]); break;
      case OPS.setTextRenderingMode: s.mode = n[0]; break;
      case OPS.setTextRise: s.rise = n[0]; break;
      case OPS.moveText: moveText(n[0], n[1]); break;
      case OPS.setLeadingMoveText: s.leading = n[1]; moveText(n[0], n[1]); break;
      case OPS.setTextMatrix: tm = line = [...(args.length === 6 ? n : args[0] as ArrayLike<number> as number[])] as Mat; break;
      case OPS.nextLine: moveText(0, s.leading); break;
      case OPS.showText: case OPS.showSpacedText: showText(args[0], i); break;
      case OPS.nextLineShowText: moveText(0, s.leading); showText(args[0], i); break;
      case OPS.nextLineSetSpacingShowText: s.wordSpace = n[0]; s.charSpace = n[1]; moveText(0, s.leading); showText(args[2], i); break;
      case OPS.paintFormXObjectBegin:
        save();
        if (args[0]) s.ctm = multiply(s.ctm, args[0] as Mat);
        if (args[1]) s.clip = intersect(s.clip, boundsOf(s.ctm, args[1]));
        break;
      case OPS.paintFormXObjectEnd: restore(); break;
      case OPS.beginGroup: {
        const g = (args[0] ?? {}) as { matrix?: Mat | null; bbox?: number[] | null; smask?: unknown };
        save();
        groups.push(!!g.smask);
        // The content of a soft mask is not part of the picture.
        if (g.smask) inMask++;
        if (g.matrix) s.ctm = multiply(s.ctm, g.matrix);
        if (g.bbox) s.clip = intersect(s.clip, boundsOf(s.ctm, g.bbox));
        break;
      }
      case OPS.endGroup: restore(); if (groups.pop()) inMask--; break;
      case OPS.beginMarkedContent: layers.push(true); break;
      case OPS.beginMarkedContentProps: layers.push(args[0] !== 'OC' || visible(args[1])); break;
      case OPS.endMarkedContent: layers.pop(); break;
      case OPS.paintImageXObject: place(await object(args[0]), args[0], i); break;
      case OPS.paintInlineImageXObject: place(args[0], `inline${i}`, i); break;
      case OPS.paintInlineImageXObjectGroup: out.complex++; break;
      case OPS.paintImageXObjectRepeat: {
        const image = await object(args[0]), at = args[3] as unknown as number[];
        for (let k = 0; k < at.length; k += 2) place(image, args[0], i, [n[1], 0, 0, n[2], at[k], at[k + 1]]);
        break;
      }
      case OPS.paintImageMaskXObject: await masks(args[0], i); break;
      case OPS.paintImageMaskXObjectRepeat: { const at = args[5] as unknown as number[]; for (let k = 0; k < at.length; k += 2) await masks(args[0], i, [n[1], n[2], n[3], n[4], at[k], at[k + 1]]); break; }
      case OPS.paintImageMaskXObjectGroup: for (const m of args[0] as unknown as (PdfImage & { transform: Mat })[]) await masks(m, i, m.transform); break;
      case OPS.paintSolidColorImageMask: drawPath(OPS.fill, [0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 4], i); break;
    }
  }
  return out;
}

function boundsOf(m: Mat, [x0, y0, x1, y1]: ArrayLike<number> & Iterable<number>): Rect {
  const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => apply(m, { x, y })), xs = p.map(q => q.x), ys = p.map(q => q.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function dashOf(pattern: unknown, width: number): Stroke['dash'] {
  const p = (Array.isArray(pattern) || ArrayBuffer.isView(pattern) ? [...pattern as unknown as number[]] : []).map(Number);
  const w = Math.max(0.1, width);
  if (!p.length || p.every(v => v === 0)) return 'solid';
  if (p.length >= 4) return 'dashdot';
  return p[0] <= w * 1.6 ? 'dot' : p[0] >= w * 7 ? 'longdash' : 'dash';
}

const stopsOf = (g: Gradient): [number, string][] => (Array.isArray(g.ir[3]) ? g.ir[3] as [number, string][] : []);
const firstColor = (g: Gradient): string => stopsOf(g)[0]?.[1] ?? '#808080';

/** A linear or round shading, laid over the box it fills. null when it is a mesh. */
function gradientPaint(g: Gradient, box: Rect, alpha: number): Paint | null {
  const [kind, shape, , , from, to, , r1] = g.ir as [string, string, unknown, unknown, [number, number], [number, number], number, number];
  const raw = stopsOf(g);
  if (kind !== 'RadialAxial' || !raw.length) return null;
  const point = ([x, y]: [number, number]) => apply(g.matrix, { x, y });
  const a = point(from), b = point(to);
  const color = (hex: string) => withAlpha(hex, alpha);
  if (shape === 'axial') {
    const angle = Math.atan2(b.y - a.y, b.x - a.x), cos = Math.cos(angle), sin = Math.sin(angle);
    const length = Math.abs(box.w * cos) + Math.abs(box.h * sin) || 1, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const along = (p: Pt) => ((p.x - cx) * cos + (p.y - cy) * sin) / length + 0.5;
    const t0 = along(a), t1 = along(b);
    const stops: GradientStop[] = thin(raw).map(([at, hex]) => ({ at: Math.min(1, Math.max(0, t0 + at * (t1 - t0))), color: color(hex) }));
    return { type: 'linear', angle: Math.round((((angle * 180) / Math.PI + 360) % 360) * 100) / 100, stops };
  }
  const reach = Math.max(1, r1) * Math.sqrt(Math.abs(g.matrix[0] * g.matrix[3] - g.matrix[1] * g.matrix[2]));
  return { type: 'radial', cx: (b.x - box.x) / (box.w || 1), cy: (b.y - box.y) / (box.h || 1), r: reach / Math.max(1, Math.sqrt(box.w * box.h)), stops: thin(raw).map(([at, hex]) => ({ at, color: color(hex) })) };
}

/** pdf.js samples smooth functions many times; a dozen stops look the same. */
function thin(stops: [number, string][]): [number, string][] {
  if (stops.length <= 12) return stops;
  return Array.from({ length: 12 }, (_, i) => stops[Math.round((i * (stops.length - 1)) / 11)]);
}
