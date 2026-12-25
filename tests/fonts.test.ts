import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THEME, defaultSettings, makeDeck, makeParagraph, makeSlide, makeText, makeTextElement, presetShape } from '../src/model/factory';
import type { TextStyle } from '../src/model/types';
import { filesFor, inRange, nearestWeight, outside, parseRange } from '../src/fonts/match';
import { CATALOG, catalogFont, safeFamily } from '../src/fonts/stack';
import { fontUses } from '../src/fonts/usage';

const text = (t: string, style: Partial<TextStyle> = {}) => makeTextElement(makeText(t, style), 0, 0, 100, 100);
const deckOf = (...elements: ReturnType<typeof text>[]) => makeDeck({ slides: [makeSlide({ elements })] });

describe('fontStack', async () => {
  const { fontStack, FONTS } = await import('../src/fonts');
  it('resolves theme fonts and adds a Thai fallback to fonts without Thai', () => {
    const theme = { ...DEFAULT_THEME, fonts: { heading: 'Playfair Display', body: 'Sarabun' } };
    expect(fontStack('@body', theme)).toBe('"Sarabun", sans-serif');
    expect(fontStack('@heading', theme)).toBe('"Playfair Display", "Trirong", serif');
    expect(fontStack('Space Mono', theme)).toBe('"Space Mono", "IBM Plex Sans Thai", monospace');
  });
  it('keeps unknown fonts first and falls back in character', () => expect(fontStack('Times New Roman', DEFAULT_THEME)).toBe('"Times New Roman", "Trirong", serif'));
  it('cannot be used to inject CSS', () => {
    expect(fontStack('x"; } body { background: url(evil)', DEFAULT_THEME)).not.toMatch(/[;{}()]/);
    expect(fontStack('""', DEFAULT_THEME)).toContain('IBM Plex Sans Thai');
  });
  it('can never name the font of the interface', () => {
    const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8'), names = new Set([...css.matchAll(/font-family: '([^']+)'/g)].map(m => m[1]));
    expect(names.size).toBe(1);
    for (const name of names) { expect(css).toContain(`--font: '${name}'`); expect(safeFamily(name)).not.toBe(name); }
  });
  it('lists every family of the catalog', () => {
    expect(FONTS).toHaveLength(CATALOG.length);
    expect(FONTS.find(f => f.family === 'Kanit')).toMatchObject({ thai: true, italic: true, category: 'sans' });
  });
});

describe('matching', () => {
  it('follows the CSS weight rules', () => {
    const have = [300, 400, 600, 700];
    expect([100, 400, 500, 600, 800].map(w => nearestWeight(w, have))).toEqual([300, 400, 400, 600, 700]);
    expect(nearestWeight(450, [300, 500, 700])).toBe(500); expect(nearestWeight(350, [400, 700])).toBe(400);
  });
  it('reads unicode ranges', () => {
    expect(parseRange('U+0000-00FF,U+0131')).toEqual([[0, 255], [305, 305]]);
    expect(inRange('U+0E01-0E5B', 'ก')).toBe(true); expect(inRange('U+0E01-0E5B', 'a')).toBe(false);
  });
  it('turns ranges inside out', () => {
    expect(outside(['U+0041-005A,U+0061', 'U+0000-0040', 'U+0050-0060'])).toBe('U+62-10ffff');
    expect(outside(['U+0005', 'U+0007-10FFFF'])).toBe('U+0-4,U+6-6');
  });
  it('takes only the subsets that hold used characters', () => {
    const kanit = catalogFont('kanit')!;
    expect(filesFor(kanit, 700, false, 'abc').map(f => f.subset)).toEqual(['latin']);
    expect(filesFor(kanit, 700, false, 'aกé').map(f => f.subset).sort()).toEqual(['latin', 'thai']);
    expect(filesFor(kanit, 700, true, 'a')[0].italic).toBe(true);
    expect(filesFor(catalogFont('Mitr')!, 700, true, 'a')[0].italic).toBe(false);
  });
});

describe('fontUses', () => {
  it('collects characters per family, weight and style from shapes, groups and lists', () => {
    const el = text('ab');
    el.text.paragraphs = [makeParagraph('', { bullet: { type: 'number', format: 'i.' }, runs: [{ text: 'a\v' }, { text: 'หนา', style: { weight: 700 } }] })];
    const deck = makeDeck({ slides: [makeSlide({ elements: [el] }), makeSlide({ elements: [presetShape('rect', 0, 0, 9, 9, { text: makeText('Z', { font: 'Inter' }) })] })] });
    const uses = fontUses(deck, [0]);
    expect(uses.map(u => `${u.family} ${u.weight}`)).toEqual(['IBM Plex Sans Thai 400', 'IBM Plex Sans Thai 700']);
    expect(uses[0].chars.has('v')).toBe(true); expect(uses[0].chars.has('\v')).toBe(false); expect(uses[1].chars.has('น')).toBe(true);
    expect(fontUses(deck).some(u => u.family === 'Inter')).toBe(true);
    expect(fontUses({ ...deck, slides: [makeSlide()], settings: { ...defaultSettings(), showSlideNumbers: true } })[0].chars.has('7')).toBe(true);
  });
});

