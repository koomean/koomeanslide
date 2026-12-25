import { zipSync } from 'fflate';
import { isUnseen } from '../model/placeholder';
import type { Deck, Id, Rect, Slide } from '../model/types';
import { elementBounds, rectsTouch, walk } from '../model/transform';
import { keySlide } from '../player/keySlide';
import { withoutCovered } from './covered';
import { createCache, inTime, renderSlide, renderThumb, type RenderCache, type RenderOptions } from './images';
import { PdfWriter } from './pdf';
import { FAINT, textLines } from './textLayer';

export { inTime, renderSlide, renderThumb };
export type { RenderOptions };
export interface ExportOptions extends RenderOptions { onProgress?(done: number, total: number): void; signal?: AbortSignal }

const pause = () => new Promise(r => setTimeout(r));

async function each(deck: Deck, indexes: number[], options: ExportOptions, use: (blob: Blob, index: number, cache: RenderCache) => Promise<void> | void): Promise<void> {
  const cache = createCache();
  for (let i = 0; i < indexes.length; i++) {
    options.signal?.throwIfAborted();
    await use(await renderSlide(deck, indexes[i], options, cache), indexes[i], cache);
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

/**
 * One page for each slide: its picture, and over it the same text, which can be selected and found but not seen.
 * What the picture does not show is left out, so that nobody copies words from under a black bar.
 */
export async function exportPdf(deck: Deck, indexes: number[], options: ExportOptions): Promise<Blob> {
  const pdf = new PdfWriter(deck.size, deck.title);
  await each(deck, indexes, { ...options, format: 'jpeg' }, async (blob, index, cache) => {
    const slide = keySlide(deck, deck.slides[index]), lines = textLines(deck, slide), shown = await withoutCovered(deck, slide, lines, cache, options.signal);
    const left = new Set(shown.map(l => l.id)), covered = new Set(lines.map(l => l.id).filter(id => !left.has(id)));
    await pdf.addPage(blob, shown, webLinks(deck.size, slide, covered));
  });
  return pdf.finish();
}

function webLinks(size: Deck['size'], slide: Slide, covered: ReadonlySet<Id | undefined>): { url: string; rect: Rect }[] {
  const out: { url: string; rect: Rect }[] = [], hidden = new Set<Id>();
  walk(slide.elements, (el, parent, matrix) => {
    if (isUnseen(el) || el.opacity < FAINT || (parent && hidden.has(parent.id))) hidden.add(el.id);
    else if (el.link?.type === 'url' && !covered.has(el.id)) out.push({ url: el.link.url, rect: elementBounds(el, matrix) });
  });
  return out.filter(l => rectsTouch(l.rect, { x: 0, y: 0, ...size }));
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
