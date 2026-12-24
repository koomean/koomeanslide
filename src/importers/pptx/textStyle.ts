import { attr, bool, child, children, local, num } from './xml';
import { face, type FontFace } from './theme';

/** Character properties as written; a missing field is inherited. Element fields are read once the slide's colours are known. */
export interface RunProps {
  /** hundredths of a point */
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** thousandths of a percent; positive is superscript */
  baseline?: number;
  /** hundredths of a point */
  spacing?: number;
  caps?: 'none' | 'all' | 'small';
  fill?: Element;
  line?: Element;
  effects?: Element;
  highlight?: Element;
  latin?: FontFace;
  cs?: FontFace;
  link?: Element;
}

export interface TextProps extends RunProps {
  align?: string;
  marginLeft?: number;
  indent?: number;
  lineSpacing?: Element;
  before?: Element;
  after?: Element;
  bullet?: Element;
}

const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill']);

export function readRunProps(el: Element | undefined): RunProps {
  const out: RunProps = {};
  if (!el) return out;
  const set = <K extends keyof RunProps>(key: K, value: RunProps[K] | undefined) => { if (value !== undefined) out[key] = value; };
  set('size', num(el, 'sz'));
  set('bold', bool(el, 'b'));
  set('italic', bool(el, 'i'));
  const u = attr(el, 'u'), strike = attr(el, 'strike'), caps = attr(el, 'cap');
  if (u !== undefined) out.underline = u !== 'none';
  if (strike !== undefined) out.strike = strike !== 'noStrike';
  if (caps === 'all' || caps === 'small' || caps === 'none') out.caps = caps;
  set('baseline', num(el, 'baseline'));
  set('spacing', num(el, 'spc'));
  for (const c of children(el)) {
    const name = local(c);
    if (FILLS.has(name)) out.fill = c;
    else if (name === 'ln') out.line = c;
    else if (name === 'effectLst') out.effects = c;
    else if (name === 'highlight') out.highlight = c;
    else if (name === 'latin') set('latin', face(c));
    else if (name === 'cs') set('cs', face(c));
    else if (name === 'hlinkClick') out.link = c;
  }
  return out;
}

export function readParagraphProps(el: Element | undefined): TextProps {
  if (!el) return {};
  const out: TextProps = { ...readRunProps(child(el, 'defRPr')) };
  const align = attr(el, 'algn'), marL = num(el, 'marL'), indent = num(el, 'indent');
  if (align) out.align = align;
  if (marL !== undefined) out.marginLeft = marL;
  if (indent !== undefined) out.indent = indent;
  for (const c of children(el)) {
    const name = local(c);
    if (name === 'lnSpc') out.lineSpacing = c;
    else if (name === 'spcBef') out.before = c;
    else if (name === 'spcAft') out.after = c;
    else if (name === 'buNone' || name === 'buChar' || name === 'buAutoNum' || name === 'buBlip') out.bullet = c;
  }
  return out;
}

/** Later sources win, field by field. */
export const merge = <T extends TextProps>(...sources: (T | undefined)[]): T => Object.assign({}, ...sources) as T;

/** The nine levels of a list style, each including its defPPr. */
export function readListStyle(el: Element | null | undefined): TextProps[] {
  if (!el) return [];
  const base = readParagraphProps(child(el, 'defPPr'));
  return Array.from({ length: 9 }, (_, i) => merge(base, readParagraphProps(child(el, `lvl${i + 1}pPr`))));
}

export const mergeLevels = (lists: TextProps[][]): TextProps[] => Array.from({ length: 9 }, (_, i) => merge(...lists.map(l => l[i])));
