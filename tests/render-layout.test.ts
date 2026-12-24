import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Paragraph, TextBody } from '../src/model/types';
import { DEFAULT_THEME, makeParagraph, makeText } from '../src/model/factory';
import { layoutCurve } from '../src/render/text/curve';
import { clusterEdges, countParts, layoutText, SCRIPT, textHeight, textWidth, type Line } from '../src/render/text/layout';
import { resetMeasurements, setMeasurer, type Measurer } from '../src/render/text/measure';
import { buildScene, hugPath } from '../src/render/text/scene';
import { analyse, clustersOf, partMap } from '../src/render/text/segment';
import { numberLabel } from '../src/render/text/style';
import { parsePathData, pathBounds } from '../src/render/pathdata';

/** Every cluster is half an em wide, 'AV' kerns by a tenth. Ascent 0.8 em, descent 0.2 em. */
const fake: Measurer = {
  width: (text, f) => (clustersOf(text).length * 0.5 - (text.split('AV').length - 1) * 0.1) * f.size,
  metrics: f => ({ ascent: f.size * 0.8, descent: f.size * 0.2 }),
};
beforeAll(() => setMeasurer(fake));
afterAll(() => setMeasurer(null));

const T = DEFAULT_THEME;
/** 20 px text, so a cluster is 10 px wide, in a box without padding. */
const body = (text: string, para: Partial<Paragraph> = {}, over: Partial<TextBody> = {}) =>
  makeText(text, { size: 20 }, { lineHeight: 1.5, ...para }, { padding: [0, 0, 0, 0], fit: 'none', ...over });
const textOf = (l: Line) => l.runs.map(r => r.text).join('');
const lines = (b: TextBody, w: number, h = 500) => layoutText(b, w, h, T).lines.map(textOf);

describe('wrapping', () => {
  it('breaks at spaces and lets the trailing space hang', () => {
    const l = layoutText(body('aaa bbb ccc'), 75, 100, T).lines;
    expect(l.map(textOf)).toEqual(['aaa bbb', 'ccc']);
    expect(l[0].width).toBe(70);
  });
  it('keeps several spaces inside a line', () => expect(lines(body('a   b'), 100)).toEqual(['a   b']));
  it('keeps punctuation with its word', () => {
    expect(lines(body('one (two), three!'), 60)).toEqual(['one', '(two),', 'three!']);
    expect(lines(body('ไทย (ไทย) ไทย'), 60).join('|')).not.toMatch(/\(\||\|\)/);
  });
  it('breaks after a hyphen inside a word only when needed', () => {
    expect(lines(body('well-known'), 60)).toEqual(['well-', 'known']);
    expect(lines(body('well-known'), 100)).toEqual(['well-known']);
  });
  it('breaks Thai between words, never inside a cluster', () => {
    const text = 'ภาษาไทยไม่มีช่องว่างระหว่างคำและมีสระน้ำที่ลึก', whole = clustersOf(text);
    for (const w of [10, 25, 40, 70, 95, 130, 200]) {
      const out = lines(body(text), w);
      expect(out.join('')).toBe(text);
      expect(out.flatMap(clustersOf)).toEqual(whole);
      expect(out.every(l => !/^[\u0e31\u0e33-\u0e3a\u0e47-\u0e4e]/.test(l))).toBe(true);
    }
    expect(lines(body(text), 130)[0]).toBe('ภาษาไทยไม่มีช่อง');
  });
  it('does not separate Thai from Latin letters or digits that touch it', () => expect(lines(body('aa ใช้PowerPoint'), 110)).toEqual(['aa', 'ใช้PowerPoin', 't']));
  it('cuts a word that is wider than the box, cluster by cluster', () => {
    expect(lines(body('abcdefgh ij'), 30)).toEqual(['abc', 'def', 'gh', 'ij']);
    expect(lines(body('น้ำน้ำน้ำ'), 10)).toEqual(['น้ำ', 'น้ำ', 'น้ำ']);
    expect(lines(body('abc'), 1)).toEqual(['a', 'b', 'c']);
  });
  it('starts a line at a soft break, also at the end', () => {
    expect(lines(body('a b\vc'), 500)).toEqual(['a b', 'c']);
    expect(lines(body('a\v\v'), 500)).toEqual(['a', '', '']);
  });
  it('ignores the width when wrapping is off', () => expect(lines(body('aaa bbb ccc', {}, { wrap: false }), 20)).toEqual(['aaa bbb ccc']));
  it('holds text again in a box sized to it', () => {
    const b = body('some words ที่นี่ here');
    expect(lines(b, textWidth(b, T))).toHaveLength(1);
  });
});

