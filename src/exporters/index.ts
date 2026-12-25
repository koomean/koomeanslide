import { zipSync } from 'fflate';
import type { Deck, Id, Rect, Slide } from '../model/types';
import { elementBounds, walk } from '../model/transform';
import { keySlide } from '../player/keySlide';
import { createCache, renderSlide, renderThumb, type RenderOptions } from './images';
import { PdfWriter } from './pdf';
import { textLines } from './textLayer';

export { renderSlide, renderThumb };
export type { RenderOptions };
export interface ExportOptions extends RenderOptions { onProgress?(done: number, total: number): void; signal?: AbortSignal }

const pause = () => new Promise(r => setTimeout(r));

async function each(deck: Deck, indexes: number[], options: ExportOptions, use: (blob: Blob, index: number, order: number) => Promise<void> | void): Promise<void> {
  const cache = createCache();
  for (let i = 0; i < indexes.length; i++) {
    options.signal?.throwIfAborted();
    await use(await renderSlide(deck, indexes[i], options, cache), indexes[i], i);
    options.onProgress?.(i + 1, indexes.length);
    await pause();
  }
}

/** One picture for a single slide, otherwise a ZIP of numbered pictures. */
export async function exportImages(deck: Deck, indexes: number[], options: ExportOptions): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  let single: Blob | null = null;
  const digits = String(deck.slides.length).length;
  await each(deck, indexes, options, async (blob, index) => {
    if (indexes.length === 1) single = blob;
    else files[`${String(index + 1).padStart(digits, '0')}.${options.format === 'png' ? 'png' : 'jpg'}`] = new Uint8Array(await blob.arrayBuffer());
  });
  return single ?? new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

/** One page for each slide: its picture, and over it the same text, which can be selected and found but not seen. */
export async function exportPdf(deck: Deck, indexes: number[], options: ExportOptions): Promise<Blob> {
  const pdf = new PdfWriter(deck.size, deck.title);
  await each(deck, indexes, { ...options, format: 'jpeg' }, async (blob, index) => {
    const slide = keySlide(deck, deck.slides[index]);
    await pdf.addPage(blob, textLines(deck, slide), webLinks(slide));
  });
  return pdf.finish();
}

function webLinks(slide: Slide): { url: string; rect: Rect }[] {
  const out: { url: string; rect: Rect }[] = [], hidden = new Set<Id>();
  walk(slide.elements, (el, parent, matrix) => {
    if (el.hidden || (parent && hidden.has(parent.id))) hidden.add(el.id);
    else if (el.link?.type === 'url') out.push({ url: el.link.url, rect: elementBounds(el, matrix) });
  });
  return out;
}

export function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** A file name that every system accepts, keeping Thai letters. */
export const fileName = (title: string, extension: string): string =>
  `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'slides'}.${extension}`;
