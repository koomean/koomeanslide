import type {
  ArrowHead, Color, ElementBase, Geometry, ImageElement, LineElement, Paint, Pt, SlideElement, Stroke, TextBody,
} from '../../model/types';
import {
  defaultFilters, makeGroup, makeImage, makeLine, makeShape, makeText, makeTextElement, NONE, RECT, solid,
} from '../../model/factory';
import { apply, elementMatrix } from '../../model/transform';
import { mapSubpaths } from '../../geometry/cubic';
import { toPathGeometry } from '../../geometry/edit';
import { flattenElement } from '../../geometry/outline';
import { capText, LIMITS } from '../../model/validate';
import { geometryInset } from '../../render/shapes';
import { endsImport } from '../types';
import { note, px, type Ctx } from './context';
import { baseGuides, evaluate, readCustomGeometry } from './custom';
import { fillElement, readEffects, readFill, readLine, storeBlip, type Effects } from './fill';
import { readGraphicFrame } from './graphic';
import { drawingProps, groupFrame, inherited, nonVisualOf, placeholderOf, readBox, styleName, type Frame, type Placed } from './place';
import { LINE_ONLY, readPresetGeometry } from './presets';
import { readText, type TextResult } from './text';
import { readListStyle } from './textStyle';
import { attr, bool, child, children, has, local, num, path, textOf } from './xml';

/* ---------------------------------------------------------- shared parts */

const JUMPS: Record<string, 'next' | 'prev' | 'first' | 'last'> = { nextslide: 'next', previousslide: 'prev', firstslide: 'first', lastslide: 'last' };

/** Link of a shape or text run. Only web and mail addresses and jumps inside the deck are kept. */
export function readLink(ctx: Ctx, click: Element | undefined): ElementBase['link'] | undefined {
  if (!click) return undefined;
  const action = attr(click, 'action') ?? '';
  const jump = /jump=(\w+)/.exec(action)?.[1];
  if (jump && JUMPS[jump]) return { type: 'action', action: JUMPS[jump] };
  const rel = ctx.job.pkg.rel(ctx.part, attr(click, 'r:id'));
  if (!rel) return undefined;
  if (!rel.external) {
    const slideId = ctx.job.slideIds.get(rel.target);
    return slideId ? { type: 'slide', slideId } : undefined;
  }
  return /^(https?:|mailto:)/i.test(rel.target) && rel.target.length <= LIMITS.url && URL.canParse(rel.target) ? { type: 'url', url: rel.target } : undefined;
}

/** Name, link, alt text and keys every element carries. */
function common(ctx: Ctx, el: Element, kind: string): Partial<ElementBase> {
  const props = drawingProps(el);
  const name = capText(attr(props, 'name') ?? '', LIMITS.name), spid = attr(props, 'id') ?? '';
  const out: Partial<ElementBase> = {};
  if (name) out.name = name;
  if (ctx.origin !== 'slide') out.locked = true;
  // PowerPoint pairs shapes for Morph by a '!!' name first, then by what they are called and numbered.
  const key = name.startsWith('!!') ? name : ctx.origin === 'slide' ? `${kind}|${spid}|${name}` : `${ctx.part}|${spid}`;
  out.morphKey = ctx.job.morphKey(key);
  if (bool(props, 'hidden')) out.hidden = true;
  const alt = attr(props, 'descr');
  if (alt) out.alt = capText(alt, 2000);
  const link = readLink(ctx, child(props, 'hlinkClick'));
  if (link) out.link = link;
  return out;
}

const remember = (ctx: Ctx, el: Element, made: SlideElement): void => {
  const spid = attr(drawingProps(el), 'id');
  if (ctx.origin === 'slide' && spid && !ctx.ids.has(spid)) ctx.ids.set(spid, made.id);
};

const boxOver = (b: Placed): Pick<ElementBase, 'rotation' | 'flipX' | 'flipY'> => ({ rotation: b.rotation, flipX: b.flipX, flipY: b.flipY });