describe('runs', () => {
  const mixed = body('x');
  mixed.paragraphs = [makeParagraph('', { lineHeight: 1.5, runs: [{ text: 'ab ' }, { text: 'BIG', style: { size: 40 } }, { text: ' cd' }] })];
  it('uses the largest run on each line for its height and sets every run on one baseline', () => {
    const [line] = layoutText(mixed, 500, 100, T).lines;
    expect(line.ascent + line.descent).toBe(60);
    expect(line.y).toBe(32 + 10); // ascent of 40 px text plus half of the 20 px of leading
    expect(line.runs.map(r => r.x)).toEqual([0, 30, 90]);
    const wrapped = layoutText(mixed, 95, 100, T).lines;
    expect(wrapped.map(l => l.ascent + l.descent)).toEqual([60, 30]);
  });
  it('numbers clusters through the whole body', () => {
    const l = layoutText(body('ab\nน้ำใจ\vz'), 500, 100, T);
    expect(l.lines.map(x => x.runs[0].cluster)).toEqual([0, 2, 6]);
    expect(l.clusters).toBe(7);
  });
  it('adds letter spacing after every cluster', () => {
    const b = body('น้ำใจ');
    b.style = { ...b.style, letterSpacing: 0.1 };
    expect(layoutText(b, 500, 100, T).lines[0].width).toBeCloseTo(clustersOf('น้ำใจ').length * 12);
  });
  it('gives a cluster that spans two runs to the first of them', () => {
    const p = makeParagraph('', { runs: [{ text: 'ก' }, { text: '\u0e33ข', style: { weight: 700 } }] });
    expect(analyse(p).clusters).toEqual(['กำ', 'ข']);
    expect(analyse(p).run).toEqual([0, 1]);
  });
  it('raises superscript without changing the line height', () => {
    const b = body('x');
    b.paragraphs = [makeParagraph('', { lineHeight: 1.5, runs: [{ text: 'x' }, { text: '2', style: { baseline: 'super' } }] })];
    const [line] = layoutText(b, 500, 100, T).lines;
    expect(line.ascent + line.descent).toBe(30);
    expect(line.runs[1].style.size).toBeCloseTo(20 * SCRIPT.size); expect(line.runs[1].style.shift).toBeLessThan(0);
  });
  it('gives an empty body one line', () => {
    const l = layoutText(body(''), 100, 100, T);
    expect(l.lines).toHaveLength(1); expect(l.height).toBe(30); expect(l.lines[0].runs).toEqual([]);
  });
  it('keeps kerning when a run is drawn letter by letter', () => {
    const [run] = layoutText(body('AVA'), 500, 100, T).lines[0].runs;
    expect(clusterEdges(run).map(v => +v.toFixed(3))).toEqual([0, 8, 18, 28]);
  });
});

describe('alignment', () => {
  it('aligns to the padded box', () => {
    const at = (align: Paragraph['align']) => layoutText(body('abcd', { align }, { padding: [5, 20, 5, 10] }), 130, 100, T).lines[0].x;
    expect(at('left')).toBe(10); expect(at('center')).toBe(40); expect(at('right')).toBe(70);
  });
  it('counts spaces typed at the end of a line until they reach the edge', () => {
    const x = (text: string, align: Paragraph['align'], w = 100) => layoutText(body(text, { align }), w, 100, T).lines[0].x;
    expect(x('ab  ', 'right')).toBe(60); expect(x('ab  \vc', 'center')).toBe(30); expect(x('ab          ', 'right')).toBe(0);
    expect(x('aaaa bbbb', 'right', 60)).toBe(20); // the space where a line wraps hangs
  });
  it('places the block at the top, middle or bottom', () => {
    const y = (vAlign: TextBody['vAlign']) => { const [l] = layoutText(body('a', {}, { vAlign, padding: [10, 0, 10, 0] }), 100, 130, T).lines; return l.y - l.ascent; };
    expect(y('top')).toBe(10); expect(y('middle')).toBe(50); expect(y('bottom')).toBe(90);
  });
  it('stretches justified lines to the edge, but not the last one or one before a soft break', () => {
    const l = layoutText(body('aa bb cc dd\vee ff gg', { align: 'justify' }), 95, 100, T).lines;
    expect(l.map(textOf)).toEqual(['aa bb cc', 'dd', 'ee ff gg']);
    expect(l[0].width).toBe(95);
    expect(l[0].runs.filter(r => r.text.trim()).map(r => r.x)).toEqual([0, 37.5, 75]);
    expect(l[2].width).toBe(80);
  });
  it('leaves justified Thai without spaces alone', () => {
    const [first] = layoutText(body('ภาษาไทยไม่มีช่องว่างระหว่างคำ', { align: 'justify' }), 95, 100, T).lines;
    expect(first.runs).toHaveLength(1);
  });
  it('adds paragraph spacing', () => {
    const l = layoutText(body('a\nb', { spaceBefore: 4, spaceAfter: 6 }), 100, 100, T);
    expect(l.lines[1].y - l.lines[0].y).toBe(40); expect(l.height).toBe(80);
  });
});

