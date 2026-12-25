import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import type { Deck, SlideElement } from '../src/model/types';
import { makeAnimation, makeDeck, makeGroup, makeShape, makeSlide, makeText, makeTextElement } from '../src/model/factory';
import { exportPdf } from '../src/exporters';
import { importPdf } from '../src/importers/pdf';

const picture = async () => new Blob([await createCanvas(320, 180).encode('jpeg') as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
vi.mock('../src/exporters/images', () => ({ createCache: () => ({}), renderSlide: () => picture() }));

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
      leaves, comes, line('Hidden', 200, { hidden: true }), line('Faint', 200, { opacity: 0 }), line('Outside', 2000),
      makeGroup([line('Inside', 0)], 0, 300, 1000, 60, { hidden: true }), makeShape({ kind: 'preset', preset: 'ellipse', adj: {} }, 0, 400, 400, 200, { text: makeText('In a shape') }),
    ]);
    deck.slides[0].animations = [makeAnimation(leaves.id, { cls: 'exit' }), makeAnimation(comes.id, { cls: 'entrance', start: { on: 'with' } })];
    expect((await open(deck)).pages[0].lines).toEqual(['Comes', 'In a shape']);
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
