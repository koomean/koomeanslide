import { describe, expect, it } from 'vitest';
import { makeDeck, makeLine, makeSlide, makeText, makeTextElement, presetShape, solid } from '../src/model/factory';
import { apply, elementMatrix } from '../src/model/transform';
import type { AssetMeta, Theme } from '../src/model/types';
import { common, isMixed, textSize, withText } from '../src/editor/inspector/common';
import { refitLine, setLineKind } from '../src/editor/inspector/lineKind';
import { normaliseUrl } from '../src/editor/inspector/links';
import { formatRange, parseRange } from '../src/editor/panels/range';
import { matches, searchShapes } from '../src/editor/panels/shapeSearch';
import { clickSelection, dropOrder, shiftOrder } from '../src/editor/panels/slideOrder';
import { bakeTheme, fitSlide, slideLabel, takeSlides } from '../src/editor/panels/slideTransfer';
import { clampSize, fitSides, PANEL_LIMITS, readLayout } from '../src/editor/panels/uiStore';

describe('slide order', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  it('drops one slide before or after the target, depending on the direction', () => {
    expect(dropOrder(order, ['a'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd', 'e']);
    expect(dropOrder(order, ['d'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c', 'e']);
  });
  it('moves the whole selection when the dragged slide is part of it', () => {
    expect(dropOrder(order, ['a', 'c'], 'c', 'e')).toEqual(['b', 'd', 'e', 'a', 'c']);
    expect(dropOrder(order, ['a', 'c'], 'b', 'e')).toEqual(['a', 'c', 'd', 'e', 'b']);
    expect(dropOrder(order, ['a', 'c'], 'a', 'c')).toEqual(order);
  });
  it('keeps every slide exactly once', () => {
    for (const over of order) for (const active of order) expect([...dropOrder(order, ['b', 'd', 'e'], active, over)].sort()).toEqual(order);
  });
  it('shifts a block by one place or to an end', () => {
    expect(shiftOrder(order, ['c'], 'up')).toEqual(['a', 'c', 'b', 'd', 'e']);
    expect(shiftOrder(order, ['c'], 'down')).toEqual(['a', 'b', 'd', 'c', 'e']);
    expect(shiftOrder(order, ['b', 'd'], 'first')).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(shiftOrder(order, ['b', 'd'], 'last')).toEqual(['a', 'c', 'e', 'b', 'd']);
    expect(shiftOrder(order, ['a'], 'up')).toEqual(order);
    expect(shiftOrder(order, ['e'], 'down')).toEqual(order);
    expect(shiftOrder(order, order, 'first')).toBe(order);
  });
  it('selects by click, ctrl-click and shift-click', () => {
    expect(clickSelection(order, ['a'], 'a', 'c', 'plain')).toEqual(['c']);
    expect(clickSelection(order, ['c'], 'c', 'a', 'toggle')).toEqual(['a', 'c']);
    expect(clickSelection(order, ['a', 'c'], 'c', 'a', 'toggle')).toEqual(['c']);
    expect(clickSelection(order, ['c'], 'c', 'c', 'toggle')).toEqual(['c']);
    expect(clickSelection(order, ['d'], 'd', 'b', 'range')).toEqual(['b', 'c', 'd']);
  });
});

describe('page ranges', () => {
  it('reads single slides, spans and any order', () => {
    expect(parseRange('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
    expect(parseRange('5 1–2', 6)).toEqual([0, 1, 4]);
    expect(parseRange('3 - 1', 6)).toEqual([0, 1, 2]);
    expect(parseRange('2;2,2', 6)).toEqual([1]);
  });
  it('refuses what it cannot read or what is outside the deck', () => {
    for (const bad of ['', ' ', 'a', '0', '7', '1-9', '1-', '-2', '1.5', '1--3']) expect(parseRange(bad, 6)).toBeNull();
  });
  it('writes the short form', () => {
    expect(formatRange([0, 1, 2, 4])).toBe('1-3, 5');
    expect(formatRange([3])).toBe('4');
    expect(parseRange(formatRange([1, 2, 5, 7, 8]), 9)).toEqual([1, 2, 5, 7, 8]);
  });
});

describe('links', () => {
  it('adds https and recognises mail addresses', () => {
    expect(normaliseUrl('koomean.com')).toBe('https://koomean.com/');
    expect(normaliseUrl('  http://a.co/x?y=1#z ')).toBe('http://a.co/x?y=1#z');
    expect(normaliseUrl('me@example.com')).toBe('mailto:me@example.com');
    expect(normaliseUrl('mailto:me@example.com')).toBe('mailto:me@example.com');
    expect(normaliseUrl('localhost:3000/a')).toBe('https://localhost:3000/a');
    expect(normaliseUrl('example.com:8080')).toBe('https://example.com:8080/');
  });
  it('refuses other schemes and things that are not addresses', () => {
    for (const bad of ['', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'hello', 'two words.com', 'mailto:', 'ftp://a.co', 'JaVaScRiPt:alert(1)']) expect(normaliseUrl(bad), bad).toBeNull();
  });
});

describe('shape search', () => {
  const ids = (q: string) => searchShapes(q).map(s => s.id);
  it('finds shapes in English and Thai, by name, use and group', () => {
    expect(ids('circle')).toContain('ellipse');
    expect(ids('วงกลม')).toContain('ellipse');
    expect(ids('ลูกศร').length).toBeGreaterThan(9);
    expect(ids('speech')).toContain('bubbleRound');
    expect(ids('right arrow')[0]).toBe('arrowRight');
    expect(ids('STAR')[0]).toBe('star');
    expect(ids('zzzz')).toEqual([]);
    expect(ids('').length).toBeGreaterThan(50);
  });
  it('matches labels word by word', () => {
    expect(matches('หนา ตัว', 'ตัวหนา')).toBe(true);
    expect(matches('neon', 'Glass')).toBe(false);
  });
});

describe('panel sizes', () => {
  it('survives damaged saved values', () => {
    const start = readLayout(null);
    expect(readLayout('nonsense')).toEqual(start);
    expect(readLayout('null')).toEqual(start);
    expect(readLayout('{"railW":"9","rail":0,"bottomH":99999}')).toEqual({ ...start, bottomH: PANEL_LIMITS.bottomH.max });
    expect(readLayout('{"rail":false,"inspectorW":300.4}')).toMatchObject({ rail: false, inspectorW: 300 });
    expect(clampSize('railW', NaN)).toBe(PANEL_LIMITS.railW.start);
  });
  it('leaves the slide 640 px at 1280 with both sides open', () => {
    const { left, right } = fitSides(1280, 60, PANEL_LIMITS.railW.start, PANEL_LIMITS.inspectorW.start);
    expect(1280 - 60 - left - right).toBeGreaterThanOrEqual(640 + 64);
  });
  it('takes room from the sides in a small window, never below their minimum', () => {
    const s = fitSides(1100, 60, 300, 420);
    expect(s.left + s.right).toBe(620);
    expect(fitSides(700, 60, 300, 420)).toEqual({ left: PANEL_LIMITS.railW.min, right: PANEL_LIMITS.inspectorW.min });
  });
});

describe('mixed values', () => {
  const a = presetShape('rect', 0, 0, 10, 10, { opacity: 0.5, fill: solid('#ff0000') }), b = presetShape('rect', 0, 0, 10, 10, { opacity: 0.5, fill: solid('#00ff00') });
  it('returns the shared value or undefined', () => {
    expect(common([a, b], e => e.opacity)).toBe(0.5);
    expect(common([a, b], e => (e.fill))).toBeUndefined();
    expect(common([a, structuredClone(a)], e => e.fill)).toEqual(a.fill);
    expect(isMixed([a, b], e => e.shadow)).toBe(false);
    expect(isMixed([a, b], e => e.fill)).toBe(true);
  });
  it('reads the largest size used in a text', () => {
    const text = makeText('a\nb', { size: 20 });
    text.paragraphs[1].runs = [{ text: 'b', style: { size: 60 } }];
    expect(textSize(text)).toBe(60);
    expect(withText([a, makeTextElement(text, 0, 0, 10, 10)])).toHaveLength(1);
  });
});

describe('line kinds', () => {
  const ends = (el: ReturnType<typeof makeLine>) => [el.a, el.b].map(p => apply(elementMatrix(el), p));
  it('keeps the ends in place and the box around every point', () => {
    for (const [a, b] of [[{ x: 100, y: 100 }, { x: 400, y: 100 }], [{ x: 400, y: 300 }, { x: 100, y: 120 }], [{ x: 50, y: 10 }, { x: 50, y: 500 }]]) {
      const line = makeLine(a, b), before = ends(line);
      setLineKind(line, 'curve');
      ends(line).forEach((p, i) => { expect(p.x).toBeCloseTo(before[i].x); expect(p.y).toBeCloseTo(before[i].y); });
      const points = [line.a, line.b, line.c1!, line.c2!];
      expect(Math.min(...points.map(p => p.x))).toBeCloseTo(0);
      expect(Math.max(...points.map(p => p.y))).toBeCloseTo(line.h);
      setLineKind(line, 'straight');
      expect(line.c1).toBeUndefined();
      ends(line).forEach((p, i) => { expect(p.x).toBeCloseTo(before[i].x); expect(p.y).toBeCloseTo(before[i].y); });
    }
  });
  it('bends a level line so the change can be seen', () => {
    const line = makeLine({ x: 0, y: 50 }, { x: 300, y: 50 });
    setLineKind(line, 'curve');
    expect(line.h).toBeGreaterThan(40);
  });
  it('holds the first end while the box is refitted on a turned line', () => {
    const line = makeLine({ x: 0, y: 0 }, { x: 100, y: 40 }, { rotation: 30 }), before = apply(elementMatrix(line), line.a);
    line.b = { x: 200, y: -60 };
    refitLine(line, before);
    const after = apply(elementMatrix(line), line.a);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe('bringing in slides', () => {
  const theme: Theme = { name: 'T', colors: { ...makeDeck().theme.colors, accent1: '#123456' }, fonts: { heading: 'Kanit', body: 'Sarabun' } };
  const asset = (id: string, over: Partial<AssetMeta>): AssetMeta => ({ id, kind: 'image', mime: 'image/png', name: id, size: 1, ...over });
  const pic = 'a'.repeat(64), font = 'b'.repeat(64), unused = 'c'.repeat(64);

  it('writes theme colours and fonts into the slide but leaves words alone', () => {
    const slide = makeSlide({ notes: '@accent1', background: solid('@accent1'), elements: [makeTextElement(makeText('@accent1', { font: '@heading', color: '@accent1' }), 0, 0, 100, 40, { alt: '@text' })] });
    bakeTheme(slide, theme);
    const el = slide.elements[0];
    expect(slide.background).toEqual(solid('#123456'));
    expect(slide.notes).toBe('@accent1');
    expect(el.alt).toBe('@text');
    expect(el.type === 'text' && el.text.style).toMatchObject({ font: 'Kanit', color: '#123456' });
    expect(el.type === 'text' && el.text.paragraphs[0].runs[0].text).toBe('@accent1');
  });
  it('scales to another slide size, centred, and keeps backdrops covering', () => {
    const slide = makeSlide({ elements: [presetShape('rect', 0, 0, 1280, 720), presetShape('ellipse', 540, 260, 200, 200)] });
    fitSlide(slide, { w: 1280, h: 720 }, { w: 640, h: 640 });
    expect(slide.elements[0]).toMatchObject({ x: 0, y: 0, w: 640, h: 640 });
    expect(slide.elements[1]).toMatchObject({ w: 100, h: 100 });
    expect(slide.elements[1].x + 50).toBeCloseTo(320);
    expect(slide.elements[1].y + 50).toBeCloseTo(320);
  });
  it('copies only what the slides need and follows links between them', () => {
    const second = makeSlide({ elements: [presetShape('rect', 0, 0, 10, 10, { fill: { type: 'image', assetId: pic, fit: 'cover', opacity: 1 } })] });
    const first = makeSlide({ elements: [presetShape('rect', 5, 5, 10, 10, { link: { type: 'slide', slideId: second.id } }), makeTextElement(makeText('x', { font: 'Mine' }), 0, 0, 50, 20)] });
    const third = makeSlide();
    const lost = makeSlide({ elements: [presetShape('rect', 5, 5, 10, 10, { link: { type: 'slide', slideId: third.id } })] });
    const deck = makeDeck({ slides: [first, second, third, lost], assets: { [pic]: asset(pic, {}), [font]: asset(font, { kind: 'font', family: 'Mine' }), [unused]: asset(unused, {}) } });
    const out = takeSlides(deck, [first.id, second.id, lost.id], deck.size, false);
    expect(out.slides).toHaveLength(3);
    expect(out.slides.some(s => deck.slides.some(o => o.id === s.id))).toBe(false);
    expect(out.slides[0].elements[0].link).toEqual({ type: 'slide', slideId: out.slides[1].id });
    expect(out.slides[2].elements[0].link).toBeUndefined();
    expect(Object.keys(out.assets).sort()).toEqual([pic, font]);
    expect(deck.slides[0].elements[0].link).toEqual({ type: 'slide', slideId: second.id });
  });
  it('names a slide by its largest text', () => {
    expect(slideLabel(makeSlide({ elements: [makeTextElement(makeText('small', { size: 10 }), 0, 0, 9, 9), makeTextElement(makeText('Big\none', { size: 50 }), 0, 0, 9, 9)] }))).toBe('Big one');
    expect(slideLabel(makeSlide())).toBe('');
  });
});