const withEffects = (e: Effects): Partial<ElementBase> => ({ ...(e.shadow ? { shadow: e.shadow } : {}), ...(e.blur ? { blur: e.blur } : {}) });

/** Grey box that keeps the place of something we cannot show. */
export function standIn(box: { x: number; y: number; w: number; h: number }, label: string): SlideElement {
  const text = makeText(label, { size: Math.max(12, Math.min(24, box.h / 5)), color: '#5a6a82' }, { align: 'center' }, { vAlign: 'middle', fit: 'shrink' });
  return makeShape(RECT, box.x, box.y, Math.max(1, box.w), Math.max(1, box.h), {
    fill: solid('#eef1f5'), stroke: { paint: solid('#b8c2d0'), width: 1.5, dash: 'dash', cap: 'butt', join: 'round' }, text,
  });
}

/* ------------------------------------------------------------- style refs */

interface StyleRefs { fill?: Element; fillColor?: Color; line?: Element; lineColor?: Color; effect?: Element; effectColor?: Color; textColor?: Color; font?: string }

/** Resolves p:style: numbers into the theme's style lists, and the colours that go with them. */
function readStyle(ctx: Ctx, style: Element | undefined): StyleRefs {
  if (!style) return {};
  const ref = (name: string) => { const el = child(style, name); return { index: num(el, 'idx') ?? 0, color: ctx.colors.within(el) }; };
  const fill = ref('fillRef'), line = ref('lnRef'), effect = ref('effectRef');
  const font = child(style, 'fontRef');
  return {
    fill: fill.index > 1000 ? ctx.theme.backgrounds[fill.index - 1001] : ctx.theme.fills[fill.index - 1], fillColor: fill.color,
    line: ctx.theme.lines[line.index - 1], lineColor: line.color,
    effect: ctx.theme.effects[effect.index - 1], effectColor: effect.color,
    textColor: ctx.colors.within(font), font: attr(font, 'idx'),
  };
}

/* ------------------------------------------------------------------ lines */

const HEADS: Record<string, ArrowHead> = { triangle: 'triangle', stealth: 'triangle', arrow: 'arrow', diamond: 'diamond', oval: 'circle' };
const headOf = (ln: Element | undefined, end: 'headEnd' | 'tailEnd'): ArrowHead => HEADS[attr(child(ln, end), 'type') ?? ''] ?? 'none';

const LINES = new Set(['line', 'lineInv', 'straightConnector1']);
const isConnector = (name: string) => LINES.has(name) || /^(bent|curved)Connector\d$/.test(name);

function makeConnector(box: Placed, name: string, adj: number, stroke: Stroke, heads: Pick<LineElement, 'startHead' | 'endHead'>): SlideElement {
  const m = elementMatrix(box);
  const at = (fx: number, fy: number): Pt => apply(m, { x: box.w * fx, y: box.h * fy });
  const over = { stroke, ...heads };
  if (name === 'lineInv') return makeLine(at(0, 1), at(1, 0), over);
  const a = at(0, 0), b = at(1, 1);
  if (LINES.has(name)) return makeLine(a, b, over);

  const local = (p: Pt): Pt => ({ x: p.x - Math.min(a.x, b.x), y: p.y - Math.min(a.y, b.y) });
  const steps = Number(name.slice(-1));
  if (name.startsWith('curved')) {
    const [c1, c2] = steps === 2 ? [at(0.55, 0), at(1, 0.45)] : [at(2 * adj, 0), at(2 * adj - 1, 1)];
    return makeLine(a, b, { ...over, kind: 'curve', c1: local(c1), c2: local(c2) });
  }
  // Our elbow bends halfway along its longer side; any other route becomes a drawn path.
  const first = at(0.1, 0), across = Math.abs(first.x - a.x) > Math.abs(first.y - a.y), wide = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const straight = box.w < 0.5 || box.h < 0.5;
  if (straight || (steps === 3 && Math.abs(adj - 0.5) < 0.02 && across === wide)) return makeLine(a, b, { ...over, kind: straight ? 'straight' : 'elbow' });
  if (heads.startHead !== 'none' || heads.endHead !== 'none') return makeLine(a, b, { ...over, kind: 'elbow' });
  const route: Pt[] = steps === 2 ? [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] : [{ x: 0, y: 0 }, { x: adj, y: 0 }, { x: adj, y: 1 }, { x: 1, y: 1 }];
  const geom: Geometry = { kind: 'path', vw: box.w, vh: box.h, subpaths: [{ closed: false, nodes: route.map(p => ({ x: p.x * box.w, y: p.y * box.h })) }] };
  return makeShape(geom, box.x, box.y, box.w, box.h, { ...boxOver(box), fill: NONE, stroke });
}

