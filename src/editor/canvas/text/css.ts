/** CSS that puts HTML text exactly over the drawn text. The numbers come from render/text, which does the same sums for SVG. */
import type { Paragraph, TextBody, TextStyle, Theme } from '../../../model/types';
import { paintColor, resolveColor } from '../../../model/color';
import { fontStack } from '../../../fonts';
import { INDENT_EM, SCRIPT } from '../../../render/text/layout';
import { advance, bulletLabels, indentEm, resolveStyle } from '../../../render/text/style';
import type { RunStyle } from './schema';

export interface TextLook {
  body: Pick<TextBody, 'style' | 'effects'>;
  theme: Theme;
  /** Text shown flat on a panel: every size becomes this many px on average, and colours give way to the panel's ink. */
  flat?: number;
}

const px = (v: number) => `${Math.round(v * 1000) / 1000}px`;
const sizeOf = (look: TextLook, s: TextStyle) => (look.flat ? Math.max(12, Math.min(44, (s.size / look.body.style.size) * look.flat)) : s.size);

/** Styles of the span around a run, and of a second span inside it for super and subscript. */
export function runCss(over: RunStyle, look: TextLook): { outer: string; inner: string | null } {
  const { theme, flat, body: { effects } } = look, s: TextStyle = { ...look.body.style, ...over };
  const lines = [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ');
  const fill = effects.fill && effects.fill.type !== 'none' && effects.fill.type !== 'image' ? paintColor(theme, effects.fill) : effects.neon ? resolveColor(theme, effects.neon.color) : null;
  const color = flat ? 'var(--ink)' : fill ?? resolveColor(theme, s.color), highlight = s.highlight && resolveColor(theme, s.highlight, 'transparent');
  const outer = [
    `font-family:${fontStack(s.font, theme)}`, `font-size:${px(sizeOf(look, s))}`, `font-weight:${s.weight}`, `font-style:${s.italic ? 'italic' : 'normal'}`,
    `color:${color}`, 'line-height:var(--lh)', `letter-spacing:${s.letterSpacing}em`, `text-decoration:${lines || 'none'}`,
  ];
  if (highlight && !flat) outer.push(`background-color:${highlight}`);
  if (s.baseline === 'normal') return { outer: outer.join(';'), inner: null };
  const shift = (s.baseline === 'super' ? SCRIPT.superShift : SCRIPT.subShift) / SCRIPT.size;
  return { outer: outer.join(';'), inner: `font-size:${SCRIPT.size}em;line-height:0;position:relative;top:${shift.toFixed(4)}em;letter-spacing:${s.letterSpacing}em` };
}

/** Effects of the whole text that plain CSS can show while typing. */
export function effectCss(look: TextLook): React.CSSProperties {
  const { effects } = look.body, { theme } = look, out: React.CSSProperties = {};
  if (look.flat) return out;
  if (effects.outline) {
    const { width, color, hollow } = effects.outline;
    out.WebkitTextStroke = `${hollow ? Math.max(width, 1) : width * 2}px ${resolveColor(theme, color)}`;
    out.paintOrder = 'stroke fill';
    if (hollow) out.WebkitTextFillColor = 'transparent';
  }
  if (effects.shadow) out.textShadow = `${effects.shadow.dx}px ${effects.shadow.dy}px ${effects.shadow.blur}px ${resolveColor(theme, effects.shadow.color)}`;
  return out;
}

const blank = (p: Paragraph) => p.runs.every(r => !r.text);

export interface ParaLook { style: string; bullet?: string; faint?: boolean }

/** Attributes for every paragraph: spacing, indent, bullet, and the font of its smallest run, which must not push lines apart. */
export function paragraphLooks(paragraphs: Paragraph[], look: TextLook): ParaLook[] {
  const { body, theme } = look, full = { ...body, paragraphs } as TextBody, labels = bulletLabels(paragraphs);
  return paragraphs.map((p, i) => {
    const styles = p.runs.map(r => ({ ...body.style, ...r.style })), least = styles.reduce((a, b) => (b.size < a.size ? b : a), styles[0] ?? body.style);
    const first = sizeOf(look, styles[0] ?? body.style), k = first / Math.max(0.1, (styles[0] ?? body.style).size), indent = indentEm(p) * first;
    const css = [
      `--lh:${p.lineHeight}`, 'line-height:var(--lh)', `text-align:${p.align}`, `padding:${px(p.spaceBefore * k)} 0 ${px(p.spaceAfter * k)} ${px(indent)}`,
      `font-family:${fontStack(least.font, theme)}`, `font-size:${px(sizeOf(look, least))}`, `font-weight:${least.weight}`,
      `caret-color:${look.flat ? 'var(--ink)' : resolveColor(theme, styles[0]?.color ?? body.style.color)}`,
    ];
    let label = labels[i];
    const faint = label === null && blank(p) && p.bullet.type !== 'none';
    // An empty item shows a pale bullet, so it is clear that a list goes on.
    if (faint) label = bulletLabels([...paragraphs.slice(0, i), { ...p, runs: [{ text: 'x' }] }])[i];
    if (!label) return { style: css.join(';') };
    const s = resolveStyle(full, p.runs[0]?.style, theme, k), hang = Math.max(INDENT_EM * first, advance(label, [...label].length, s) + 0.35 * first);
    css.push(`--hang:${px(hang)}`, `--b-size:${px(first)}`, `--b-font:${s.family}`, `--b-weight:${s.weight}`, `--b-color:${look.flat ? 'var(--ink)' : s.color}`, `--b-style:${s.italic ? 'italic' : 'normal'}`);
    return { style: css.join(';'), bullet: label, faint };
  });
}
