import type { Paragraph, TextBody } from '../../model/types';

/** Everything here is about characters only: no fonts, sizes or theme. Results are cached per paragraph object. */

const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' });
const words = new Intl.Segmenter('th', { granularity: 'word' });

/** Splits text into grapheme clusters, so a Thai consonant keeps its vowels and tone marks. */
export function clustersOf(text: string): string[] {
  // Plain ASCII never combines, apart from CR LF, which the model does not contain.
  if (/^[\x20-\x7e]*$/.test(text)) return text.split('');
  return Array.from(graphemes.segment(text), s => s.segment);
}

export const TEXT = 0, SPACE = 1, SOFT_BREAK = 2;
/** Why a line may break before a cluster: not at all, between words, or only inside a word such as after a hyphen. */
export const NO_BREAK = 0, WORD_BREAK = 1, INNER_BREAK = 2;

export interface ParaText {
  clusters: string[];
  /** index of the run each cluster is styled by */
  run: number[];
  kind: Uint8Array;
  /** break[i]: may a line break before cluster i */
  breaks: Uint8Array;
}

const SPACES = /^[ \t\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]+$/;
const GLUE = '\u00a0\u2007\u202f\u2060\ufeff';
// Scripts written without spaces, where the dictionary decides. Digits are left out: they stay with their neighbour.
const COMPLEX = /[\u0e01-\u0e3a\u0e40-\u0e4e\u0e81-\u0eae\u0eb0-\u0ecd\u0edc-\u0edf\u1000-\u103f\u1050-\u108f\u1780-\u17d3]/;
const IDEOGRAPH = /[\u2e80-\u2fdf\u3005-\u3007\u3021-\u3029\u3040-\u30ff\u3100-\u31ff\u3400-\u4dbf\u4e00-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff]|\p{Extended_Pictographic}|\p{RI}/u;
// May not start a line.
const CLOSING = /^[!%),.:;?\]}¢°·»‐–’”‥…‰′″℃、。々〉》」』】〕〗〜ゝゞヽヾ・，．：；？！）］｝～\u0e46\u0e5a\u0e5b]/;
// May not end a line.
const OPENING = /[([{«‘“〈《「『【〔〖（［｛$£¥฿€]$/;
const LETTER = /^[\p{L}\p{M}]/u, ALNUM = /[A-Za-z0-9]$/;

/** Where Chrome and Safari allow a line to break, so text does not re-wrap when the HTML editor opens over it. */
function breakBetween(clusters: string[], i: number, atWord: boolean): number {
  const prev = clusters[i - 1], next = clusters[i];
  if (SPACES.test(next)) return NO_BREAK;
  if (SPACES.test(prev) || prev.endsWith('\u200b')) return WORD_BREAK;
  if (GLUE.includes(prev[prev.length - 1]) || GLUE.includes(next[0])) return NO_BREAK;
  if ((prev === ')' && next === '(') || (/[、。〉》」』】，．！？）］]$/.test(prev) && /^[〈《「『【（［]/.test(next))) return INNER_BREAK;
  if (CLOSING.test(next) || OPENING.test(prev)) return NO_BREAK;
  if (COMPLEX.test(prev) && COMPLEX.test(next)) return atWord ? WORD_BREAK : NO_BREAK;
  if (IDEOGRAPH.test(prev) || IDEOGRAPH.test(next)) return WORD_BREAK;
  if (prev === '-' || prev === '‐') return LETTER.test(next) || (/^\d/.test(next) && i > 1 && ALNUM.test(clusters[i - 2])) ? INNER_BREAK : NO_BREAK;
  if (prev === '–' || prev === '—' || next === '—') return INNER_BREAK;
  if (prev === '?' || prev === '…') return LETTER.test(next) ? INNER_BREAK : NO_BREAK;
  if (prev === '/') return LETTER.test(next) && next > '\u007f' ? INNER_BREAK : NO_BREAK;
  return NO_BREAK;
}

const paraCache = new WeakMap<Paragraph, ParaText>();

export function analyse(p: Paragraph): ParaText {
  const hit = paraCache.get(p);
  if (hit) return hit;
  const text = p.runs.map(r => r.text).join('');
  const ends: number[] = [];
  let at = 0;
  for (const r of p.runs) ends.push(at += r.text.length);
  const raw: string[] = [];
  // A soft break always stands alone, even next to a combining mark.
  text.split(/(\v)/).forEach(part => { if (part === '\v') raw.push(part); else if (part) for (const cluster of clustersOf(part)) raw.push(cluster); });
  const wordStarts = new Set<number>();
  if (COMPLEX.test(text)) for (const s of words.segment(text)) wordStarts.add(s.index);

  const n = raw.length;
  const out: ParaText = { clusters: raw, run: new Array<number>(n), kind: new Uint8Array(n), breaks: new Uint8Array(n) };
  let offset = 0, run = 0;
  for (let i = 0; i < n; i++) {
    while (run < ends.length - 1 && offset >= ends[run]) run++;
    out.run[i] = run;
    out.kind[i] = raw[i] === '\v' ? SOFT_BREAK : SPACES.test(raw[i]) ? SPACE : TEXT;
    if (i && out.kind[i] !== SOFT_BREAK && out.kind[i - 1] !== SOFT_BREAK) out.breaks[i] = breakBetween(raw, i, wordStarts.has(offset));
    offset += raw[i].length;
  }
  paraCache.set(p, out);
  return out;
}

/* ------------------------------------------------- parts for text animation */

export type PartBy = 'paragraph' | 'word' | 'letter';
export interface PartMap { /** part of each cluster, counted through the whole body; -1 for soft breaks and blank paragraphs */ of: number[]; count: number }

const partCache = new WeakMap<TextBody, Partial<Record<PartBy, PartMap>>>();

/** Which part each cluster belongs to. Spaces go with the part before them, so underlines and highlights stay whole. */
export function partMap(body: TextBody, by: PartBy): PartMap {
  let entry = partCache.get(body);
  if (!entry) partCache.set(body, entry = {});
  const hit = entry[by];
  if (hit) return hit;
  const of: number[] = [];
  let count = 0;
  for (const p of body.paragraphs) {
    const { clusters, kind, breaks } = analyse(p);
    const base = of.length, first = count;
    let open = false;
    for (let i = 0; i < clusters.length; i++) {
      if (kind[i] === SOFT_BREAK) { of.push(-1); if (by !== 'paragraph') open = false; continue; }
      if (kind[i] === SPACE) { of.push(open || count > first ? count - 1 : -1); if (by === 'word') open = false; continue; }
      if (!open || by === 'letter' || (by === 'word' && breaks[i] === WORD_BREAK)) { count++; open = true; }
      of.push(count - 1);
    }
    // Leading spaces join the first part of their paragraph.
    if (count > first) for (let i = base; i < of.length && of[i] === -1; i++) of[i] = first;
  }
  return entry[by] = { of, count };
}