/* -------------------------------------------------------------- pictures */

/** Part of the picture a box shows, from the crop and from how far the picture is stretched past the box. */
function cropOf(fill: Element | undefined, crop: { l: number; t: number; r: number; b: number }): ImageElement['crop'] {
  const rect = path(fill, 'stretch', 'fillRect');
  const f = (k: string) => (num(rect, k) ?? 0) / 100_000;
  const sw = Math.max(0.001, 1 - crop.l - crop.r), sh = Math.max(0.001, 1 - crop.t - crop.b);
  const w = Math.max(0.001, 1 - f('l') - f('r')), h = Math.max(0.001, 1 - f('t') - f('b'));
  return { x: crop.l - (f('l') / w) * sw, y: crop.t - (f('t') / h) * sh, w: sw / w, h: sh / h };
}

/** Brightness, contrast, grey and the like. Anything finer is noted. */
function pictureFilters(ctx: Ctx, blip: Element | undefined): ImageElement['filters'] {
  const out = defaultFilters();
  const thousand = (el: Element | undefined, k: string) => (num(el, k) ?? 0) / 100_000;
  for (const c of children(blip)) {
    switch (local(c)) {
      case 'grayscl': out.grayscale = 1; break;
      case 'biLevel': out.grayscale = 1; out.contrast = 4; break;
      case 'lum': out.brightness = 1 + thousand(c, 'bright'); out.contrast = 1 + thousand(c, 'contrast'); break;
      case 'duotone': out.grayscale = 0.8; out.sepia = 0.25; note(ctx, 'picture-effect', 'duotone'); break;
      case 'clrChange': case 'clrRepl': case 'fillOverlay': note(ctx, 'picture-effect', local(c)); break;
      case 'blur': out.blur = px(ctx, num(c, 'rad') ?? 0) / 2; break;
      case 'extLst':
        if (!has(c, 'imgEffect')) break;
        for (const e of c.getElementsByTagName('*')) {
          const name = local(e);
          if (name === 'saturation') out.saturation = Math.max(0, (num(e, 'sat') ?? 100_000) / 100_000);
          else if (name === 'brightnessContrast') { out.brightness = 1 + thousand(e, 'bright'); out.contrast = 1 + thousand(e, 'contrast'); }
          else if (/^artistic|colorTemperature|sharpenSoften|backgroundRemoval/.test(name)) note(ctx, 'picture-effect', name);
        }
        break;
    }
  }
  return out;
}

async function pictureElement(ctx: Ctx, fill: Element | undefined, box: Placed, mask: Geometry, over: Partial<ImageElement>): Promise<ImageElement | null> {
  const stored = await storeBlip(ctx, fill);
  if (!stored) return null;
  const { info } = stored;
  return makeImage(stored.assetId, box.x, box.y, Math.max(1, box.w), Math.max(1, box.h), {
    ...boxOver(box), crop: cropOf(fill, info.crop), mask, filters: pictureFilters(ctx, info.blip), opacity: info.opacity, ...over,
  });
}

