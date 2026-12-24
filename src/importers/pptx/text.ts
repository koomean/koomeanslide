import type { Bullet, Color, Paint, Paragraph, Run, TextBody, TextCurve, TextEffects, TextStyle } from '../../model/types';
import { defaultTextStyle } from '../../model/factory';
import { capText, LIMITS } from '../../model/validate';
import { isThai, weightFromName } from '../fonts';
import { note, ptPx, px, type Ctx } from './context';
import { paintToColor, readEffects, readFill, readLine } from './fill';
import { matchFace, type FontFace, type FontSet } from './theme';
import { merge, mergeLevels, readListStyle, readParagraphProps, readRunProps, type RunProps, type TextProps } from './textStyle';
import { attr, child, children, local, num, textOf } from './xml';

/** Height of a single-spaced line, as a multiple of the font size, in most PowerPoint fonts. */
const SINGLE = 1.2;
const DEFAULT_SIZE = 1800;

export interface TextSource {
  /** p:txBody, a:txBody or dsp:txBody */
  body: Element;
  /** Text properties of the box from the farthest source to the nearest: master, layout, then the shape itself. */
  boxes: Element[];
  /** List styles in the same order, before the shape's own. */
  styles: TextProps[][];
  /** Text colour given by the shape's theme style. */
  color?: Color;
  /** Font given by the shape's theme style: 'major' or 'minor'. */
  font?: string;
  bold?: boolean;
}

export interface TextResult {
  text: TextBody;
  empty: boolean;
  /** the link all of the text shares */
  link?: Element;
  /** 90 or 270 when the text runs along the side of its box */
  turned: 0 | 90 | 270;
}

/* ---------------------------------------------------------------- fonts */

interface Family { family: string; scale: number; leading: number; weight?: number }

function themeFont(ctx: Ctx, ref: string): { set: FontSet; key: '@heading' | '@body' } | undefined {
  if (!ref.startsWith('+')) return undefined;
  return ref.startsWith('+mj') ? { set: ctx.theme.major, key: '@heading' } : { set: ctx.theme.minor, key: '@body' };
}

function match(ctx: Ctx, f: FontFace, key?: '@heading' | '@body'): Family {
  const m = matchFace(f);
  if (m.replaced) note(ctx, 'font-replaced', `${f.name} → ${m.family}`);
  // The theme name keeps text in step when the deck's fonts are changed later.
  const shared = key && ctx.job.theme.fonts[key === '@heading' ? 'heading' : 'body'] === m.family;
  return { family: shared ? key : m.family, scale: m.scale, leading: m.leading, weight: weightFromName(f.name) };
}

function latinFont(ctx: Ctx, props: RunProps): Family {
  const wanted = props.latin ?? { name: '+mn-lt' };
  const ref = themeFont(ctx, wanted.name);
  if (!ref) return match(ctx, wanted);
  return ref.set.latin ? match(ctx, ref.set.latin, ref.key) : { family: ref.key, scale: 1, leading: 1 };
}

/** PowerPoint draws Thai with the complex-script font, which is often not the one shown for Latin text. */
function thaiFont(ctx: Ctx, props: RunProps, latin: Family): Family {
  if (props.cs && !props.cs.name.startsWith('+')) return match(ctx, props.cs);
  if (props.latin && !props.latin.name.startsWith('+')) return latin;
  const ref = themeFont(ctx, props.cs?.name ?? props.latin?.name ?? '+mn-cs')!;
  const f = ref.set.cs ?? ref.set.thai;
  return f ? match(ctx, f, ref.key) : latin;
}

/** Splits text where the script changes, so each part gets its own font. Spaces and marks stay with what precedes them. */
export function splitByScript(text: string): { text: string; thai: boolean }[] {
  const out: { text: string; thai: boolean }[] = [];
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    const last = out[out.length - 1];
    const neutral = !/[\p{L}\p{N}]/u.test(segment);
    const thai = isThai(segment);
    if (last && ((neutral && !thai) || last.thai === thai)) last.text += segment;
    else out.push({ text: segment, thai });
  }
  // Leading punctuation belongs with the word after it.
  if (out.length > 1 && !/[\p{L}\p{N}]/u.test(out[0].text)) { out[1].text = out[0].text + out[1].text; out.shift(); }
  return out;
}

