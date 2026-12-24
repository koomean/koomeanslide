// @vitest-environment happy-dom
import PptxGenJS from 'pptxgenjs';
import { describe, expect, it } from 'vitest';
import type { GroupElement, ImageElement, LineElement, ShapeElement, SlideElement, TextElement } from '../src/model/types';
import { importPptx } from '../src/importers';
import { fakeStore, PNG } from './import-fixtures';

/** A deck written by another program, with everything it can produce that we care about. */
async function sample(): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = 'Sample';
  pptx.theme = { headFontFace: 'Kanit', bodyFontFace: 'Arial' };
  pptx.defineSlideMaster({ title: 'BRAND', background: { color: '0B1F3A' }, objects: [{ rect: { x: 0, y: 7, w: 13.33, h: 0.5, fill: { color: 'FF6600' } } }, { placeholder: { options: { name: 'head', type: 'title', x: 0.5, y: 0.3, w: 12, h: 1 }, text: '' } }] });
  const a = pptx.addSlide({ masterName: 'BRAND' });
  a.addText('Welcome สวัสดี', { placeholder: 'head' });
  a.addText([{ text: 'Bold', options: { bold: true, color: 'FF0000' } }, { text: ' and plain', options: {} }], { x: 1, y: 2, w: 4, h: 1, fontSize: 24, align: 'center' });
  a.addShape('ellipse', { x: 6, y: 2, w: 2, h: 2, fill: { color: '00AA88', transparency: 25 }, line: { color: '112233', width: 3, dashType: 'dash' }, rotate: 30 });
  a.addShape('line', { x: 1, y: 5, w: 3, h: 1, line: { color: '000000', width: 2, endArrowType: 'triangle' } });
  a.addImage({ data: `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`, x: 9, y: 2, w: 2, h: 1, altText: 'Two dots', hyperlink: { url: 'https://example.com/' } });
  a.addNotes('Remember to smile');
  const b = pptx.addSlide();
  b.addTable([[{ text: 'A', options: { fill: { color: 'EEEEEE' } } }, { text: 'B' }], [{ text: 'C' }, { text: 'D' }]], { x: 1, y: 1, w: 6, border: { type: 'solid', pt: 1, color: '445566' } });
  b.addText([{ text: 'one', options: { bullet: true, breakLine: true } }, { text: 'two', options: { bullet: { type: 'number' } } }], { x: 8, y: 1, w: 4, h: 2 });
  b.addChart('bar', [{ name: 'Sales', labels: ['Q1', 'Q2'], values: [3, 6] }], { x: 1, y: 4, w: 5, h: 3 });
  b.hidden = true;
  return new Blob([await pptx.write({ outputType: 'arraybuffer' }) as ArrayBuffer]);
}

describe('a deck made with PptxGenJS', () => {
  it('arrives with its text, shapes, pictures, table, notes and links', async () => {
    const { deck, notes } = await importPptx(await sample(), undefined, fakeStore());
    expect(deck).toMatchObject({ format: 'kslide', title: 'Sample', size: { w: 1280, h: 720 }, theme: { fonts: { heading: 'Kanit' } } });
    const [a, b] = deck.slides;
    const find = <T extends SlideElement>(list: SlideElement[], test: (e: SlideElement) => boolean) => list.find(test) as T;

    expect(a).toMatchObject({ name: 'Welcome สวัสดี', notes: 'Remember to smile', hidden: false, background: { type: 'solid', color: '#0b1f3a' } });
    expect(find<ShapeElement>(a.elements, e => e.locked)).toMatchObject({ y: 672, h: 48, fill: { color: '#ff6600' } });
    const title = find<TextElement>(a.elements, e => e.type === 'text' && e.text.paragraphs[0].runs[0].text.startsWith('Welcome'));
    expect(title).toMatchObject({ x: 48, w: 1152, h: 96 });
    const rich = find<TextElement>(a.elements, e => e.type === 'text' && e.text.paragraphs[0].runs.some(r => r.text === 'Bold'));
    expect(rich.text.paragraphs[0]).toMatchObject({ align: 'center' });
    expect(rich.text.style.size).toBe(32);
    const oval = find<ShapeElement>(a.elements, e => e.type === 'shape' && e.geom.kind === 'preset' && e.geom.preset === 'ellipse');
    expect(oval).toMatchObject({ x: 576, y: 192, w: 192, h: 192, rotation: 30, fill: { color: '#00aa88bf' }, stroke: { width: 4, dash: 'dash' } });
    expect(find<LineElement>(a.elements, e => e.type === 'line')).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 288, y: 96 }, endHead: 'triangle', startHead: 'none' });
    const pic = find<ImageElement>(a.elements, e => e.type === 'image');
    expect(pic).toMatchObject({ x: 864, w: 192, h: 96, alt: 'Two dots', link: { type: 'url', url: 'https://example.com/' } });
    expect(deck.assets[pic.assetId]).toMatchObject({ mime: 'image/png' });

    expect(b.hidden).toBe(true);
    const [table, chart] = b.elements.filter(e => e.type === 'group') as GroupElement[];
    const cells = table.children.filter(c => c.type === 'shape') as ShapeElement[];
    expect(cells.map(c => c.text?.paragraphs[0].runs[0].text)).toEqual(['A', 'B', 'C', 'D']);
    expect(cells[0].fill).toEqual({ type: 'solid', color: '#eeeeee' });
    expect(chart.children.map(c => c.name)).toContain('Sales Q2');
    const list = find<TextElement>(b.elements, e => e.type === 'text');
    expect(list.text.paragraphs.map(p => p.bullet.type)).toEqual(['char', 'number']);

    expect(new Set(notes.map(n => n.code))).toEqual(new Set(['font-replaced', 'chart-drawn']));
  });
});