describe('lists', () => {
  const list = (items: [text: string, bullet: Paragraph['bullet'], level?: number][]) => {
    const b = body('');
    b.paragraphs = items.map(([text, bullet, level = 0]) => makeParagraph(text, { bullet, level }));
    return b;
  };
  const num = { type: 'number', format: '1.' } as const, abc = { type: 'number', format: 'a.' } as const, dot = { type: 'char', char: '•' } as const;
  const labels = (b: TextBody) => layoutText(b, 500, 500, T).lines.map(l => l.bullet?.text ?? null);

  it('counts per level, restarts nested lists and resumes the outer one', () => {
    expect(labels(list([['a', num], ['b', abc, 1], ['c', abc, 1], ['d', num], ['e', abc, 1], ['f', { type: 'none' }], ['g', num]]))).toEqual(['1.', 'a.', 'b.', '2.', 'a.', null, '1.']);
  });
  it('gives blank items no bullet and no number', () => expect(labels(list([['a', num], ['', num], ['b', num]]))).toEqual(['1.', null, '2.']));
  it('hangs wrapped lines under the text and indents by level', () => {
    const l = layoutText(list([['aaaa bbbb', dot], ['cc', dot, 1]]), 80, 500, T).lines;
    expect(l).toHaveLength(3);
    expect(l[0].x).toBe(24); expect(l[1].x).toBe(24); expect(l[1].bullet).toBeUndefined(); expect(l[2].x).toBe(48);
    expect(l[0].bullet!.x).toBe(0); expect(l[2].bullet!.x).toBe(24);
  });
  it('writes letters and Roman numerals', () => {
    expect([1, 26, 27, 703].map(n => numberLabel(n, 'a.'))).toEqual(['a.', 'z.', 'aa.', 'aaa.']);
    expect([4, 9, 14, 1990].map(n => numberLabel(n, 'I.'))).toEqual(['IV.', 'IX.', 'XIV.', 'MCMXC.']);
    expect(numberLabel(3, '1)')).toBe('3)');
  });
});

describe('fit', () => {
  it('reports the height the text needs, padding included', () => {
    expect(textHeight(body('aaa bbb', {}, { padding: [5, 0, 7, 0], fit: 'height' }), 40, T)).toBe(72);
  });
  it('shrinks until the text fits and keeps words whole', () => {
    const b = body('aaaa bbbb cccc dddd', {}, { fit: 'shrink' }), l = layoutText(b, 90, 45, T);
    expect(l.fontScale).toBeLessThan(1); expect(l.fontScale).toBeGreaterThan(0.6); expect(l.height).toBeLessThanOrEqual(45.5);
    const word = layoutText(body('Presentation', {}, { fit: 'shrink' }), 60, 500, T);
    expect(word.lines).toHaveLength(1); expect(word.fontScale).toBeCloseTo(0.5, 1);
  });
  it('does not enlarge text that already fits', () => expect(layoutText(body('a', {}, { fit: 'shrink' }), 500, 500, T).fontScale).toBe(1));
  it('stretches the unwrapped text over the padded box in both directions', () => {
    const l = layoutText(body('aaa bbb\ncc', {}, { fit: 'stretch', padding: [10, 20, 30, 40] }), 200, 160, T);
    expect(l.lines).toHaveLength(2);
    expect(l.scaleX).toBeCloseTo(140 / 70); expect(l.scaleY).toBeCloseTo(120 / 60);
    expect(l.lines[0].x * l.scaleX).toBeCloseTo(40); expect((l.lines[0].y - l.lines[0].ascent) * l.scaleY).toBeCloseTo(10);
  });
});

describe('cache', () => {
  it('returns the same layout for the same input and forgets it when fonts change', () => {
    const b = body('abc'), first = layoutText(b, 100, 50, T);
    expect(layoutText(b, 100, 50, T)).toBe(first);
    expect(layoutText(b, 90, 50, T)).not.toBe(first);
    resetMeasurements();
    expect(layoutText(b, 100, 50, T)).not.toBe(first);
  });
});

