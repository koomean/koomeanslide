import type { Paragraph, Run, TextElement, TextStyle } from '../../model/types';
import { defaultTextStyle, makeTextElement } from '../../model/factory';
import { INDENT_EM } from '../../render/text/style';
import { isThai, matchFont, weightFromName, type FontMatch } from '../fonts';
import { cleanText, startsWithMark } from './thai';
import type { Chunk } from './walk';

/* Puts the glyph runs of a page back together: runs into lines, lines into blocks, blocks into paragraphs. */

/** Everything here is measured along the writing direction (u) and down from it (v), so turned text works the same. */
interface Piece { text: string; u0: number; u1: number; v: number; size: number; chunk: Chunk; style: TextStyle; baseline: TextStyle['baseline'] }
interface Line { pieces: Piece[]; u0: number; u1: number; v: number; size: number; bullet?: string; /** where the text after the bullet starts */ textAt: number }
interface Block { lines: Line[]; angle: number }

const BULLET = /^[•‣◦▪▫■□●○◆◇❖❑➢➤►▶✓✔✗∙·–—\-*\uF0B7\uF0A7\uF0D8\uF0FC\uF076\uF071\uF06C\uF06E\uF0A8]$/u;
const PRIVATE: Record<string, string> = { '\uF0B7': '•', '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓', '\uF076': '❖', '\uF071': '❑', '\uF06C': '●', '\uF06E': '■', '\uF0A8': '□' };

const round = (v: number, digits = 2) => { const k = 10 ** digits; return Math.round(v * k) / k; };

/** A horizontal edge on the page, such as a table border. Text above and below it does not belong together. */
export interface Rule { y: number; x0: number; x1: number }

export type FontNote = (from: string, to: string) => void;

export class TextLayout {
  private fonts = new Map<string, FontMatch>();
  private readonly note: FontNote;
  constructor(note: FontNote) { this.note = note; }

  private styleOf(c: Chunk): TextStyle {
    const { name, bold, italic, serif, mono } = c.font;
    const family = name.replace(/[,-].*$/, '').replace(/(PS)?MT$/, '') || (serif ? 'Times' : 'Arial');
    let match = this.fonts.get(family);
    if (!match) {
      match = matchFont(family, mono ? 0x30 : serif ? 0x10 : 0x20);
      this.fonts.set(family, match);
    }
    if (match.replaced) this.note(family.replace(/([a-z])([A-Z])/g, '$1 $2'), match.family);
    const weight = weightFromName(name) ?? 400;
    return defaultTextStyle({
      font: match.family, size: round(c.size * match.scale, 1), weight: bold ? Math.max(700, weight) : weight, italic, color: c.color,
    });
  }

