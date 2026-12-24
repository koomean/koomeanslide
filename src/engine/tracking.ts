import type { SlideElement } from '../model/types';

/**
 * Animated letter spacing. The text layout places every run at a fixed x, so wider letters alone would run into the next run
 * and grow to the right only. Each run is therefore also moved by the space added before it, less the share its alignment takes.
 */
interface RunNode {
  node: SVGElement;
  spacing: string;
  /** letter spacing from the text style, px */
  base: number;
  dx: string | null;
  size: number;
  /** clusters before this run in its line, and in the whole line */
  before: number;
  total: number;
}
interface Tracked { runs: RunNode[]; em: number }

const tracked = new WeakMap<Element, Tracked>();
const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' });
const clusters = (text: string): number => { let count = 0; for (const _ of graphemes.segment(text)) count++; return count; };

function sizeOf(node: Element): number {
  for (let at: Element | null = node; at; at = at.parentElement) {
    const size = parseFloat(at.getAttribute('font-size') ?? '') || parseFloat((at as SVGElement).style?.fontSize ?? '');
    if (size) return size;
  }
  return 16;
}

/** Runs come in reading order. Shadows and glows draw a second copy of the text from <defs>, which is laid out on its own. */
function collect(root: HTMLElement): RunNode[] {
  const lines: { main: RunNode[][]; copy: RunNode[][] } = { main: [], copy: [] };
  const last = { main: { x: 0, y: 0 }, copy: { x: 0, y: 0 } };
  for (const node of root.querySelectorAll<SVGElement>('text[x]')) {
    // Curved text turns every letter by itself, so it has no line to work along.
    if (!node.textContent || node.hasAttribute('transform')) continue;
    const kind = node.closest('defs') ? 'copy' : 'main', size = sizeOf(node), list = lines[kind], seen = last[kind];
    const x = Number(node.getAttribute('x')), y = Number(node.getAttribute('y'));
    // Raised and lowered runs shift a little within a line; a new line goes back to the left or down by more than that.
    if (!list.length || x <= seen.x || Math.abs(y - seen.y) > size * 0.7) list.push([]);
    last[kind] = { x, y };
    const line = list[list.length - 1], left = line[line.length - 1];
    line.push({
      node, size, spacing: node.style.letterSpacing, base: parseFloat(node.getAttribute('letter-spacing') ?? '') || 0, dx: node.getAttribute('dx'),
      before: left ? left.before + left.total : 0, total: clusters(node.textContent),
    });
  }
  const all = [...lines.main, ...lines.copy];
  for (const line of all) {
    const end = line[line.length - 1], total = end.before + end.total;
    for (const run of line) run.total = total;
  }
  return all.flat();
}

const SHARE = { left: 0, justify: 0, center: 0.5, right: 1 } as const;

export function setTracking(root: HTMLElement, el: SlideElement, em: number): void {
  // A group holds texts with sizes and alignments of their own, so spacing is animated on the texts themselves.
  if (el.type === 'group') return;
  let state = tracked.get(root);
  if (state && state.runs.some(r => !root.contains(r.node))) { clearTracking(root); state = undefined; }
  if (!state) tracked.set(root, state = { runs: collect(root), em: 0 });
  if (Math.abs(state.em - em) < 1e-4) return;
  state.em = em;
  const body = el.type === 'text' || el.type === 'shape' ? el.text : undefined;
  const share = SHARE[body?.paragraphs[0]?.align ?? 'left'];
  for (const { node, size, base, before, total, dx } of state.runs) {
    const move = em * size * (before - share * Math.max(0, total - 1)) + (parseFloat(dx ?? '') || 0);
    node.style.letterSpacing = `${Math.round((base + em * size) * 1000) / 1000}px`;
    node.setAttribute('dx', String(Math.round(move * 1000) / 1000));
  }
}

export function clearTracking(root: HTMLElement): void {
  for (const { node, spacing, dx } of tracked.get(root)?.runs ?? []) {
    node.style.letterSpacing = spacing;
    if (dx === null) node.removeAttribute('dx'); else node.setAttribute('dx', dx);
  }
  tracked.delete(root);
}
