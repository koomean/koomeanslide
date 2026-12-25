import { navigate } from 'wouter/use-browser-location';
import { download, fileName, inTime } from '../exporters';
import { DEFAULT_THEME } from '../model/factory';
import type { Deck, Id } from '../model/types';
import { withPrompts } from '../model/placeholder';
import { getAssetBlob } from '../storage/assets';
import { createDeck, deckFromTemplate, deleteDeckForever, duplicateDeck, peekDeck, renameDeck, requestPersistence, restoreDeck, saveAsTemplate, saveDeck, trashDeck } from '../storage/db';
import { packDeck } from '../storage/file';
import { confirm, t, toast } from '../ui';
import { dismissToast } from '../ui/toast';
import { coverOf, drawCover } from './cover';
import { SLIDE_LAYOUTS } from './layouts';
import { openFile } from './open';
import { problemOf } from './openText';

export const untitled = (): string => t('Untitled', 'ไม่มีชื่อ');
export const edit = (id: Id): void => navigate(`/edit/${id}`);

/** Runs something that reads or writes storage and says what to do when it fails. */
async function attempt<T>(name: string, work: () => Promise<T>): Promise<T | undefined> {
  try { return await work(); } catch (error) {
    console.error(error);
    toast(problemOf(error, name || untitled()).body, { tone: 'error' });
    return undefined;
  }
}

export async function newDeck(size: Deck['size']): Promise<void> {
  const deck = await attempt('', () => createDeck({ size, slides: [SLIDE_LAYOUTS[0].build({ theme: DEFAULT_THEME, size })] }));
  if (!deck) return;
  void requestPersistence();
  edit(deck.id);
}

/** Keeps a deck that was just built, for example from a built-in template, and opens it. */
export async function keepAndEdit(deck: Deck): Promise<void> {
  if (await attempt(deck.title, async () => { await saveDeck(deck); return true; })) { void requestPersistence(); edit(deck.id); }
}

export async function openAndEdit(file: File | undefined): Promise<void> {
  if (!file) return;
  const id = await openFile(file);
  if (id) { void requestPersistence(); edit(id); }
}

export async function startFrom(id: Id, title: string): Promise<void> {
  const deck = await attempt(title, () => deckFromTemplate(id));
  if (deck) edit(deck.id);
}

export async function rename(id: Id, title: string): Promise<void> { await attempt(title, () => renameDeck(id, title)); }

export async function copy(id: Id, title: string): Promise<void> {
  if (await attempt(title, () => duplicateDeck(id))) toast(t('Copy made.', 'ทำสำเนาแล้ว'));
}

export async function keepAsTemplate(id: Id, title: string): Promise<void> {
  const done = await attempt(title, async () => {
    const deck = await peekDeck(id);
    if (!deck) return false;
    void drawCover(withPrompts(deck), await saveAsTemplate(deck, deck.title || untitled()));
    return true;
  });
  if (done) toast(t('Saved under Your templates.', 'บันทึกไว้ในเทมเพลตของคุณแล้ว'), { tone: 'success' });
}

export async function saveToFile(id: Id, title: string): Promise<void> {
  await attempt(title, async () => {
    const deck = await peekDeck(id);
    if (!deck) return;
    let missing = 0;
    const file = await packDeck(deck, getAssetBlob, await inTime(coverOf(deck)), () => { missing++; });
    download(file, fileName(deck.title || untitled(), 'kslide'));
    if (missing) toast(t('Downloaded without {n} pictures or fonts that are missing on this device or can’t be read.', 'ดาวน์โหลดแล้ว แต่ขาดรูปหรือฟอนต์ {n} ไฟล์ที่ไม่มีในเครื่องนี้หรือเปิดอ่านไม่ได้', { n: missing }), { tone: 'error' });
  });
}

/** Messages that offer to undo, by deck. They go once the deck has left the bin some other way. */
const undos = new Map<Id, number>();
const forget = (id: Id): void => { const shown = undos.get(id); if (shown !== undefined) dismissToast(shown); undos.delete(id); };

export async function toBin(id: Id, title: string): Promise<void> {
  if (await attempt(title, async () => { await trashDeck(id); return true; })) {
    undos.set(id, toast(t('“{title}” is in the bin.', 'ย้าย “{title}” ไปถังขยะแล้ว', { title: title || untitled() }), { action: { label: t('Undo', 'เลิกทำ'), onClick: () => { void restore(id, title); } } }));
  }
}

export async function restore(id: Id, title: string): Promise<void> { forget(id); await attempt(title, () => restoreDeck(id)); }

export async function deleteForever(items: { id: Id; title: string; share?: unknown }[]): Promise<void> {
  if (!items.length) return;
  const one = items.length === 1, shared = items.some(i => i.share);
  const ok = await confirm({
    title: one ? t('Delete “{title}” for good?', 'ลบ “{title}” ถาวรไหม', { title: items[0].title || untitled() }) : t('Delete {n} items for good?', 'ลบ {n} รายการถาวรไหม', { n: items.length }),
    body: `${t('It cannot be brought back, and its earlier versions go with it.', 'กู้คืนไม่ได้ และเวอร์ชันก่อนหน้าจะหายไปด้วย')}${shared ? ` ${t('A link you shared keeps working. To stop it, restore the presentation first and turn the link off there.', 'ลิงก์ที่แชร์ไว้จะยังใช้ได้ ถ้าต้องการปิด ให้กู้คืนงานก่อนแล้วปิดลิงก์จากในงาน')}` : ''}`,
    action: one ? t('Delete', 'ลบ') : t('Delete all', 'ลบทั้งหมด'), danger: true,
  });
  if (ok) for (const { id, title } of items) if ((await attempt(title, async () => { forget(id); await deleteDeckForever(id); return true; })) === undefined) break;
}
