import { createCanvas } from '@napi-rs/canvas';
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import type { ImageElement, LineElement, ShapeElement, SlideElement, TextElement } from '../src/model/types';
import { corners } from '../src/model/transform';
import { importPdf, type PdfDeps, type PdfMode } from '../src/importers/pdf';
import { encodePng } from '../src/importers/pdf/png';
import { cleanText, unreadable } from '../src/importers/pdf/thai';
import { ImportError } from '../src/importers/types';

/** Same as in import-fixtures.ts, which needs a DOM. */
function store() {
  const stored: { type: string; name?: string; bytes: Uint8Array }[] = [];
  return {
    stored, addImage: async (file: Blob, name?: string) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      stored.push({ type: file.type, name, bytes });
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return { id: [...digest].map(b => b.toString(16).padStart(2, '0')).join(''), kind: 'image' as const, mime: file.type, name: name ?? '', size: file.size, w: 10, h: 10 };
    },
  };
}
const deps: PdfDeps = {
  loadPdfjs: () => import('pdfjs-dist/legacy/build/pdf.mjs') as never,
  options: { BinaryDataFactory: undefined, useSystemFonts: false, disableFontFace: true, isOffscreenCanvasSupported: false, isImageDecoderSupported: false },
  createCanvas: (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
};
const make = (draw: (doc: jsPDF) => void, format: [number, number] = [960, 540]) => {
  const doc = new jsPDF({ unit: 'pt', format, orientation: format[0] > format[1] ? 'landscape' : 'portrait', compress: true });
  draw(doc);
  return new Blob([doc.output('arraybuffer')]);
};
async function read(file: Blob, mode: PdfMode = 'editable', more: PdfDeps = {}) {
  const s = store();
  const { deck, notes } = await importPdf(file, mode, undefined, { ...deps, addImage: s.addImage, ...more });
  return { deck, notes, stored: s.stored, els: deck.slides[0].elements };
}
const texts = (els: SlideElement[]) => els.filter((e): e is TextElement => e.type === 'text');
const words = (el: TextElement) => el.text.paragraphs.map(p => p.runs.map(r => r.text).join(''));
const K = 1280 / 960;

describe('text', () => {
  it('rebuilds lines and paragraphs with size, weight, colour and place', async () => {
    const long = 'This is a paragraph that was wrapped at the edge of its box into several lines of text, and it ends here.';
    const { els, deck, notes } = await read(make(doc => {
      doc.setFont('helvetica', 'bold').setFontSize(40).setTextColor(200, 0, 0).text('Big title', 60, 80);
      doc.setFont('times', 'normal').setFontSize(20).setTextColor(0);
      doc.text([...doc.splitTextToSize(long, 380) as string[], 'A new one starts.'], 60, 200);
    }));
    const [title, body] = texts(els);
    expect(texts(els)).toHaveLength(2);
    expect(words(title)).toEqual(['Big title']);
    expect(title.text).toMatchObject({ wrap: false, style: { weight: 700, color: '#c80000', font: 'Inter' } });
    expect(title.text.style.size).toBeCloseTo(40 * K, 0);
    expect(title.x).toBeCloseTo(60 * K, 0);
    // The baseline stays where it was.
    const { size } = title.text.style;
    expect(title.y + size * (title.text.paragraphs[0].lineHeight / 2 + 0.345)).toBeCloseTo(80 * K, 0);
    expect(words(body)).toEqual([long, 'A new one starts.']);
    expect(body.text.wrap).toBe(true);
    expect(body.text.paragraphs[0].lineHeight).toBeCloseTo(1.15, 1);
    expect(deck).toMatchObject({ size: { w: 1280, h: 720 }, theme: { colors: { text: '#000000', bg: '#ffffff' } } });
    expect(deck.slides[0].name).toBe('Big title');
    expect(new Set(notes.map(n => n.code))).toEqual(new Set(['font-replaced']));
  });

  it('keeps colours within a line, columns apart, and turned text turned', async () => {
    const { els } = await read(make(doc => {
      doc.setFont('helvetica', 'normal').setFontSize(20).setTextColor(0).text('Black ', 60, 100);
      doc.setTextColor(0, 0, 255).text('blue', 60 + doc.getTextWidth('Black '), 100);
      doc.setTextColor(0).text('Second column', 600, 100);
      doc.text('Turned', 300, 400, { angle: 30 });
    }));
    const all = texts(els);
    expect(all.map(e => words(e)[0])).toEqual(['Black blue', 'Second column', 'Turned']);
    expect(all[0].text.paragraphs[0].runs).toEqual([{ text: 'Black ' }, { text: 'blue', style: { color: '#0000ff' } }]);
    expect(all[2].rotation).toBe(330);
    const [, , , bl] = corners(all[2]);
    expect(Math.hypot(bl.x - 300 * K, bl.y - 400 * K)).toBeLessThan(12);
  });

  it('finds centred blocks and bullets', async () => {
    const { els } = await read(make(doc => {
      doc.setFontSize(20).text(['A centred heading', 'short', 'with three lines'], 480, 100, { align: 'center' });
      ['First point', 'Second point'].forEach((t, i) => { doc.text('•', 60, 300 + i * 26); doc.text(t, 80, 300 + i * 26); });
    }));
    const [head, list] = texts(els);
    expect(head.text.paragraphs.every(p => p.align === 'center')).toBe(true);
    // 'short' may have wrapped; 'with' would have fitted beside it, so that break was made on purpose.
    expect(words(head)).toEqual(['A centred heading short', 'with three lines']);
    expect(words(list)).toEqual(['First point', 'Second point']);
    expect(list.text.paragraphs.map(p => p.bullet)).toEqual([{ type: 'char', char: '•' }, { type: 'char', char: '•' }]);
  });

  it('puts Thai glyphs back into typing order', () => {
    expect(cleanText('น\u0E4D\u0E49า')).toBe('น้ำ');
    expect(cleanText('น\u0E49\u0E4Dา')).toBe('น้ำ');
    expect(cleanText('ท\u0E48\u0E35 น\u0E35 \u0E48')).toBe('ที่ นี่');
    expect(cleanText('ป\uF702\uF70A')).toBe('ปี่');
    expect(cleanText('เเมว')).toBe('แมว');
    expect(cleanText('oﬃce\u00A0x')).toBe('office x');
    expect(cleanText('น้ำ')).toBe('น้ำ');
    expect(unreadable('\uE001\uE002ab')).toBe(0.5);
  });
});

describe('drawings and pictures', () => {
  it('makes shapes, lines, drawings and the background', async () => {
    const { deck, els, notes } = await read(make(doc => {
      doc.setFillColor(0, 51, 102).rect(0, 0, 960, 540, 'F');
      doc.setFillColor(0, 128, 255).setDrawColor(51, 0, 0).setLineWidth(3).rect(300, 200, 200, 100, 'FD');
      doc.circle(700, 300, 50, 'F');
      doc.setLineDashPattern([18, 9], 0).line(10, 500, 500, 520);
    }));
    expect(deck.slides[0].background).toEqual({ type: 'solid', color: '@bg' });
    expect(deck.theme.colors).toMatchObject({ bg: '#003366', text: '#ffffff' });
    const [rect, circle, line] = els as [ShapeElement, ShapeElement, LineElement];
    expect(rect).toMatchObject({ type: 'shape', x: 400, w: 266.66666666666663, fill: { color: '#0080ff' }, stroke: { width: 4, paint: { color: '#330000' } }, geom: { kind: 'preset', preset: 'rect' } });
    expect(rect.y).toBeCloseTo(200 * K, 3);
    expect(circle.geom).toMatchObject({ kind: 'preset', preset: 'ellipse' });
    expect(circle.w).toBeCloseTo(100 * K, 1);
    expect(circle.x).toBeCloseTo(650 * K, 1);
    expect(line).toMatchObject({ type: 'line', stroke: { dash: 'dash' } });
    expect(line.b.x - line.a.x).toBeCloseTo(490 * K, 1);
    expect(notes).toEqual([]);
  });

  it('extracts pictures with their place and stores each once', async () => {
    const png = encodePng(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]), 2, 2, 3);
    const { els, stored } = await read(make(doc => {
      const data = `data:image/png;base64,${btoa(String.fromCharCode(...png))}`;
      doc.addImage(data, 'PNG', 600, 50, 200, 100, 'dots').addImage(data, 'PNG', 100, 50, 100, 100, 'dots', undefined, 30);
    }));
    const [a, b] = els as ImageElement[];
    expect(stored).toHaveLength(1);
    expect(stored[0].type).toBe('image/png');
    expect([a.x, a.y, a.w, a.h].map(Math.round)).toEqual([800, 67, 267, 133]);
    expect(a).toMatchObject({ type: 'image', rotation: 0, flipX: false, flipY: false });
    expect(b.rotation).toBeCloseTo(330, 2);
    expect(b.assetId).toBe(a.assetId);
  });

  it('turns clips into crops, masks and cut shapes', async () => {
    const png = `data:image/png;base64,${btoa(String.fromCharCode(...encodePng(new Uint8Array(12).fill(90), 2, 2, 3)))}`;
    const { els } = await read(make(doc => {
      const within = (path: () => void, draw: () => void) => { doc.saveGraphicsState(); path(); doc.clip(); doc.discardPath(); draw(); doc.restoreGraphicsState(); };
      within(() => doc.rect(100, 100, 100, 50, null), () => doc.addImage(png, 'PNG', 50, 100, 200, 100, 'p'));
      within(() => doc.circle(500, 150, 50, null as never), () => doc.addImage(png, 'PNG', 450, 100, 100, 100, 'p'));
      doc.setFillColor(255, 0, 0);
      within(() => doc.rect(700, 100, 50, 100, null), () => doc.circle(700, 150, 50, 'F'));
      within(() => doc.rect(100, 300, 50, 50, null), () => doc.rect(50, 300, 200, 200, 'F'));
    }));
    const [crop, round, half, square] = els as [ImageElement, ImageElement, ShapeElement, ShapeElement];
    expect([crop.x, crop.y, crop.w, crop.h].map(v => Math.round(v / K))).toEqual([100, 100, 100, 50]);
    for (const [key, value] of Object.entries({ x: 0.25, y: 0, w: 0.5, h: 0.5 })) expect(crop.crop[key as 'x']).toBeCloseTo(value, 2);
    expect(crop.mask).toMatchObject({ kind: 'preset', preset: 'rect' });
    expect(round.mask.kind).toBe('path');
    expect([half.x, half.w].map(v => Math.round(v / K))).toEqual([700, 50]);
    expect(square).toMatchObject({ geom: { preset: 'rect' } });
    expect([square.x, square.y, square.w, square.h].map(v => Math.round(v / K))).toEqual([100, 300, 50, 50]);
  });

  it('recognises rounded rectangles and joins a fill with its outline', async () => {
    const { els } = await read(make(doc => {
      doc.setFillColor(0, 204, 0).setDrawColor(0).setLineWidth(2);
      doc.roundedRect(100, 100, 200, 100, 20, 20, 'F').roundedRect(100, 100, 200, 100, 20, 20, 'S');
      doc.triangle(400, 100, 500, 100, 450, 200, 'F');
    }));
    expect(els).toHaveLength(2);
    expect(els[0]).toMatchObject({ geom: { preset: 'roundRect' }, fill: { color: '#00cc00' }, stroke: { paint: { color: '#000000' } } });
    expect((els[0] as ShapeElement).geom).toMatchObject({ adj: { r: expect.closeTo(0.2, 2) } });
    expect(els[1]).toMatchObject({ geom: { kind: 'path' } });
  });

  it('writes valid PNG files', async () => {
    const { loadImage } = await import('@napi-rs/canvas');
    const png = encodePng(new Uint8Array([1, 2, 3, 255, 200, 100, 50, 128]), 2, 1, 4);
    const image = await loadImage(Buffer.from(png)), canvas = createCanvas(2, 1), ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    expect([...ctx.getImageData(0, 0, 2, 1).data.slice(0, 4)]).toEqual([1, 2, 3, 255]);
  });

  it('turns very busy line art into a background and keeps the text', async () => {
    const { deck, els, notes, stored } = await read(make(doc => {
      for (let i = 0; i < 900; i++) doc.setDrawColor((i * 7) % 255, 0, 0).line(i, (i * 37) % 500, i + 70, (i * 91) % 500);
      doc.setFontSize(30).text('Still text', 100, 100);
    }));
    expect(deck.slides[0].background).toMatchObject({ type: 'image' });
    expect(els.map(e => e.type)).toEqual(['text']);
    expect(notes).toContainEqual({ slide: 1, code: 'vector-background' });
    expect(stored).toHaveLength(1);
  });
});

