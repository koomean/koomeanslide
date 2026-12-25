/** Adds pictures to the slide: from the file chooser, a drop, the clipboard or the deck's own. */
import type { AssetMeta, Id, ImageElement, Pt, ShapeElement, SlideElement } from '../../model/types';
import { makeImage } from '../../model/factory';
import { walk } from '../../model/transform';
import { addImageAsset } from '../../storage/assets';
import { t, toast } from '../../ui';
import { coverCrop } from '../inspector/pictureMath';
import { reportFile } from '../panels/files';
import { withPicture } from '../panels/pictures';
import { currentSlide, gestureOver, mutate, selectedElements, selectSlide, useEditor } from '../store';
import { slideSize } from './onScreen';
import { elementAt, isInside, locate, type Located } from './tree';

/** Pictures come in at their own size, or smaller so that they take at most this part of the slide. */
const LARGEST = 0.7;

export function pictureSize(meta: Pick<AssetMeta, 'w' | 'h'>, slide: { w: number; h: number }): { w: number; h: number } {
  const w = meta.w || 400, h = meta.h || 300, k = Math.min(1, (slide.w * LARGEST) / w, (slide.h * LARGEST) / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Start of a length centred on a point, moved so that it stays on the slide when the point is on it. */
const centred = (at: number, len: number, room: number): number => Math.round(at < 0 || at > room ? at - len / 2 : Math.max(0, Math.min(room - len, at - len / 2)));

const nameOf = (meta: AssetMeta): string => meta.name.replace(/\.[a-z0-9]{2,5}$/i, '') || t('Picture', 'รูปภาพ');

/* ------------------------------------------------------------- where to */

/** Settled when the pictures are asked for: reading a large photo takes a while, and people go on working meanwhile. */
interface Place {
  deckId: Id;
  slideId: Id;
  /** point on the slide; the middle of the slide without it */
  at?: Pt;
  /** boxes of the layout that wait for a picture */
  boxes: Id[];
}

const isWaiting = (el: SlideElement): el is ShapeElement => el.type === 'shape' && el.placeholder === 'picture' && !el.locked && !el.hidden;

/** A drop fills the box under it. Otherwise the selected boxes are filled, or the only one the slide has. */
function placeFor(at?: Pt): Place | null {
  const { deck, slideId } = useEditor.getState(), slide = currentSlide();
  if (!deck || !slide) return null;
  const found: Id[] = [];
  walk(slide.elements, el => { if (isWaiting(el)) found.push(el.id); });
  const picked = selectedElements().filter(isWaiting).map(el => el.id);
  const boxes = at ? found.filter(id => isInside(locate(slide, id)!, at)).slice(-1) : picked.length ? picked : found.length === 1 ? found : [];
  return { deckId: deck.id, slideId, at, boxes };
}

/* --------------------------------------------------------------- adding */

/** The picture in place of the box, cut to its shape. It keeps the id, and with it animations and links. */
function filled(box: ShapeElement, meta: AssetMeta): ImageElement {
  const { type: _type, geom, fill: _fill, text: _text, placeholder: _placeholder, ...rest } = box;
  return { ...makeImage(meta.id, box.x, box.y, box.w, box.h), ...structuredClone(rest), name: nameOf(meta), mask: structuredClone(geom), crop: coverCrop(box, meta) };
}

/** Puts pictures on the slide they were meant for, as one undo step. Returns their elements. */
function put(metas: AssetMeta[], { slideId, at, boxes }: Place): Id[] {
  const { deck, slideId: open, editingId } = useEditor.getState(), slide = deck?.slides.find(s => s.id === slideId) ?? currentSlide();
  if (!deck || !slide || !metas.length) return [];
  const places = boxes.map(id => locate(slide, id)).filter((b): b is Located & { el: ShapeElement } => !!b && isWaiting(b.el)).slice(0, metas.length);
  const size = slideSize(), middle = at ?? { x: size.w / 2, y: size.h / 2 }, step = 28;
  const added = metas.slice(places.length).map((meta, i) => {
    const { w, h } = pictureSize(meta, size), el = makeImage(meta.id, 0, 0, w, h, { name: nameOf(meta) });
    el.x = centred(middle.x, w, size.w) + i * step; el.y = centred(middle.y, h, size.h) + i * step;
    while (!at && slide.elements.some(o => Math.abs(o.x - el.x) < 2 && Math.abs(o.y - el.y) < 2) && el.x < size.w - 40) { el.x += step; el.y += step; }
    return el;
  });
  const ids = [...places.map(b => b.id), ...added.map(e => e.id)], here = slide.id === open && !editingId;
  // What was filled inside a group can only be selected with that group open.
  const inside = added.length || !places.length || places[0].path.length === 1 ? null : elementAt(slide, places[0].path.slice(0, -1)).id;
  if (here) useEditor.setState({ groupId: inside, tool: { id: 'select' }, scrub: null });
  mutate(d => {
    for (const m of metas) d.assets[m.id] ??= m;
    const to = d.slides.find(s => s.id === slide.id)!;
    places.forEach(({ el, path }, i) => {
      const list = path.length > 1 ? (elementAt(to as never, path.slice(0, -1)) as Extract<SlideElement, { type: 'group' }>).children : to.elements;
      list[path.at(-1)!] = filled(el, metas[i]);
    });
    to.elements.push(...added);
  }, here ? { select: ids } : {});
  if (slide.id !== open) {
    const n = deck.slides.indexOf(slide) + 1, text = metas.length === 1 ? t('The picture is on slide {n}, where you added it.', 'รูปอยู่ในสไลด์ {n} ที่คุณเพิ่มไว้', { n }) : t('The pictures are on slide {n}, where you added them.', 'รูปทั้งหมดอยู่ในสไลด์ {n} ที่คุณเพิ่มไว้', { n });
    toast(text, { action: { label: t('Go to the slide', 'ไปที่สไลด์'), onClick: () => selectSlide(slide.id) } });
  }
  return ids;
}

/** Ready only after their deck was closed. They go in when it opens again. */
let late: { place: Place; metas: AssetMeta[] }[] = [];
export function putLatePictures(): void {
  const id = useEditor.getState().deck?.id, due = late.filter(l => l.place.deckId === id);
  late = late.filter(l => !due.includes(l));
  for (const { place, metas } of due) put(metas, place);
}

/** `at` is the point on the slide where the pictures go. */
export async function insertPictures(files: Blob[], at?: Pt): Promise<Id[]> {
  const place = placeFor(at), metas: AssetMeta[] = [], failed: [unknown, string][] = [];
  if (!place || !files.length) return [];
  const fileName = (f: Blob) => (f instanceof File ? f.name : '');
  // One after the other: large photos are decoded on the way in, and phones have little memory.
  for (const file of files) {
    try { metas.push(await addImageAsset(file, fileName(file) || t('Picture', 'รูปภาพ'))); } catch (e) { failed.push([e, fileName(file)]); }
  }
  if (failed.length === 1) reportFile(failed[0][0], failed[0][1]);
  else if (failed.length) toast(t('{n} files could not be added. Use PNG, JPG, WebP, GIF or SVG pictures.', 'เพิ่มไม่ได้ {n} ไฟล์ ใช้รูปชนิด PNG, JPG, WebP, GIF หรือ SVG', { n: failed.length }), { tone: 'error' });
  if (!metas.length) return [];
  await gestureOver();
  if (useEditor.getState().deck?.id === place.deckId) return put(metas, place);
  late.push({ place, metas });
  toast(t('You left before the picture was ready. It goes in when you open that deck again.', 'คุณออกมาก่อนที่รูปจะพร้อม รูปจะเข้าไปเองเมื่อเปิดงานนั้นอีกครั้ง'));
  return [];
}

/** Puts a picture the deck already has on the slide. */
export function addDeckPicture(meta: AssetMeta, at?: Pt): void {
  const place = placeFor(at);
  if (place) put([meta], place);
}

/** Asks for a picture for a waiting box. */
export function fillPictureBox(id: Id): void {
  const place = placeFor();
  if (place) void withPicture(meta => { put([meta], { ...place, boxes: [id] }); });
}