/* --------------------------------------------------------------- geometry */

interface Outline { geom: Geometry; name: string; filled: boolean; stroked: boolean; adj: number }

function outlineOf(ctx: Ctx, props: Element[], box: Placed): Outline {
  const holder = [...props].reverse().find(p => child(p, 'prstGeom') || child(p, 'custGeom'));
  const custom = child(holder, 'custGeom'), named = child(holder, 'prstGeom');
  const base = { filled: true, stroked: true, adj: 0.5 };
  if (custom) {
    const made = readCustomGeometry(custom, box.emuW, box.emuH);
    const size = made?.geom.kind === 'path' ? made.geom.subpaths.reduce((n, p) => n + p.nodes.length, 0) : 0;
    if (made && size <= LIMITS.pathNodes) return { ...base, ...made, name: 'custom', geom: toPathGeometry(made.geom, Math.max(1, box.w), Math.max(1, box.h)) };
    note(ctx, 'shape-simplified', attr(custom, 'name'));
  } else if (named) {
    const name = attr(named, 'prst') ?? 'rect';
    if (isConnector(name)) {
      const first = children(child(named, 'avLst'), 'gd')[0];
      const adj = first ? evaluate(attr(first, 'fmla') ?? '', baseGuides(1, 1)) / 100_000 : 0.5;
      return { ...base, geom: RECT, name, adj };
    }
    const made = readPresetGeometry(named, box.w, box.h);
    if (made) {
      if (!made.exact) note(ctx, 'shape-simplified', name);
      return { ...base, geom: made.geom, name, filled: !LINE_ONLY.has(name) };
    }
    note(ctx, 'shape-simplified', name);
  }
  return { ...base, geom: RECT, name: 'rect' };
}

/** Text area of a custom shape, as extra padding on each side. */
function customInset(ctx: Ctx, props: Element[], box: Placed): [number, number, number, number] | undefined {
  const custom = child([...props].reverse().find(p => child(p, 'custGeom')), 'custGeom');
  const rect = child(custom, 'rect');
  if (!rect) return undefined;
  const g = baseGuides(box.emuW, box.emuH);
  for (const list of ['avLst', 'gdLst']) for (const gd of children(child(custom, list), 'gd').slice(0, 2000)) g.set(attr(gd, 'name') ?? '', evaluate(attr(gd, 'fmla') ?? '', g));
  const v = (k: string, fallback: number) => { const raw = attr(rect, k); return raw === undefined ? fallback : g.get(raw) ?? (Number(raw) || 0); };
  const l = v('l', 0), t = v('t', 0), r = v('r', box.emuW), b = v('b', box.emuH);
  const side = (n: number) => Math.max(0, px(ctx, n));
  return [side(t), side(box.emuW - r), side(box.emuH - b), side(l)];
}

/* ------------------------------------------------------------------ shapes */

async function shapeText(ctx: Ctx, sp: Element, parents: Element[], ph: Element | undefined, refs: StyleRefs): Promise<TextResult | null> {
  const body = child(sp, 'txBody');
  if (!body) return null;
  const chain = parents.map(p => child(p, 'txBody')).filter(b => b !== undefined);
  return readText(ctx, {
    body, boxes: chain.map(b => child(b, 'bodyPr')).filter(b => b !== undefined),
    styles: [readListStyle(child(ctx.textStyles, styleName(ph))), ...chain.map(b => readListStyle(child(b, 'lstStyle')))],
    color: refs.textColor, font: refs.font,
  });
}

/** Turns a text box on its side, for text that runs along it. */
function sideways(box: Placed, turn: 90 | 270): Placed {
  return { ...box, x: box.x + (box.w - box.h) / 2, y: box.y + (box.h - box.w) / 2, w: box.h, h: box.w, rotation: (box.rotation + turn) % 360 };
}