describe('loading and embedding', () => {
  class FakeFace {
    constructor(readonly family: string, readonly source: unknown, readonly options: Record<string, string>) {}
    status = 'unloaded';
    load = async () => this;
  }
  const added: FakeFace[] = [], removed: FakeFace[] = [], loaded: [string, string][] = [];
  let api: typeof import('../src/fonts');
  beforeEach(async () => {
    added.length = removed.length = loaded.length = 0;
    vi.stubGlobal('FontFace', FakeFace);
    vi.stubGlobal('document', { fonts: { add: (f: FakeFace) => added.push(f), delete: (f: FakeFace) => removed.push(f), addEventListener: () => undefined, load: async (font: string, sample: string) => { loaded.push([font, sample]); return [{}]; } } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(new Blob([url]))));
    vi.resetModules();
    api = await import('../src/fonts');
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('declares every file once with its range', async () => {
    api.registerFonts(); api.registerFonts();
    expect(added).toHaveLength(CATALOG.reduce((n, f) => n + f.files.length, 0));
    expect(added[0].options).toMatchObject({ display: 'swap', unicodeRange: expect.stringMatching(/^U\+/) });
  });
  it('waits for each family, weight and fallback, then tells listeners', async () => {
    const cb = vi.fn();
    api.onFontsChanged(cb);
    const deck = deckOf(text('สวัสดี', { font: 'Inter', weight: 700, italic: true })), before = api.fontsVersion();
    await api.ensureFonts(deck);
    expect(loaded.map(l => l[0]).sort()).toEqual(['italic 700 32px "IBM Plex Sans Thai"', 'italic 700 32px "Inter"']);
    expect(loaded[0][1]).toContain('ส'); expect(cb).toHaveBeenCalledTimes(1); expect(api.fontsVersion()).toBe(before + 1);
    await api.ensureFonts(deck);
    expect(cb).toHaveBeenCalledTimes(1); expect(loaded).toHaveLength(2);
  });
  it('loads uploaded fonts through the resolver and retries one that was missing', async () => {
    const deck = { ...deckOf(text('x', { font: 'My Font' })), assets: { f1: { id: 'f1', kind: 'font' as const, mime: 'font/ttf', name: 'my.ttf', size: 3, family: 'My Font', weight: 500 } } };
    await api.ensureFonts(deck);
    expect(added.some(f => f.family === 'My Font')).toBe(false);
    api.setFontAssetResolver(async () => new Blob(['ttf']));
    await api.ensureFonts(deck);
    expect(added.find(f => f.family === 'My Font')!.options.weight).toBe('500');
    expect(await api.embedFontCss(deck)).toContain(`@font-face{font-family:"My Font";font-weight:500;font-style:normal;src:url(data:font/ttf;base64,${btoa('ttf')});}`);
  });
  it('lets a font from a deck add to a family of ours, but not replace it', async () => {
    const font = (id: string, family: string, weight: number) => ({ id, kind: 'font' as const, mime: 'font/ttf', name: 'x.ttf', size: 3, family, weight });
    api.setFontAssetResolver(async () => new Blob(['ttf']));
    api.registerFonts();
    const from = added.length;
    await api.ensureFonts({ ...deckOf(text('x')), assets: { a: font('a', 'ibm plex SANS thai', 400), b: font('b', 'Kanit', 800), c: font('c', 'My Font', 400) } });
    const [plex, kanit, mine] = added.slice(from).map(f => f.options.unicodeRange);
    for (const ch of 'Ag กี่ł…') expect(inRange(plex, ch)).toBe(false);
    for (const ch of '日Ж→') expect(inRange(plex, ch)).toBe(true);
    expect([kanit, mine]).toEqual([undefined, undefined]);
  });
  it('declares a file again after it failed, because a broken face never recovers', async () => {
    const deck = deckOf(text('Hi', { font: 'Lora' }));
    api.registerFonts();
    const count = added.length, broken = added.find(f => f.family === 'Lora')!;
    broken.status = 'error';
    await api.ensureFonts(deck);
    expect(removed).toEqual([broken]);
    expect(added.slice(count).map(f => [f.source, f.options])).toEqual([[broken.source, broken.options]]);
    await api.ensureFonts(deck);
    expect(added).toHaveLength(count + 1);
  });
  it('gives up on a font file that never answers', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; });
    try {
      vi.stubGlobal('fetch', vi.fn((_url: string, { signal }: RequestInit) => new Promise((_, no) => signal!.addEventListener('abort', () => no(new Error('timeout'))))));
      const css = api.embedFontCss(deckOf(text('Hi', { font: 'Lora' })));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await css).toBe('');
    } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
  });
  it('embeds only the files the slides use, with the fallback for missing characters', async () => {
    const css = await api.embedFontCss(deckOf(text('Hi', { font: 'Inter', weight: 800 })));
    expect(css.match(/@font-face/g)).toHaveLength(1);
    expect(css).toContain('font-family:"Inter";font-weight:900');
    const thai = await api.embedFontCss(deckOf(text('Hi ไทย', { font: 'Inter' })));
    expect(thai).toMatch(/font-family:"IBM Plex Sans Thai"[^}]*unicode-range:[^}]*0E01/);
    expect(thai).toContain('data:font/woff2;base64,');
  });
  it('leaves out a font that cannot be fetched and tries again next time', async () => {
    const deck = deckOf(text('Hi', { font: 'Lora' }));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await api.embedFontCss(deck)).toBe('');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['x']))));
    expect(await api.embedFontCss(deck)).toContain('Lora');
  });
});
