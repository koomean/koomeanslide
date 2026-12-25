import { zipSync } from 'fflate';
import type { Deck } from '../model/types';
import { isUnseen } from '../model/placeholder';
import { keySlide } from '../player/keySlide';
import { createCache, renderSlide, renderThumb, type RenderOptions } from './images';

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

export async function exportPdf(deck: Deck, indexes: number[], options: ExportOptions): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const { w, h } = deck.size;
  // 96 slide pixels are one inch, so a 1280 px slide becomes PowerPoint's 13.33 in page.
  const size: [number, number] = [w * 0.75, h * 0.75];
  const orientation = w >= h ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ unit: 'pt', format: size, orientation, compress: true });
  pdf.setProperties({ title: deck.title, creator: 'Koo Mean Slide' });
  await each(deck, indexes, options, async (blob, index, order) => {
    if (order) pdf.addPage(size, orientation);
    pdf.addImage(new Uint8Array(await blob.arrayBuffer()), options.format === 'png' ? 'PNG' : 'JPEG', 0, 0, size[0], size[1], undefined, 'FAST');
    addLinks(pdf, deck, index);
  });
  return pdf.output('blob');
}

function addLinks(pdf: { link(x: number, y: number, w: number, h: number, options: { url?: string; pageNumber?: number }): unknown }, deck: Deck, index: number): void {
  for (const el of keySlide(deck, deck.slides[index]).elements) {
    if (el.link?.type === 'url' && !isUnseen(el)) pdf.link(el.x * 0.75, el.y * 0.75, el.w * 0.75, el.h * 0.75, { url: el.link.url });
  }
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