  /** Text boxes for a page. Runs drawn twice for a bold look are kept once. */
  build(chunks: Chunk[], rules: Rule[] = []): { el: TextElement; op: number }[] {
    const byAngle = new Map<number, Chunk[]>(), seen = new Set<string>();
    for (const c of chunks) {
      const key = `${c.text}|${Math.round(c.at.x / (c.size * 0.12))}|${Math.round(c.at.y / (c.size * 0.12))}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const angle = Math.round(c.angle * 2) / 2 % 360, list = byAngle.get(angle);
      if (list) list.push(c); else byAngle.set(angle, [c]);
    }
    return [...byAngle].flatMap(([angle, list]) => blocksOf(linesOf(this.pieces(list, angle)), angle, angle ? [] : rules).map(b => this.element(b)))
      .sort((a, b) => a.op - b.op);
  }

  private pieces(chunks: Chunk[], angle: number): Piece[] {
    const r = (angle * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    return chunks.map(chunk => {
      const u = (p: Chunk['at']) => p.x * cos + p.y * sin;
      return { text: chunk.text, u0: u(chunk.at), u1: Math.max(u(chunk.at), u(chunk.end)), v: chunk.at.y * cos - chunk.at.x * sin, size: chunk.size, chunk, style: this.styleOf(chunk), baseline: 'normal' };
    });
  }

  private element(block: Block): { el: TextElement; op: number } {
    const { lines, angle } = block, first = lines[0];
    const size = first.size, u0 = Math.min(...lines.map(l => l.u0)), u1 = Math.max(...lines.map(l => l.u1));
    const pitches = lines.slice(1).map((l, i) => l.v - lines[i].v).sort((a, b) => a - b), pitch = pitches[pitches.length >> 1] ?? size * 1.2;
    const bulleted = lines.some(l => l.bullet), align = bulleted ? 'left' : alignOf(lines, size, u0, u1);
    const starts = [...new Set(lines.filter(l => l.bullet).map(l => Math.round(l.textAt / (size * 0.6))))].sort((a, b) => a - b);

    const paragraphs: { lines: Line[]; before: number }[] = [];
    lines.forEach((l, i) => {
      const prev = lines[i - 1], step = prev ? l.v - prev.v : 0;
      const joins = prev && !l.bullet && step < pitch * 1.25 && fills(prev, l, u1 - u0, align);
      if (joins) paragraphs[paragraphs.length - 1].lines.push(l);
      else paragraphs.push({ lines: [l], before: prev ? Math.max(0, step - pitch) : 0 });
    });

    const all = lines.flatMap(l => l.pieces), base = commonest(all);
    const drawn = base.size, lineHeight = round(Math.min(4, Math.max(0.7, pitch / drawn)), 3);
    const made = paragraphs.map((p): Paragraph => {
      const lead = p.lines[0];
      return {
        runs: runsOf(p.lines, base), align, lineHeight, spaceBefore: round(p.before), spaceAfter: 0,
        level: lead.bullet ? Math.min(8, Math.max(0, starts.indexOf(Math.round(lead.textAt / (size * 0.6))))) : 0,
        bullet: lead.bullet ? { type: 'char', char: PRIVATE[lead.bullet] ?? lead.bullet } : { type: 'none' },
      };
    });

    // One line never wraps, whatever the new font's width. Several lines get a little room for it.
    const single = lines.length === 1, slack = single ? 0 : size * 0.6;
    const from = bulleted ? Math.min(...lines.map(l => l.textAt)) - INDENT_EM * drawn : u0;
    const left = from - (align === 'right' ? slack : align === 'center' ? slack / 2 : 0), w = Math.max(size * 0.5, u1 - from + slack);
    // Lines sit in the middle of their line height, and a font's baseline is about a third of its size below that.
    const top = first.v - drawn * (lineHeight / 2 + 0.345), h = pitch * (lines.length - 1) + paragraphs.reduce((n, p) => n + p.before, 0) + lineHeight * drawn;
    const r = (angle * Math.PI) / 180, cu = left + w / 2, cv = top + h / 2;
    const cx = cu * Math.cos(r) - cv * Math.sin(r), cy = cu * Math.sin(r) + cv * Math.cos(r);
    const effects = all.every(p => p.chunk.hollow) ? { outline: { color: base.color, width: Math.max(0.5, size / 40), hollow: true } } : {};
    const el = makeTextElement({
      paragraphs: made, style: base, vAlign: 'top', padding: [0, 0, 0, 0], wrap: !single, fit: 'height', effects,
    }, cx - w / 2, cy - h / 2, w, h, { rotation: angle });
    el.name = made[0].runs.map(run => run.text).join('').slice(0, 40).trim() || 'Text';
    return { el, op: Math.min(...all.map(p => p.chunk.op)) };
  }
}

/* ------------------------------------------------------------------ lines */

function linesOf(pieces: Piece[]): Line[] {
  const rows: { v: number; size: number; pieces: Piece[] }[] = [];
  const mark = (p: Piece) => (BULLET.test(p.text.trim()) ? 1 : 0);
  for (const p of [...pieces].sort((a, b) => mark(a) - mark(b) || b.size - a.size)) {
    // Large text first, so raised and lowered small text finds the line it belongs to. Bullets come last: some programs draw them a little higher.
    const row = rows.find(r => Math.abs(p.v - r.v) < Math.max(r.size * (mark(p) ? 0.25 : 0.12), 1) || (p.size < r.size * 0.8 && Math.abs(p.v - r.v) < r.size * 0.5 && r.pieces.some(q => p.u0 - q.u1 < r.size * 0.3 && q.u0 - p.u1 < r.size * 0.3)));
    if (!row) { rows.push({ v: p.v, size: p.size, pieces: [p] }); continue; }
    if (p.size < row.size * 0.8 && Math.abs(p.v - row.v) > row.size * 0.12) p.baseline = p.v < row.v ? 'super' : 'sub';
    row.pieces.push(p);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    // A lone mark is drawn from the end of its letter, where the next letter begins as well.
    const key = (p: Piece) => p.u0 - (startsWithMark(p.text) ? p.size * 0.3 : 0);
    const sorted = row.pieces.sort((a, b) => key(a) - key(b));
    if (/[\u0590-\u08FF]/.test(sorted.map(p => p.text).join(''))) rightToLeft(sorted);
    let current: Piece[] = [], end = -Infinity;
    const flush = () => { if (current.length) lines.push(lineOf(current, row.v)); current = []; };
    for (const p of sorted) {
      const alone = current.length === 1 && BULLET.test(current[0].text.trim());
      if (current.length && p.u0 - end > row.size * (alone ? 3.2 : 1.3)) flush();
      current.push(p);
      end = Math.max(current.length > 1 ? end : -Infinity, p.u1);
    }
    flush();
  }
  return lines.sort((a, b) => a.v - b.v || a.u0 - b.u0);
}

/** Right-to-left text is drawn in the order it is seen; editing needs the order it is read. */
function rightToLeft(pieces: Piece[]): void {
  for (const p of pieces) if (/[\u0590-\u08FF]/.test(p.text)) p.text = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(p.text)].map(s => s.segment).reverse().join('');
}

function lineOf(pieces: Piece[], v: number): Line {
  const size = Math.max(...pieces.map(p => p.size)), line: Line = { pieces, u0: pieces[0].u0, u1: Math.max(...pieces.map(p => p.u1)), v, size, textAt: pieces[0].u0 };
  const head = pieces[0], mark = head.text.trim();
  if (BULLET.test(mark) && pieces.length > 1 && pieces[1].u0 - head.u1 > size * 0.15) {
    // A dash between words is not a bullet, so dashes need the wider gap of a list.
    if (/[–—\-*]/.test(mark) && pieces[1].u0 - head.u0 < size * 0.7) return line;
    return { ...line, bullet: mark, pieces: pieces.slice(1), textAt: pieces[1].u0 };
  }
  const inline = /^([•‣▪■●◆❖❑➢➤►✓✔\uF0B7\uF0A7\uF0D8\uF0FC])\s+(?=\S)/u.exec(head.text);
  if (inline) {
    const share = inline[0].length / head.text.length, at = head.u0 + (head.u1 - head.u0) * share;
    return { ...line, bullet: inline[1], textAt: at, pieces: [{ ...head, text: head.text.slice(inline[0].length), u0: at }, ...pieces.slice(1)] };
  }
  return line;
}

/* ----------------------------------------------------------------- blocks */

function blocksOf(lines: Line[], angle: number, rules: Rule[]): Block[] {
  const parted = (a: Line, b: Line) => rules.some(r => r.y > a.v && r.y < b.v && r.x0 < Math.min(a.u1, b.u1) && r.x1 > Math.max(a.u0, b.u0));
  const blocks: Block[] = [];
  for (const l of lines) {
    let best: Block | undefined, nearest = Infinity;
    for (const b of blocks) {
      const last = b.lines[b.lines.length - 1], step = l.v - last.v;
      if (step < last.size * 0.6 || step > Math.max(last.size, l.size) * 1.95) continue;
      const listed = !!b.lines[0].bullet && (!!l.bullet || Math.abs(l.u0 - last.textAt) < l.size);
      if (Math.max(last.size, l.size) / Math.min(last.size, l.size) > (listed ? 1.3 : 1.12)) continue;
      if (b.lines.length > 1 && step > (last.v - b.lines[b.lines.length - 2].v) * 1.7) continue;
      const near = (x: number, y: number) => Math.abs(x - y) < l.size * 0.45;
      const lined = near(l.u0, last.u0) || near(l.u0, last.textAt) || near(l.u0 + l.u1, last.u0 + last.u1) || near(l.u1, last.u1);
      const overlap = Math.min(l.u1, last.u1) - Math.max(l.u0, last.u0);
      if ((!lined && !listed) || overlap <= 0 || parted(last, l)) continue;
      if (step < nearest) { nearest = step; best = b; }
    }
    if (best) best.lines.push(l); else blocks.push({ lines: [l], angle });
  }
  return blocks;
}

function alignOf(lines: Line[], size: number, u0: number, u1: number): Paragraph['align'] {
  if (lines.length < 2) return 'left';
  const same = (value: (l: Line) => number) => { const all = lines.map(value); return Math.max(...all) - Math.min(...all) < size * 0.45; };
  if (same(l => l.u0)) return lines.length > 3 && lines.slice(0, -1).every(l => u1 - l.u1 < size * 0.1) && u1 - u0 > size * 12 ? 'justify' : 'left';
  if (same(l => l.u0 + l.u1)) return 'center';
  return same(l => l.u1) ? 'right' : 'left';
}

/** True when the next line's first word would not have fitted on this one, so the break came from wrapping. */
function fills(prev: Line, next: Line, width: number, align: Paragraph['align']): boolean {
  // Columns of short words are lists or labels, not wrapped text.
  if (width < next.size * 5) return false;
  const text = next.pieces.map(p => p.text).join(' ').trim(), word = [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)][0]?.segment ?? '';
  const whole = Math.max(1, text.length), wordWidth = ((next.u1 - next.textAt) * Math.max(1, /\s/.test(text) && !isThai(word) ? (text.split(' ')[0] ?? '').length : word.length)) / whole;
  const used = align === 'left' && prev.bullet ? prev.u1 - prev.u0 : prev.u1 - Math.min(prev.u0, prev.textAt);
  return used + wordWidth + next.size * 0.2 > width;
}

/* ------------------------------------------------------------------- runs */

function commonest(pieces: Piece[]): TextStyle {
  const score = new Map<string, { style: TextStyle; n: number }>();
  for (const p of pieces) {
    if (p.baseline !== 'normal') continue;
    const key = JSON.stringify(p.style), hit = score.get(key);
    if (hit) hit.n += p.text.length; else score.set(key, { style: p.style, n: p.text.length });
  }
  const best = [...score.values()].reduce<{ style: TextStyle; n: number } | undefined>((a, b) => (!a || b.n > a.n ? b : a), undefined);
  return { ...(best ?? { style: pieces[0].style }).style };
}

const FIELDS = ['font', 'size', 'weight', 'italic', 'color'] as const;

function runsOf(lines: Line[], base: TextStyle): Run[] {
  const parts: { text: string; style: Partial<TextStyle> }[] = [];
  let prev: Piece | undefined;
  lines.forEach((line, i) => line.pieces.forEach((p, k) => {
    const style: Record<string, unknown> = {};
    for (const f of FIELDS) if (p.style[f] !== base[f] && !(p.baseline !== 'normal' && f === 'size')) style[f] = p.style[f];
    if (p.baseline !== 'normal') style.baseline = p.baseline;
    let joint = '';
    const before = prev?.text ?? '', touching = /\s$/.test(before) || /^\s/.test(p.text) || startsWithMark(p.text);
    if (prev && !touching) {
      if (k > 0) joint = p.u0 - prev.u1 > Math.min(p.size, prev.size) * (isThai(before.slice(-1)) && isThai(p.text[0]) ? 0.24 : 0.16) ? ' ' : '';
      // Wrapped lines are joined by a space, except in Thai, which has none between words, and after a hyphen.
      else if (i > 0) joint = (isThai(before.slice(-1)) && isThai(p.text[0])) || /\p{L}-$/u.test(before) ? '' : ' ';
    }
    const last = parts[parts.length - 1];
    if (last && (JSON.stringify(last.style) === JSON.stringify(style))) last.text += joint + p.text;
    else { if (last) last.text += joint; parts.push({ text: p.text, style }); }
    prev = p;
  }));
  // A mark at the start of a run belongs to the letter that ends the run before it.
  for (let i = parts.length - 1; i > 0; i--) {
    const lead = /^[\p{M}\u0E31\u0E33-\u0E3A\u0E47-\u0E4E]+/u.exec(parts[i].text);
    if (lead) { parts[i - 1].text += lead[0]; parts[i].text = parts[i].text.slice(lead[0].length); }
  }
  const runs = parts.map(({ text, style }): Run => ({ text: cleanText(text).replace(/ {2,}/g, ' '), ...(Object.keys(style).length ? { style } : {}) })).filter(r => r.text);
  if (!runs.length) return [{ text: '' }];
  runs[0].text = runs[0].text.trimStart();
  runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  return runs;
}
