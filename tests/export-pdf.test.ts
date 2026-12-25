import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import type { Deck, Slide, SlideElement } from '../src/model/types';
import { makeAnimation, makeDeck, makeGroup, makeImage, makeShape, makeSlide, makeText, makeTextElement } from '../src/model/factory';
import { exportPdf } from '../src/exporters';
import { textsUnder } from '../src/exporters/covered';
import { textLines } from '../src/exporters/textLayer';
import { importPdf } from '../src/importers/pdf';

const picture = async () => new Blob([await createCanvas(320, 180).encode('jpeg') as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
const painted = vi.fn();
/** Draws boxes, and a letter as a bar in the middle of its place. A picture is see-through in its left half. */
async function paint(deck: Deck, slide: Slide, scale: number, _cache: unknown, mute?: ReadonlySet<string>) {
  painted(mute);
  const canvas = createCanvas(deck.size.w * scale, deck.size.h * scale), ctx = canvas.getContext('2d'), rows = textLines(deck, slide);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, deck.size.w, deck.size.h);
  for (const el of slide.elements) {
    ctx.globalAlpha = el.opacity;
    ctx.fillStyle = 'fill' in el && el.fill.type === 'solid' ? el.fill.color : '#336699';
    if (el.type === 'image') ctx.fillRect(el.x + el.w / 2, el.y, el.w / 2, el.h);
    else if ('fill' in el && el.fill.type === 'solid') ctx.fillRect(el.x, el.y, el.w, el.h);
    ctx.fillStyle = '#111111';
    if (!mute?.has(el.id)) for (const { box } of rows.filter(r => r.id === el.id).flatMap(r => r.spans.flatMap(s => s.glyphs))) if (box) ctx.fillRect(box[0].x + (box[1].x - box[0].x) * 0.3, box[0].y, (box[1].x - box[0].x) * 0.4, box[3].y - box[0].y);
  }
  return canvas;
}
vi.mock('../src/exporters/images', () => ({ createCache: () => ({}), renderSlide: () => picture(), paintSlide: (...a: Parameters<typeof paint>) => paint(...a) }));

const pdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs');
const options = { useSystemFonts: false, disableFontFace: true, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, verbosity: 0 };
const line = (text: string, y: number, over: Partial<SlideElement> = {}) => makeTextElement(makeText(text, { size: 40 }, {}, { padding: [0, 0, 0, 0] }), 100, y, 1000, 60, over as never);
const deckOf = (...slides: SlideElement[][]): Deck => makeDeck({ title: 'งาน (1)', slides: slides.map(elements => makeSlide({ elements })) });

async function open(deck: Deck, indexes = deck.slides.map((_, i) => i)) {
  const file = await exportPdf(deck, indexes, { scale: 1, format: 'jpeg' }), bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await (await pdfjs()).getDocument({ data: bytes.slice(), ...options }).promise;
  const pages = await Promise.all(Array.from({ length: doc.numPages }, async (_, i) => {
    const page = await doc.getPage(i + 1), items = (await page.getTextContent()).items.filter(t => 'str' in t);
    const lines = items.reduce<string[]>((all, t) => { all[all.length - 1] += t.str; if (t.hasEOL) all.push(''); return all; }, ['']);
    return { page, items, lines, size: page.getViewport({ scale: 1 }) };
  }));
  return { file, doc, pages };
}

describe('text in an exported PDF', () => {
  it('can be read in Thai and English, in the order of the slide', async () => {
    const { doc, pages } = await open(deckOf([line('น้ำใจของผู้คน ทั้งปี 2026', 300), line('Annual report 🎉 日本', 100)], [line('Second page', 100)]));
    expect(pages.map(p => p.lines)).toEqual([['น้ำใจของผู้คน ทั้งปี 2026', 'Annual report 🎉 日本'], ['Second page']]);
    expect(pages[0].size).toMatchObject({ width: 960, height: 540 });
    expect(((await doc.getMetadata()).info as { Title: string }).Title).toBe('งาน (1)');
  });

  it('lies where the picture shows it, turned with its box', async () => {
    const { pages: [{ items }] } = await open(deckOf([line('Straight', 100), line('Turned', 300, { rotation: 90, w: 300 }), line('Mirrored', 500, { flipX: true })]));
    const [straight, turned, mirrored] = items.filter(t => t.str.trim());
    expect(straight.transform[4]).toBeCloseTo(75, 1);
    expect(straight.transform[5]).toBeGreaterThan(540 - 160 * 0.75);
    expect(straight.transform[5]).toBeLessThan(540 - 100 * 0.75);
    expect(straight.height).toBeCloseTo(30, 1);
    expect(turned.transform.slice(0, 4).map(v => Math.round(v))).toEqual([0, -30, 30, 0]);
    // Its mirror image ends where the box ends. The words still run forwards.
    expect(mirrored.transform[0]).toBeGreaterThan(0);
    expect(mirrored.transform[4] + mirrored.width).toBeCloseTo(1100 * 0.75, 1);
  });

  it('leaves out what the picture does not show', async () => {
    const leaves = line('Leaves', 100), comes = line('Comes', 100), deck = deckOf([
      leaves, comes, line('Hidden', 200, { hidden: true }), line('Faint', 200, { opacity: 0 }), line('Outside', 2000), line('Click to add text', 200, { placeholder: 'text' }),
      makeGroup([line('Inside', 0)], 0, 300, 1000, 60, { hidden: true }), makeShape({ kind: 'preset', preset: 'ellipse', adj: {} }, 0, 400, 400, 200, { text: makeText('In a shape') }),
    ]);
    deck.slides[0].animations = [makeAnimation(leaves.id, { cls: 'exit' }), makeAnimation(comes.id, { cls: 'entrance', start: { on: 'with' } })];
    expect((await open(deck)).pages[0].lines).toEqual(['Comes', 'In a shape']);
  });

  it('leaves out what lies under something, letter by letter, and keeps what shows through', async () => {
    const box = (x: number, y: number, w: number, h: number, over: Partial<SlideElement> = {}, color = '#000000') => makeShape({ kind: 'preset', preset: 'rect', adj: {} }, x, y, w, h, { fill: { type: 'solid', color }, ...over } as never);
    const texts = [line('Under a black bar', 40), line('Name: secret, town: open', 140), line('Marked with a pen', 240), line('Under a picture', 340), line('Under a frame', 440), line('Below its label', 540)];
    const [, name] = textLines(deckOf(texts), makeSlide({ elements: texts })), glyphs = name.spans.flatMap(s => s.glyphs), from = glyphs[6].box![0].x, to = glyphs[11].box![1].x;
    const deck = deckOf([
      line('On top of a panel', 640), ...texts, box(90, 30, 900, 70), box(from, 130, to - from, 80), box(90, 230, 900, 70, { opacity: 0.4 }, '#ffee00'),
      makeImage('p', -900, 330, 1800, 70), makeImage('p', 90, 430, 1100, 70), box(90, 530, 900, 70), line('Label', 540),
    ]);
    deck.slides[0].elements.unshift(box(0, 630, 1280, 90));
    painted.mockClear();
    const [{ lines }] = (await open(deck)).pages;
    expect(lines.map(l => l.replace(/ +/g, ' '))).toEqual(['On top of a panel', 'Name: , town: open', 'Marked with a pen', 'Under a frame', 'Label']);
    expect(painted).toHaveBeenCalledTimes(2);
  });

  it('looks closer where only a shadow reaches a text', () => {
    const text = line('Beside a box', 40), box = (over: Partial<SlideElement>) => makeShape({ kind: 'preset', preset: 'rect', adj: {} }, 100, 160, 300, 100, over as never);
    const under = (over: Partial<SlideElement>) => { const elements = [text, box(over)]; return textsUnder(makeSlide({ elements }), textLines(deckOf(elements), makeSlide({ elements }))).size; };
    expect(under({})).toBe(0);
    expect(under({ shadow: { dx: 0, dy: -100, blur: 0, spread: 0, color: '#000000' } })).toBe(1);
  });

  it('draws nothing again when no text is covered', async () => {
    painted.mockClear();
    const { pages: [{ lines }] } = await open(deckOf([makeShape({ kind: 'preset', preset: 'rect', adj: {} }, 0, 0, 1280, 300, { fill: { type: 'solid', color: '#000000' } }), line('One', 100), line('Two', 400)]));
    expect(lines).toEqual(['One', 'Two']);
    expect(painted).not.toHaveBeenCalled();
  });

  it('leaves out text that is clear, blurred, behind frosted glass or beside the slide', async () => {
    const pane = (blur: number, y: number) => makeShape({ kind: 'preset', preset: 'rect', adj: {} }, 90, y, 900, 70, { fill: { type: 'none' }, glass: { blur, tint: '#ffffff33', saturation: 1, edge: 0 } });
    const clear = line('Clear', 100), half = makeTextElement(makeText('Off the edge', { size: 40 }, {}, { padding: [0, 0, 0, 0], wrap: false }), -100, 500, 1000, 60);
    clear.text.style.color = '#00000000';
    const [text] = (await open(deckOf([clear, line('Blurred', 100, { blur: 12 }), line('Soft', 200, { blur: 2 }), line('Frosted', 300), line('Misty', 400), half, pane(12, 290), pane(2, 390)]))).pages[0].lines.splice(2, 1);
    expect(text).toMatch(/^[a-z ]*edge$/);
    expect(text).not.toContain('Off');
    const { lines } = (await open(deckOf([clear, line('Blurred', 100, { blur: 12 }), line('Soft', 200, { blur: 2 }), line('Frosted', 300), line('Misty', 400), pane(12, 290), pane(2, 390)]))).pages[0];
    expect(lines).toEqual(['Soft', 'Misty']);
  });

  it('tells no address of a link that is covered or beside the slide', async () => {
    const link = (url: string) => ({ link: { type: 'url' as const, url } });
    const { pages: [{ page }] } = await open(deckOf([
      line('Shown', 100, link('https://a.example/')), line('Covered', 200, link('https://b.example/')), line('Beside', 2000, link('https://c.example/')), line('Faint', 300, { opacity: 0, ...link('https://d.example/') }),
      makeShape({ kind: 'preset', preset: 'rect', adj: {} }, 90, 190, 1100, 80, { fill: { type: 'solid', color: '#000000' } }),
    ]));
    expect((await page.getAnnotations()).map((a: { url: string }) => a.url)).toEqual(['https://a.example/']);
  });

  it('holds more different characters than one font has room for', async () => {
    const text = Array.from({ length: 600 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
    const { pages: [{ lines }], file } = await open(deckOf([makeTextElement(makeText(text, { size: 20 }), 0, 0, 1280, 700)]));
    expect(lines.join('')).toBe(text);
    expect(file.size - (await picture()).size).toBeLessThan(20_000);
  });

  it('keeps links to web pages, also inside a group', async () => {
    const link = { type: 'url' as const, url: 'https://example.com/ค้น?q=(a)' };
    const { pages: [{ page }] } = await open(deckOf([makeGroup([line('Go', 0, { link })], 100, 100, 1000, 60), line('Not here', 300, { link, hidden: true })]));
    const notes = await page.getAnnotations();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ subtype: 'Link', url: 'https://example.com/%E0%B8%84%E0%B9%89%E0%B8%99?q=(a)' });
    expect((notes[0].rect as number[]).map(v => Math.round(v))).toEqual([150, 420, 900, 465]);
  });

  it('is not doubled when the file is opened as a deck again', async () => {
    const { file } = await open(deckOf([line('Once', 100)]));
    const { deck } = await importPdf(file, 'editable', undefined, {
      loadPdfjs: () => pdfjs() as never, options: { BinaryDataFactory: undefined, ...options }, createCanvas: (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
      addImage: async blob => ({ id: 'a'.repeat(64), kind: 'image', mime: blob.type, name: '', size: blob.size, w: 320, h: 180 }),
    });
    expect(deck.slides[0].elements.map(e => e.type)).toEqual(['image']);
  });
});