async function readShape(ctx: Ctx, sp: Element, frame: Frame): Promise<SlideElement | null> {
  const ph = placeholderOf(sp), parents = inherited(ctx, ph);
  const props = [...parents, sp].map(p => child(p, 'spPr')).filter(p => p !== undefined);
  const nearest = <T>(read: (p: Element) => T | undefined): T | undefined => { for (let i = props.length - 1; i >= 0; i--) { const v = read(props[i]); if (v !== undefined) return v; } return undefined; };
  const own = readBox(child(child(sp, 'spPr'), 'xfrm'), frame);
  const box = own ?? nearest(p => readBox(child(p, 'xfrm'), frame) ?? undefined);
  if (!box) return null;

  const refs = readStyle(ctx, child(sp, 'style') ?? parents.map(p => child(p, 'style')).findLast(s => s !== undefined));
  const outline = outlineOf(ctx, props, box);
  const lineProps = nearest(p => child(p, 'ln'));
  const stroke = outline.stroked ? await readLine(ctx, lineProps, refs.line, refs.lineColor) : undefined;
  const about = common(ctx, sp, 'sp');

  if (isConnector(outline.name)) {
    if (!stroke) return null;
    const effects = readEffects(ctx, nearest(p => child(p, 'effectLst')) ?? refs.effect, refs.effectColor);
    return Object.assign(makeConnector(box, outline.name, outline.adj, stroke, { startHead: headOf(lineProps, 'headEnd'), endHead: headOf(lineProps, 'tailEnd') }), about, withEffects(effects));
  }
  if (headOf(lineProps, 'headEnd') !== 'none' || headOf(lineProps, 'tailEnd') !== 'none') note(ctx, 'line-style');

  const fillProps = nearest(fillElement);
  const text = await shapeText(ctx, sp, parents, ph, refs);
  const written = text && !text.empty ? text : null;
  const effects = readEffects(ctx, nearest(p => child(p, 'effectLst')) ?? refs.effect, refs.effectColor);
  const extra = { ...about, ...withEffects(effects) };
  if (written?.link && !extra.link) { const link = readLink(ctx, written.link); if (link) extra.link = link; }

  // A picture fill can be cropped and masked only as a picture.
  if (fillProps && local(fillProps) === 'blipFill' && !written && !child(fillProps, 'tile')) {
    const picture = await pictureElement(ctx, fillProps, box, outline.geom, { ...extra, ...(stroke ? { stroke } : {}) });
    if (picture) return picture;
    note(ctx, 'picture-missing');
  }
  const fill: Paint = !outline.filled ? NONE
    : bool(sp, 'useBgFill') ? ctx.background ?? solid('@bg')
    : await readFill(ctx, fillProps ?? refs.fill, fillProps ? undefined : refs.fillColor);

  // Empty placeholders are prompts for whoever edits the file; nothing of them shows.
  if (ph && !written && fill.type === 'none' && !stroke) return null;

  const isBox = bool(path(nonVisualOf(sp), 'cNvSpPr'), 'txBox') || !!ph || (fill.type === 'none' && !stroke);
  const { geom } = outline, look = { ...extra, fill, ...(stroke ? { stroke } : {}) };
  const place = [box.x, box.y, Math.max(1, box.w), Math.max(1, box.h)] as const;
  if (!written) return makeShape(geom, ...place, { ...boxOver(box), ...look });

  // PowerPoint never mirrors the text of a flipped shape; upside down, it turns it around instead.
  const upright = { ...box, rotation: box.flipY ? (box.rotation + 180) % 360 : box.rotation, flipX: false, flipY: false };
  if (isBox && geom.kind === 'preset' && (geom.preset === 'rect' || geom.preset === 'roundRect')) {
    const turn = written.turned && fill.type === 'none' && !stroke ? written.turned : 0;
    if (written.turned && !turn) note(ctx, 'text-vertical');
    const at = turn ? sideways(upright, turn) : upright;
    const radius = geom.preset === 'roundRect' ? (geom.adj.r ?? 0) * Math.min(box.w, box.h) : 0;
    return makeTextElement(written.text, at.x, at.y, Math.max(1, at.w), Math.max(1, at.h), { ...look, rotation: at.rotation, ...(radius ? { radius } : {}) });
  }
  if (written.turned) note(ctx, 'text-vertical');
  const { text: body } = written;
  const inset = customInset(ctx, props, box) ?? diagramInset(sp, geom, box, frame);
  const mirrored = box.flipX !== box.flipY && !(geom.kind === 'preset' && SYMMETRIC.has(geom.preset));
  if (inset) body.padding = body.padding.map((p, i) => p + inset[i]) as TextBody['padding'];
  else if (mirrored) {
    // Drawn as a path, the shape no longer knows where its text area is.
    const own = geometryInset(geom, box.w, box.h);
    body.padding = body.padding.map((p, i) => p + [own.t, own.l, own.b, own.r][i]) as TextBody['padding'];
  }
  // The text area of our stars is narrower than PowerPoint's, about as much as the usual side margins.
  if (geom.kind === 'preset' && geom.preset === 'star') body.padding = [body.padding[0], 0, body.padding[2], 0];
  return makeShape(mirrored ? mirror(geom, box.w, box.h) : geom, ...place, { ...boxOver(upright), ...look, text: body });
}