/* ----------------------------------------------------------------- runs */

interface Styled { text: string; style: TextStyle; props: RunProps; leading: number }

async function styleRun(ctx: Ctx, text: string, props: RunProps, fallback: Color | undefined): Promise<Styled[]> {
  const hundredths = Math.min(400_000, Math.max(100, props.size ?? DEFAULT_SIZE));
  let color: Color = fallback ?? '@text';
  if (props.fill && local(props.fill) !== 'noFill') color = paintToColor(await readFill(ctx, props.fill)) ?? color;
  // Hyperlinks take the theme's link colour unless the run has its own.
  if (props.link && !props.fill) color = ctx.colors.slot('hlink') ?? color;
  const latin = latinFont(ctx, props);
  const parts = isThai(text) ? splitByScript(text) : [{ text, thai: false }];
  return parts.map(part => {
    const font = part.thai ? thaiFont(ctx, props, latin) : latin;
    const weight = props.bold ? Math.max(700, font.weight ?? 0) : font.weight ?? 400;
    const style = defaultTextStyle({
      font: font.family, size: round(ptPx(ctx, hundredths) * font.scale), weight, italic: !!props.italic,
      underline: props.underline ?? !!props.link, strike: !!props.strike, color,
      letterSpacing: props.spacing ? round(props.spacing / hundredths / font.scale, 4) : 0,
      baseline: !props.baseline ? 'normal' : props.baseline > 0 ? 'super' : 'sub',
    });
    if (props.highlight) { const h = ctx.colors.within(props.highlight); if (h) style.highlight = ctx.colors.literal(h); }
    const shown = props.caps && props.caps !== 'none' ? part.text.toLocaleUpperCase() : part.text;
    return { text: shown, style, props, leading: font.leading / font.scale };
  });
}

const round = (v: number, digits = 2) => { const k = 10 ** digits; return Math.round(v * k) / k; };

function fieldText(ctx: Ctx, field: Element): string {
  if (attr(field, 'type') === 'slidenum') return String(ctx.slide);
  return textOf(child(field, 't'));
}

/* ----------------------------------------------------------- paragraphs */

const ALIGN: Record<string, Paragraph['align']> = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify', thaiDist: 'justify', justLow: 'justify' };

function autoNumber(type: string): Bullet {
  const paren = /Paren/.test(type);
  if (/^alphaLc/.test(type)) return { type: 'number', format: 'a.' };
  if (/^alphaUc/.test(type)) return { type: 'number', format: 'A.' };
  if (/^romanLc/.test(type)) return { type: 'number', format: 'i.' };
  if (/^romanUc/.test(type)) return { type: 'number', format: 'I.' };
  return { type: 'number', format: paren ? '1)' : '1.' };
}

/** Symbol fonts put bullets at private code points; these are the ones PowerPoint offers. */
const SYMBOLS: Record<string, string> = {
  '§': '▪', 'ü': '✓', 'Ø': '➢', 'q': '❑', 'v': '❖', 'l': '●', 'n': '■', 'u': '◆', '·': '•', 'à': '→', 'è': '➔', 'o': '○',
};