describe('parts', () => {
  const b = body('Hi there ภาษาไทย\n\nน้ำใจ\vok');
  it('counts paragraphs, words and letters without blanks', () => {
    expect(countParts(b, 'paragraph')).toBe(2);
    expect(countParts(b, 'word')).toBe(2 + 2 + 2);
    expect(countParts(b, 'letter')).toBe(2 + 5 + 7 + 3 + 2);
    expect(countParts(body('  '), 'word')).toBe(0);
  });
  it('gives every cluster of a word the same part and spaces the part before them', () => {
    expect(partMap(body('ab c'), 'word').of).toEqual([0, 0, 0, 1]);
    expect(partMap(body(' ab'), 'letter').of).toEqual([0, 0, 1]);
  });
  it.each(['paragraph', 'word', 'letter'] as const)('draws one group per %s, in order', by => {
    for (const w of [40, 90, 500]) {
      expect(buildScene(b, w, 200, T, by).groups.map(g => g.index)).toEqual(Array.from({ length: countParts(b, by) }, (_, i) => i));
    }
  });
});

describe('curves', () => {
  const curved = (curve: TextBody['curve'], text = 'AVATAR น้ำใจ') => body(text, {}, { curve });
  const angle = (m: number[]) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  it('keeps clusters whole and centres the text in the box', () => {
    const l = layoutCurve(curved({ type: 'arc', amount: 40 }), 400, 200, T);
    expect(l.glyphs.map(g => g.text)).toEqual(clustersOf('AVATAR น้ำใจ'));
    expect(l.bounds.x + l.bounds.w / 2).toBeCloseTo(200); expect(l.bounds.y + l.bounds.h / 2).toBeCloseTo(100);
  });
  it('leans outwards for an arch and inwards for a smile', () => {
    const up = layoutCurve(curved({ type: 'arc', amount: 50 }), 400, 200, T).glyphs, down = layoutCurve(curved({ type: 'arc', amount: -50 }), 400, 200, T).glyphs;
    expect(angle(up[0].matrix)).toBeLessThan(-40); expect(angle(up.at(-1)!.matrix)).toBeGreaterThan(40);
    expect(angle(down[0].matrix)).toBeGreaterThan(40); expect(angle(down.at(-1)!.matrix)).toBeLessThan(-40);
  });
  it('closes a full circle at 100', () => {
    const g = layoutCurve(curved({ type: 'arc', amount: 100 }, 'abcdefghijklmnopqrst'), 400, 400, T).glyphs;
    const turned = angle(g.at(-1)!.matrix) - angle(g[0].matrix);
    expect(turned).toBeGreaterThan(320); expect(turned).toBeLessThan(360);
  });
  it('fits a curve to the box when asked', () => {
    const b = { ...curved({ type: 'wave', amplitude: 0.5, cycles: 2 }), fit: 'stretch' as const }, l = layoutCurve(b, 500, 300, T);
    expect(l.bounds.w * l.scaleX).toBeCloseTo(500); expect(l.bounds.h * l.scaleY).toBeCloseTo(300);
  });
  it('shears a rise without bending it', () => {
    const s = buildScene(curved({ type: 'rise', angle: 20 }), 400, 200, T);
    expect(s.shear![1]).toBeCloseTo(-Math.tan(Math.PI / 9)); expect(s.groups[0].pieces.every(p => !p.matrix)).toBe(true);
  });
});

describe('hugPath', () => {
  it('joins neighbouring lines into one outline and separates distant ones', () => {
    const a = { l: 0, r: 100, t: 0, b: 30 }, b = { l: 20, r: 60, t: 30, b: 60 }, far = { l: 0, r: 50, t: 200, b: 230 };
    expect(parsePathData(hugPath([a, b], 8, 4, 6))).toHaveLength(1);
    expect(parsePathData(hugPath([a, b, far], 8, 4, 6))).toHaveLength(2);
    expect(pathBounds(parsePathData(hugPath([a, b], 8, 4, 6)))).toMatchObject({ x: -8, y: -4, w: 116, h: 68 });
  });
  it('evens out edges that nearly agree', () => {
    const d = hugPath([{ l: 0, r: 100, t: 0, b: 30 }, { l: 0, r: 95, t: 30, b: 60 }], 0, 0, 6);
    expect(parsePathData(d)[0].nodes).toHaveLength(8);
  });
});
