/** Adds picture files to the slide: from the file chooser, a drop or the clipboard. */
import type { AssetMeta, Id, Pt } from '../../model/types';
import { makeImage } from '../../model/factory';
import { addImageAsset } from '../../storage/assets';
import { t, toast } from '../../ui';
import { addElements } from '../actions';
import { reportFile } from '../panels/files';
import { currentSlide, mutate, useEditor } from '../store';
import { slideSize } from './onScreen';
import { collapseHistory, lastEntry } from './text/session';

/** Pictures come in at their own size, or smaller so that they take at most this part of the slide. */
const LARGEST = 0.7;

export function pictureSize(meta: Pick<AssetMeta, 'w' | 'h'>, slide: { w: number; h: number }): { w: number; h: number } {
  const w = meta.w || 400, h = meta.h || 300, k = Math.min(1, (slide.w * LARGEST) / w, (slide.h * LARGEST) / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Start of a length centred on a point, moved so that it stays on the slide when the point is on it. */
const centred = (at: number, len: number, room: number): number => Math.round(at < 0 || at > room ? at - len / 2 : Math.max(0, Math.min(room - len, at - len / 2)));

/** `at` is the point on the slide where the pictures go; the middle of the slide without it. */
export async function insertPictures(files: Blob[], at?: Pt): Promise<Id[]> {
  const deckId = useEditor.getState().deck?.id, metas: AssetMeta[] = [], failed: [unknown, string][] = [];
  if (!deckId || !files.length) return [];
  const nameOf = (f: Blob) => (f instanceof File ? f.name : '');
  // One after the other: large photos are decoded on the way in, and phones have little memory.
  for (const file of files) {
    try { metas.push(await addImageAsset(file, nameOf(file) || t('Picture', 'รูปภาพ'))); } catch (e) { failed.push([e, nameOf(file)]); }
  }
  if (failed.length === 1) reportFile(failed[0][0], failed[0][1]);
  else if (failed.length) toast(t('{n} files could not be added. Use PNG, JPG, WebP, GIF or SVG pictures.', 'เพิ่มไม่ได้ {n} ไฟล์ ใช้รูปชนิด PNG, JPG, WebP, GIF หรือ SVG', { n: failed.length }), { tone: 'error' });
  if (!metas.length || useEditor.getState().deck?.id !== deckId || !currentSlide()) return [];

  const slide = slideSize(), middle = at ?? { x: slide.w / 2, y: slide.h / 2 }, step = 28, taken = currentSlide()!.elements;
  const elements = metas.map((meta, i) => {
    const { w, h } = pictureSize(meta, slide), el = makeImage(meta.id, 0, 0, w, h, { name: meta.name.replace(/\.[a-z0-9]{2,5}$/i, '') || t('Picture', 'รูปภาพ') });
    el.x = centred(middle.x, w, slide.w) + i * step; el.y = centred(middle.y, h, slide.h) + i * step;
    while (!at && taken.some(o => Math.abs(o.x - el.x) < 2 && Math.abs(o.y - el.y) < 2) && el.x < slide.w - 40) { el.x += step; el.y += step; }
    return el;
  });
  // The pictures and their entries in the deck are one undo step.
  const since = lastEntry();
  mutate(deck => { for (const m of metas) deck.assets[m.id] ??= m; });
  const ids = addElements(elements);
  collapseHistory(since, () => true);
  return ids;
}