function bulletOf(ctx: Ctx, props: TextProps): Bullet {
  const el = props.bullet;
  if (!el || local(el) === 'buNone') return { type: 'none' };
  if (local(el) === 'buAutoNum') return autoNumber(attr(el, 'type') ?? '');
  if (local(el) === 'buBlip') { note(ctx, 'bullet-picture'); return { type: 'char', char: '•' }; }
  const raw = attr(el, 'char') || '•';
  const code = raw.codePointAt(0)!;
  const font = attr(child(el.parentElement, 'buFont'), 'typeface') ?? '';
  const plain = code >= 0xf020 && code <= 0xf0ff ? String.fromCodePoint(code - 0xf000) : raw;
  if (plain === 'o') return { type: 'char', char: '○' };
  const symbolic = plain !== raw || /wingdings|symbol|webdings/i.test(font) || /[§üØ·àè]/.test(plain);
  return { type: 'char', char: symbolic ? SYMBOLS[plain] ?? (/[!-~]/.test(plain) ? '•' : plain) : plain };
}

/** Spacing in px. Percentages count lines of the paragraph's font size. */
function spacing(ctx: Ctx, el: Element | undefined, size: number): number {
  const pts = num(child(el, 'spcPts'), 'val'), pct = num(child(el, 'spcPct'), 'val');
  if (pts !== undefined) return round(ptPx(ctx, pts));
  return pct !== undefined ? round((pct / 100_000) * size * SINGLE) : 0;
}

async function readParagraph(ctx: Ctx, p: Element, levels: TextProps[], source: TextSource): Promise<{ paragraph: Paragraph; runs: Styled[] }> {
  const pPr = child(p, 'pPr');
  const level = Math.min(8, Math.max(0, Math.round(num(pPr, 'lvl') ?? 0)));
  const props = merge(levels[level], readParagraphProps(pPr));
  const runs: Styled[] = [];
  for (const c of children(p)) {
    const kind = local(c);
    if (kind !== 'r' && kind !== 'br' && kind !== 'fld') continue;
    const text = kind === 'br' ? '\v' : (kind === 'fld' ? fieldText(ctx, c) : textOf(child(c, 't'))).replace(/_x000B_/g, '\v').replace(/\r\n?|\n/g, '\v');
    if (!text) continue;
    if (kind === 'br' && runs.length) { runs[runs.length - 1].text += text; continue; }
    // A colour from the shape's style loses to any colour the text itself names.
    const own = merge<TextProps>(props, readRunProps(child(c, 'rPr')));
    runs.push(...await styleRun(ctx, text, own, source.color));
  }
  if (!runs.length) runs.push(...await styleRun(ctx, '', merge<TextProps>(props, readRunProps(child(p, 'endParaRPr'))), source.color));

  const nominal = Math.max(...runs.map(r => ptPx(ctx, r.props.size ?? DEFAULT_SIZE)));
  const drawn = Math.max(...runs.map(r => r.style.size));
  const pct = num(child(props.lineSpacing, 'spcPct'), 'val'), pts = num(child(props.lineSpacing, 'spcPts'), 'val');
  // Replaced fonts can be drawn at another size, and the lines should stay as far apart as they were.
  const lead = Math.max(1, ...runs.map(r => (r.style.size === drawn ? r.leading : 1)));
  const lineHeight = pts !== undefined ? ptPx(ctx, pts) / drawn : ((pct ?? 100_000) / 100_000) * SINGLE * lead;
  return {
    runs,
    paragraph: {
      runs: [], align: ALIGN[props.align ?? 'l'] ?? 'left', lineHeight: round(Math.min(50, Math.max(0.1, lineHeight)), 3),
      spaceBefore: spacing(ctx, props.before, nominal), spaceAfter: spacing(ctx, props.after, nominal), level, bullet: bulletOf(ctx, props),
    },
  };
}

/* ------------------------------------------------------------ whole body */

const STYLE_KEYS = ['font', 'size', 'weight', 'italic', 'underline', 'strike', 'color', 'letterSpacing', 'baseline', 'highlight'] as const;

const sameStyle = (a: TextStyle, b: TextStyle) => STYLE_KEYS.every(k => a[k] === b[k]);

function difference(style: TextStyle, base: TextStyle): Partial<TextStyle> | undefined {
  const out: Record<string, unknown> = {};
  for (const k of STYLE_KEYS) if (style[k] !== base[k] && style[k] !== undefined) out[k] = style[k];
  return Object.keys(out).length ? (out as Partial<TextStyle>) : undefined;
}