/** Presets that look the same in a mirror. */
const SYMMETRIC = new Set(['rect', 'roundRect', 'ellipse', 'diamond', 'polygon', 'plus', 'donut', 'heart', 'star']);

function mirror(geom: Geometry, w: number, h: number): Geometry {
  const path = toPathGeometry(geom, Math.max(1, w), Math.max(1, h));
  return { ...path, subpaths: mapSubpaths(path.subpaths, p => ({ x: path.vw - p.x, y: p.y })) };
}

/** SmartArt says where the text of each shape goes; the shape's own text area is taken off again. */
function diagramInset(sp: Element, geom: Geometry, box: Placed, frame: Frame): [number, number, number, number] | undefined {
  const area = readBox(child(sp, 'txXfrm'), frame);
  if (!area) return undefined;
  const own = geometryInset(geom, box.w, box.h), side = (v: number) => Math.max(0, v);
  return [side(area.y - box.y - own.t), side(box.x + box.w - area.x - area.w - own.r), side(box.y + box.h - area.y - area.h - own.b), side(area.x - box.x - own.l)];
}

async function readPicture(ctx: Ctx, pic: Element, frame: Frame): Promise<SlideElement | null> {
  const parents = inherited(ctx, placeholderOf(pic));
  const props = [...parents, pic].map(p => child(p, 'spPr')).filter(p => p !== undefined);
  let box: Placed | null = null;
  for (const p of props) box = readBox(child(p, 'xfrm'), frame) ?? box;
  if (!box) return null;
  const about = common(ctx, pic, 'pic');
  if (has(nonVisualOf(pic), 'videoFile', 'audioFile', 'audioCd', 'quickTimeFile', 'media')) note(ctx, 'media', about.name);
  const outline = outlineOf(ctx, props, box);
  const own = child(pic, 'spPr'), refs = readStyle(ctx, child(pic, 'style'));
  const stroke = await readLine(ctx, child(own, 'ln'), refs.line, refs.lineColor);
  const effects = readEffects(ctx, child(own, 'effectLst') ?? refs.effect, refs.effectColor);
  const fill = child(pic, 'blipFill');
  const made = await pictureElement(ctx, fill, box, outline.geom, { ...about, ...withEffects(effects), ...(stroke ? { stroke } : {}) });
  if (made) return made;
  const missing = Object.assign(standIn(box, about.alt || about.name || 'Picture'), about, boxOver(box));
  return missing;
}

