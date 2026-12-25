import { describe, expect, it } from 'vitest';
import { exportSize } from '../src/editor/panels/dialogs/exportSizes';
import { coverCrop, LOOKS, sameFilters } from '../src/editor/inspector/pictureMath';
import { stepSize, toggleBold, uploadedFonts, weightsOf } from '../src/editor/inspector/fontList';
import { CURVE_STARTS, EFFECT_DEFS, toggleEffect } from '../src/editor/inspector/effectDefs';
import { swapElements } from '../src/editor/inspector/CombineSection';
import { FONT_PAIRS, THEMES } from '../src/editor/panels/insert/themes';
import { LINES, newShape } from '../src/editor/panels/insert/newShapes';
import { matches } from '../src/editor/panels/shapeSearch';
import { PLAIN, STYLED } from '../src/editor/panels/insert/textPresets';
import { qrCode } from '../src/share/ui/qr';
import { SHAPES } from '../src/render/shapes';
import { FONTS } from '../src/fonts';
import { makeDeck, makeText, DEFAULT_THEME, defaultFilters } from '../src/model/factory';
import { validateDeck } from '../src/model/validate';

/** WCAG contrast of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('export sizes', () => {
  it('names the pixels that come out', () => {
    expect(exportSize({ w: 1280, h: 720 }, 'screen')).toMatchObject({ w: 1920, h: 1080 });
    expect(exportSize({ w: 1280, h: 720 }, 'large')).toMatchObject({ w: 2880, h: 1620 });
    expect(exportSize({ w: 1280, h: 720 }, 'print')).toMatchObject({ w: 4000, h: 2250 });
    expect(exportSize({ w: 720, h: 1280 }, 'screen')).toMatchObject({ w: 1080, h: 1920 });
  });
  it('stays inside what the renderer can make, and print is never the smallest', () => {
    const big = exportSize({ w: 5000, h: 5000 }, 'print');
    expect(big.w * big.h).toBeLessThanOrEqual(24_000_000 + 10_000);
    expect(exportSize({ w: 300, h: 300 }, 'print').w).toBe(2880);
  });
});

describe('pictures', () => {
  it('fills a box without stretching', () => {
    expect(coverCrop({ w: 100, h: 100 }, { w: 200, h: 100 })).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
    expect(coverCrop({ w: 200, h: 100 }, { w: 100, h: 100 })).toEqual({ x: 0, y: 0.25, w: 1, h: 0.5 });
    expect(coverCrop({ w: 200, h: 100 }, {})).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it('starts the looks with the original', () => { expect(sameFilters(LOOKS[0].filters, defaultFilters())).toBe(true); expect(LOOKS.filter(l => sameFilters(l.filters, defaultFilters()))).toHaveLength(1); });
});

describe('fonts', () => {
  const font = (weight: number, italic = false) => ({ id: `f${weight}${italic}`, kind: 'font' as const, mime: 'font/woff2', size: 1, name: 'x', family: 'Mine', weight, italic });
  it('joins the files of one family', () => {
    const own = uploadedFonts({ a: font(700), b: font(400), c: font(400, true) });
    expect(own).toEqual([{ family: 'Mine', weights: [400, 700], italic: true }]);
    expect(weightsOf('Mine', DEFAULT_THEME, own)).toEqual([400, 700]);
  });
  it('switches between the real weights', () => {
    expect(toggleBold(400, [300, 400, 700])).toBe(700);
    expect(toggleBold(700, [300, 400, 700])).toBe(400);
    expect(toggleBold(undefined, [400, 600])).toBe(600);
  });
  it('steps through common sizes and past them', () => {
    expect(stepSize(18, 1)).toBe(20); expect(stepSize(18, -1)).toBe(16); expect(stepSize(19, -1)).toBe(18);
    expect(stepSize(200, 1)).toBe(230); expect(stepSize(230, -1)).toBe(200); expect(stepSize(8, -1)).toBe(7); expect(stepSize(1, -1)).toBe(1);
  });
});

describe('text effects', () => {
  it('replaces effects that would hide each other', () => {
    const body = makeText('Hi');
    toggleEffect(body, 'fill', true, 80); toggleEffect(body, 'shadow', true, 80); toggleEffect(body, 'neon', true, 80);
    expect(Object.keys(body.effects).sort()).toEqual(['neon', 'shadow']);
    toggleEffect(body, 'neon', false, 80);
    expect(Object.keys(body.effects)).toEqual(['shadow']);
  });
});

describe('combining shapes', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => ({ ...newShape('rect'), id }));
  const ids = (list: { id: string }[]) => list.map(e => e.id).join('');
  it('keeps a result that reuses an old id, at the place of the front-most shape', () => {
    expect(ids(swapElements([a, b, c, d], [a, c], [{ ...a, w: 5 }]))).toBe('bad');
    expect(ids(swapElements([a, b, c, d], [b, c], [{ ...b }, { ...c }, { ...newShape('rect'), id: 'x' }]))).toBe('abcxd');
  });
});

describe('ready-made parts', () => {
  it('survive validation unchanged', () => {
    const deck = makeDeck();
    const elements = [...SHAPES.map(s => newShape(s.id)), ...LINES.map(l => l.build()), ...PLAIN.map(p => p.build('One\nTwo')), ...STYLED.map(p => p.build('Text'))];
    for (const d of EFFECT_DEFS) { const el = PLAIN[0].build('x'); toggleEffect(el.text, d.key, true, 60); elements.push(el); }
    for (const c of Object.values(CURVE_STARTS)) { const el = PLAIN[0].build('x'); el.text.curve = { ...c }; elements.push(el); }
    deck.slides[0].elements = structuredClone(elements);
    expect(validateDeck(JSON.parse(JSON.stringify(deck))).slides[0].elements).toEqual(JSON.parse(JSON.stringify(elements)));
  });
  it('lines are found by what they are called in either language', () => {
    const found = (q: string) => LINES.filter(l => matches(q, l.label.en, l.label.th, l.also)).map(l => l.id);
    for (const [id, ...words] of [['curveLine', 'curved line', 'Curve line', 'เส้นโค้ง'], ['dashed', 'dashed line', 'dash', 'เส้นประ']]) for (const q of words) expect(found(q), q).toContain(id);
    const curve = LINES.find(l => l.id === 'curveLine')!.build();
    expect([curve.kind, curve.startHead, curve.endHead]).toEqual(['curve', 'none', 'none']);
  });
  it('themes use bundled fonts and readable colours', () => {
    const families = FONTS.map(f => f.family);
    for (const { theme } of THEMES) {
      expect(families).toContain(theme.fonts.heading); expect(families).toContain(theme.fonts.body);
      expect(contrast(theme.colors.text, theme.colors.bg), theme.name).toBeGreaterThan(7);
      expect(contrast(theme.colors.text2, theme.colors.bg), theme.name).toBeGreaterThan(4.5);
      expect(contrast(theme.colors.text2, theme.colors.bg2), theme.name).toBeGreaterThan(4);
    }
    for (const p of FONT_PAIRS) { expect(families).toContain(p.heading); expect(families).toContain(p.body); }
  });
});

describe('QR code', () => {
  it('draws the fixed parts of a code of the right size', () => {
    const code = qrCode('https://slide.koomean.com/s/AbCdEf123456')!;
    expect(code).toHaveLength(29);   // 40 bytes fit version 3 at level M
    expect(code[0].slice(0, 8)).toEqual([true, true, true, true, true, true, true, false]);
    expect(code[6].slice(8, 13)).toEqual([true, false, true, false, true]);
    expect(code[29 - 8][8]).toBe(true);
  });
  it('gives up on text that is too long', () => { expect(qrCode('x'.repeat(214))).toBeNull(); expect(qrCode('x'.repeat(213))).toHaveLength(57); });
});