/** The style most of the text has becomes the body's own; runs store only what differs. */
function commonStyle(runs: Styled[]): TextStyle {
  const groups: { style: TextStyle; length: number }[] = [];
  for (const r of runs) {
    const g = groups.find(x => sameStyle(x.style, r.style));
    if (g) g.length += r.text.length; else groups.push({ style: r.style, length: r.text.length });
  }
  return { ...groups.reduce((a, b) => (b.length > a.length ? b : a)).style };
}

const WARPS: Record<string, TextCurve> = {
  textArchUp: { type: 'arc', amount: 50 }, textArchUpPour: { type: 'arc', amount: 50 },
  textArchDown: { type: 'arc', amount: -50 }, textArchDownPour: { type: 'arc', amount: -50 },
  textCircle: { type: 'arc', amount: 100 }, textCirclePour: { type: 'arc', amount: 100 }, textButton: { type: 'arc', amount: 40 },
  textCurveUp: { type: 'arc', amount: 20 }, textCurveDown: { type: 'arc', amount: -20 }, textCanUp: { type: 'arc', amount: 15 }, textCanDown: { type: 'arc', amount: -15 },
  textWave1: { type: 'wave', amplitude: 0.35, cycles: 1 }, textWave2: { type: 'wave', amplitude: -0.35, cycles: 1 },
  textDoubleWave1: { type: 'wave', amplitude: 0.25, cycles: 2 }, textWave4: { type: 'wave', amplitude: 0.25, cycles: 2 },
  textSlantUp: { type: 'rise', angle: -14 }, textSlantDown: { type: 'rise', angle: 14 },
  textCascadeUp: { type: 'rise', angle: -14 }, textCascadeDown: { type: 'rise', angle: 14 },
};

async function textEffects(ctx: Ctx, runs: Styled[]): Promise<TextEffects> {
  const out: TextEffects = {};
  const lead = runs.find(r => r.text.trim());
  if (!lead) return out;
  const { fill, line, effects } = lead.props;
  if (fill && (local(fill) === 'gradFill' || local(fill) === 'blipFill')) {
    const paint: Paint = await readFill(ctx, fill);
    if (paint.type !== 'none' && runs.every(r => r.props.fill === fill || !r.text.trim() || local(r.props.fill ?? fill) === local(fill))) out.fill = paint;
  }
  const stroke = await readLine(ctx, line);
  const color = stroke && paintToColor(stroke.paint);
  if (stroke && color) out.outline = { color, width: round(stroke.width), hollow: !!fill && local(fill) === 'noFill' };
  const found = readEffects(ctx, effects);
  if (found.glow) out.neon = { color: found.glow.color, intensity: Math.min(1, Math.max(0.15, found.glow.size / Math.max(8, lead.style.size * 0.6))) };
  if (found.shadow && (found.shadow.dx || found.shadow.dy || !found.glow)) {
    const { dx, dy, blur, color: tone } = found.shadow;
    out.shadow = { dx, dy, blur, color: tone };
  }
  return out;
}

/** Attributes of the box, nearest source first. */
function boxReader(sources: Element[]) {
  const near = [...sources].reverse();
  return {
    text: (name: string) => near.map(b => attr(b, name)).find(v => v !== undefined),
    number: (name: string) => near.map(b => num(b, name)).find(v => v !== undefined),
    element: (...names: string[]) => { for (const b of near) for (const c of children(b)) if (names.includes(local(c))) return c; return undefined; },
  };
}