/* ------------------------------------------------------------------ trees */

const MAX_DEPTH = 40;

async function readGroup(ctx: Ctx, group: Element, frame: Frame, depth: number): Promise<SlideElement | null> {
  const props = child(group, 'grpSpPr'), xfrm = child(props, 'xfrm');
  const box = readBox(xfrm, frame);
  if (!box) return null;
  const fill = fillElement(props);
  const inner: Ctx = fill && local(fill) !== 'grpFill' ? { ...ctx, groupFill: fill } : ctx;
  const kids = await readTree(inner, group, groupFrame(xfrm, box), depth + 1);
  if (!kids.length) return null;
  const effects = readEffects(ctx, child(props, 'effectLst'));
  return makeGroup(kids, box.x, box.y, Math.max(1, box.w), Math.max(1, box.h), { ...boxOver(box), ...common(ctx, group, 'grpSp'), ...withEffects(effects) });
}

const count = (el: SlideElement): number => (el.type === 'group' ? 1 + el.children.reduce((n, c) => n + count(c), 0) : 1);

/** Reads the shapes of a tree or group, back to front. One that fails is skipped with a note. */
export async function readTree(ctx: Ctx, tree: Element | undefined, frame: Frame, depth = 0): Promise<SlideElement[]> {
  const out: SlideElement[] = [];
  if (depth > MAX_DEPTH) return out;
  for (const c of children(tree)) {
    await ctx.job.step();
    const kind = local(c);
    if (!['sp', 'pic', 'cxnSp', 'grpSp', 'graphicFrame', 'contentPart'].includes(kind)) continue;
    // Layout and master placeholders are only patterns for the slides that use them.
    if (ctx.origin !== 'slide' && placeholderOf(c)) continue;
    if (ctx.budget.left <= 0) { note(ctx, 'elements-limit'); break; }
    let made: SlideElement | null = null;
    try {
      if (kind === 'sp' || kind === 'cxnSp') made = await readShape(ctx, c, frame);
      else if (kind === 'pic') made = await readPicture(ctx, c, frame);
      else if (kind === 'grpSp') made = await readGroup(ctx, c, frame, depth);
      else if (kind === 'graphicFrame') {
        const about = common(ctx, c, 'graphicFrame');
        made = await readGraphicFrame(ctx, c, frame, about.name ?? '');
        if (made) Object.assign(made, about);
      } else note(ctx, 'content-unsupported', kind);
    } catch (error) {
      if (endsImport(error)) throw error;
      note(ctx, 'item-skipped', attr(drawingProps(c), 'name') ?? (error instanceof Error ? error.message : kind));
    }
    if (!made) continue;
    remember(ctx, c, made);
    if (made.type !== 'group') ctx.budget.left--;
    else if (depth === 0) {
      const deep = levels(made);
      if (deep > LIMITS.groupDepth) { made.children = made.children.flatMap(k => (levels(k) >= LIMITS.groupDepth ? flattenElement(k).map(l => l.el) : [k])); }
      ctx.budget.left -= Math.max(0, count(made) - leaves(made));
    }
    out.push(made);
  }
  return out;
}

const levels = (el: SlideElement): number => (el.type === 'group' ? 1 + Math.max(0, ...el.children.map(levels)) : 0);
const leaves = (el: SlideElement): number => (el.type === 'group' ? el.children.reduce((n, c) => n + leaves(c), 0) : 1);

/** Title of a slide, used as its name. */
export function slideTitle(tree: Element | undefined): string {
  for (const sp of children(tree, 'sp')) {
    const type = attr(placeholderOf(sp), 'type');
    if (type === 'title' || type === 'ctrTitle') return children(child(sp, 'txBody'), 'p').map(p => [...p.getElementsByTagName('*')].filter(e => local(e) === 't').map(textOf).join('')).join(' ').trim();
  }
  return '';
}