describe('pages', () => {
  it('makes one picture of each page', async () => {
    const seen: number[] = [], s = store();
    const file = make(doc => { doc.text('one', 50, 50); doc.addPage([540, 960], 'portrait'); doc.text('two', 50, 50); });
    const { deck } = await importPdf(file, 'pictures', f => seen.push(f), { ...deps, addImage: s.addImage });
    expect(deck.slides.map(p => [p.background.type, p.elements.length])).toEqual([['image', 0], ['image', 0]]);
    expect(Object.keys(deck.assets)).toHaveLength(2);
    expect(seen).toEqual([0, 0.5, 1]);
  });

  it('fits pages of another shape into the slide', async () => {
    const { deck } = await read(make(doc => { doc.addPage([540, 960], 'portrait'); doc.setFillColor(255, 0, 0).rect(0, 0, 270, 960, 'F'); }));
    const [half] = deck.slides[1].elements;
    expect(half.h).toBeCloseTo(720, 1);
    expect(half.x).toBeCloseTo((1280 - 540 * (720 / 960)) / 2, 1);
  });

  it('keeps web links', async () => {
    const { els } = await read(make(doc => { doc.setFontSize(20).textWithLink('Site', 100, 100, { url: 'https://example.com/' }); }));
    expect(els[0].link).toEqual({ type: 'url', url: 'https://example.com/' });
  });

  it('stops at once when it is called off', async () => {
    const control = new AbortController(), s = store(), file = make(doc => { for (let i = 0; i < 6; i++) { doc.text('page', 50, 50); doc.addPage([960, 540], 'landscape'); } }), seen: number[] = [];
    await expect(importPdf(file, 'editable', f => { seen.push(f); if (seen.length === 2) control.abort(); }, { ...deps, addImage: s.addImage, signal: control.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen.length).toBeLessThan(4);
  });

  it('names what is wrong with a file', async () => {
    const code = async (file: Blob) => { try { await read(file); return 'read'; } catch (e) { return e instanceof ImportError ? e.code : String(e); } };
    expect(await code(new Blob(['no pdf']))).toBe('not-a-pdf');
    expect(await code(new Blob(['%PDF-1.7\nrubbish']))).toBe('damaged');
    const locked = new jsPDF({ encryption: { userPassword: 'x', ownerPassword: 'y', userPermissions: [] } });
    locked.text('secret', 10, 10);
    expect(await code(new Blob([locked.output('arraybuffer')]))).toBe('encrypted');
  });
});
