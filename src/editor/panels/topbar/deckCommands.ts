/** Commands for the whole deck: files, copies, saving. */
import type { Deck, Id } from '../../../model/types';
import { withPrompts } from '../../../model/placeholder';
import { DeckError } from '../../../model/validate';
import { download, fileName, inTime, renderThumb } from '../../../exporters';
import { drawCover } from '../../../home/cover';
import { openFile } from '../../../home/open';
import { getAssetBlob } from '../../../storage/assets';
import { createDeck, duplicateDeck, saveAsTemplate, saveDeck } from '../../../storage/db';
import { packDeck } from '../../../storage/file';
import { t, toast } from '../../../ui';
import { settledDeck, useEditor } from '../../store';
import { DECK_TYPES, pickFiles, reportFile } from '../files';

/** Autosave starts again whenever the change counter moves. */
export const retrySave = (): void => useEditor.setState(s => ({ revision: s.revision + 1, saveState: 'dirty' }));

/** Resolves once autosave has written the latest change. False when it could not. */
export function whenSaved(timeout = 8000): Promise<boolean> {
  return new Promise(resolve => {
    const check = (state = useEditor.getState().saveState): boolean | null => (state === 'saved' ? true : state === 'dirty' || state === 'saving' ? null : false);
    const now = check();
    if (now !== null) { resolve(now); return; }
    const finish = (ok: boolean) => { off(); clearTimeout(timer); resolve(ok); };
    const off = useEditor.subscribe(s => { const ok = check(s.saveState); if (ok !== null) finish(ok); });
    const timer = setTimeout(() => finish(false), timeout);
  });
}

/** Writes the open deck now, for a page that is about to read it. Failures are left to autosave, which reports them. */
export function flushDeck(): Promise<void> {
  const { saveState } = useEditor.getState(), deck = settledDeck();
  return deck && (saveState === 'dirty' || saveState === 'saving') ? saveDeck(deck).catch(() => undefined) : Promise.resolve();
}

const failed = (e: unknown) => reportFile(e, useEditor.getState().deck?.title ?? '');

export async function newDeck(go: (id: Id) => void): Promise<void> {
  try { go((await createDeck()).id); } catch (e) { failed(e); }
}

export async function openOther(go: (id: Id) => void): Promise<void> {
  const [file] = await pickFiles(DECK_TYPES);
  if (!file) return;
  const id = await openFile(file);
  if (id) go(id);
}

export async function copyDeck(go: (id: Id) => void): Promise<void> {
  const id = useEditor.getState().deck?.id;
  if (!id) return;
  if (!(await whenSaved())) { toast(t('Your latest changes are not saved yet, so no copy was made. Try again in a moment.', 'การแก้ไขล่าสุดยังไม่ได้บันทึก จึงยังไม่ได้ทำสำเนา ลองอีกครั้งในอีกสักครู่'), { tone: 'error' }); return; }
  try {
    go(await duplicateDeck(id));
    toast(t('This is the copy. The original has not changed.', 'นี่คือสำเนา ต้นฉบับไม่เปลี่ยนแปลง'));
  } catch (e) { failed(e); }
}

export async function downloadDeck(deck: Deck | null = useEditor.getState().deck): Promise<void> {
  if (!deck) return;
  let missing = 0;
  try {
    const file = await packDeck(deck, getAssetBlob, await inTime(renderThumb(deck, 0, 480)), () => { missing++; });
    download(file, fileName(deck.title || t('Untitled', 'ไม่มีชื่อ'), 'kslide'));
    if (missing) toast(t('Downloaded without {n} pictures or fonts that are missing on this device or can’t be read.', 'ดาวน์โหลดแล้ว แต่ขาดรูปหรือฟอนต์ {n} ไฟล์ที่ไม่มีในเครื่องนี้หรือเปิดอ่านไม่ได้', { n: missing }), { tone: 'error' });
  } catch (e) {
    if (e instanceof DeckError && e.code === 'too-large') toast(t('This deck is too large for one file. Delete some slides or pictures and try again.', 'งานนี้ใหญ่เกินกว่าจะเก็บในไฟล์เดียว ลบสไลด์หรือรูปบางส่วนแล้วลองอีกครั้ง'), { tone: 'error' });
    else toast(t('The file could not be made. Try again.', 'สร้างไฟล์ไม่สำเร็จ ลองอีกครั้ง'), { tone: 'error' });
  }
}

export async function keepAsTemplate(name: string): Promise<boolean> {
  const deck = useEditor.getState().deck;
  if (!deck) return false;
  try {
    void drawCover(withPrompts(deck), await saveAsTemplate(deck, name));
    toast(t('Saved. Find it under Templates.', 'บันทึกแล้ว ดูได้ที่เทมเพลต'), { tone: 'success' });
    return true;
  } catch (e) { failed(e); return false; }
}