export async function readText(ctx: Ctx, source: TextSource): Promise<TextResult> {
  const own = child(source.body, 'bodyPr');
  const box = boxReader(own ? [...source.boxes, own] : source.boxes);
  // A theme style on the shape replaces the general text colour and font, and loses to whatever the shape itself says.
  const given: TextProps = {};
  if (source.bold) given.bold = true;
  if (source.font === 'major' || source.font === 'minor') given.latin = { name: source.font === 'major' ? '+mj-lt' : '+mn-lt' };
  const general = [ctx.job.defaults, ...source.styles];
  const levels = mergeLevels([
    ...(source.color ? general.map(list => list.map(({ fill: _, ...rest }) => rest)) : general), Array<TextProps>(9).fill(given), readListStyle(child(source.body, 'lstStyle')),
  ]);

  const paragraphs = [];
  for (const p of children(source.body, 'p').slice(0, LIMITS.paragraphs)) paragraphs.push(await readParagraph(ctx, p, levels, source));
  const all = paragraphs.flatMap(p => p.runs);
  const base = all.length ? commonStyle(all) : defaultTextStyle();
  // PowerPoint ignores the space above the first paragraph.
  if (paragraphs[0]) paragraphs[0].paragraph.spaceBefore = 0;
  for (const { paragraph, runs } of paragraphs) {
    const merged: { text: string; style: TextStyle }[] = [];
    for (const r of runs) {
      const last = merged[merged.length - 1];
      if (last && sameStyle(last.style, r.style)) last.text += r.text; else merged.push({ text: r.text, style: r.style });
    }
    paragraph.runs = merged.slice(0, LIMITS.runs).map(({ text, style }): Run => {
      const d = difference(style, base), kept = capText(text, LIMITS.runText);
      return d ? { text: kept, style: d } : { text: kept };
    });
  }

  const inset = (name: string, fallback: number) => round(px(ctx, box.number(name) ?? fallback));
  const fitting = box.element('normAutofit', 'spAutoFit', 'noAutofit');
  const wrap = box.text('wrap') !== 'none';
  const anchor = box.text('anchor');
  const direction = box.text('vert') ?? 'horz';
  const turned = direction === 'vert270' ? 270 : direction === 'horz' ? 0 : 90;
  if ((box.number('numCol') ?? 1) > 1) note(ctx, 'text-columns');
  if (box.number('rot')) note(ctx, 'shape-simplified');

  const text: TextBody = {
    paragraphs: paragraphs.length ? paragraphs.map(p => p.paragraph) : [{ runs: [{ text: '' }], align: 'left', lineHeight: SINGLE, spaceBefore: 0, spaceAfter: 0, level: 0, bullet: { type: 'none' } }],
    style: base, vAlign: anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top',
    padding: [inset('tIns', 45720), inset('rIns', 91440), inset('bIns', 45720), inset('lIns', 91440)],
    wrap, fit: local(fitting ?? source.body) === 'normAutofit' ? 'shrink' : local(fitting ?? source.body) === 'spAutoFit' ? 'height' : 'none',
    effects: await textEffects(ctx, all),
  };
  if (box.text('anchorCtr') === '1' && !wrap) for (const p of text.paragraphs) if (p.align === 'left') p.align = 'center';

  const warp = attr(box.element('prstTxWarp'), 'prst');
  if (warp && warp !== 'textNoShape') {
    if (WARPS[warp]) { text.curve = WARPS[warp]; text.fit = 'none'; }
    else text.fit = 'stretch';
    if (warp !== 'textPlain') note(ctx, 'text-warp', warp);
  }

  const written = all.filter(r => r.text.trim());
  const linked = written.filter(r => r.props.link);
  const target = linked[0]?.props.link;
  if (linked.length && (linked.length < written.length || linked.some(r => attr(r.props.link, 'r:id') !== attr(target, 'r:id')))) note(ctx, 'text-link');
  return { text, empty: !written.length, link: target, turned };
}

/** Plain text of a body, one line per paragraph. */
export function plainText(body: Element | undefined): string {
  return children(body, 'p').map(p => children(p).map(c => (local(c) === 'br' ? '\n' : local(c) === 'r' || local(c) === 'fld' ? textOf(child(c, 't')) : '')).join('')).join('\n').trim();
}
