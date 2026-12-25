import { useEffect } from 'react';
import { navigate } from 'wouter/use-browser-location';
import { drawCover } from '../home/cover';
import { uid } from '../model/factory';
import type { Deck } from '../model/types';
import { ConflictError, copyTitle, getDeckMeta, saveDeck, StorageFullError } from '../storage/db';
import { beginDrawing } from '../storage/drawing';
import { t, toast } from '../ui';
import { downloadDeck } from './panels/topbar/deckCommands';
import { setSaveState, settledDeck, useEditor } from './store';

const DELAY = 700;
const COVER_EVERY = 8000;
/** A page that is being closed saves as well, and must not begin a picture then. */
const COVER_DELAY = 300;

/** Saves shortly after each change, and at once when the page is hidden. */
export function useAutosave(): void {
  useEffect(startAutosave, []);
}

/** The slides are always written first and alone. The cover picture follows on its own, and no save waits for it. */
export function startAutosave(): () => void {
  let timer = 0, coverTimer = 0, running = false, again = false, stopped = false, lastCover = 0;
  let savedRevision = useEditor.getState().revision;

  const save = async (): Promise<void> => {
    clearTimeout(timer);
    const { revision, saveState } = useEditor.getState(), deck = settledDeck();
    if (!deck || stopped || revision === savedRevision || saveState === 'conflict') return;
    if (running) { again = true; return; }
    running = true;
    again = false;
    setSaveState('saving');
    let next: Parameters<typeof setSaveState>[0];
    try {
      await saveDeck(deck);
      savedRevision = revision;
      next = useEditor.getState().revision === revision ? 'saved' : 'dirty';
    } catch (error) {
      next = error instanceof ConflictError ? 'conflict' : error instanceof StorageFullError ? 'full' : 'error';
    }
    running = false;
    if (stopped) return; // the store may hold another deck by now
    setSaveState(next);
    if (next === 'dirty') { if (again) void save(); else schedule(); }
    if (next === 'saved' || next === 'dirty') { clearTimeout(coverTimer); coverTimer = window.setTimeout(() => cover(deck), COVER_DELAY); }
  };
  const cover = (deck: Deck) => {
    if (Date.now() - lastCover <= COVER_EVERY || document.visibilityState !== 'visible') return;
    lastCover = Date.now();
    freshCover(deck);
  };
  const schedule = () => { clearTimeout(timer); timer = window.setTimeout(save, DELAY); };
  const off = useEditor.subscribe((s, old) => { if (s.revision !== old.revision) schedule(); });
  const onHide = () => { if (document.visibilityState === 'hidden') void save(); };
  const onLeave = (e: BeforeUnloadEvent) => { if (useEditor.getState().revision !== savedRevision) { void save(); e.preventDefault(); } };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('beforeunload', onLeave);
  return () => {
    off();
    clearTimeout(timer);
    clearTimeout(coverTimer);
    stopped = true;
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('beforeunload', onLeave);
    void saveOnLeave(savedRevision);
  };
}

/** Someone just worked on this deck, so it can be drawn, even if it froze the page some day before. */
function freshCover(deck: Deck): void {
  beginDrawing(deck.id)();
  void drawCover(deck);
}

let dropped: Deck | null = null;
/** The person chose to go on without the changes in the open deck, so leaving it must not keep them. */
export const dropChanges = (): void => { dropped = settledDeck(); };

/** Leaving the editor inside the app: write the last change, then a fresh cover picture. */
async function saveOnLeave(savedRevision: number): Promise<void> {
  const { revision, saveState } = useEditor.getState(), deck = settledDeck();
  if (!deck || deck === dropped) return;
  try {
    if (saveState === 'conflict') { await keepCopy(deck); return; }
    if (revision !== savedRevision) await saveDeck(deck);
    if (revision > 0) freshCover(deck);
  } catch (error) {
    try { if (error instanceof ConflictError) { await keepCopy(deck); return; } } catch { /* said below */ }
    toast(t('The last changes to “{title}” could not be saved. Download the file to keep them.', 'บันทึกการแก้ไขล่าสุดของ “{title}” ไม่สำเร็จ ดาวน์โหลดไฟล์เก็บไว้ก่อน', { title: nameOf(deck) }), {
      tone: 'error', action: { label: t('Download', 'ดาวน์โหลด'), onClick: () => { void downloadDeck(deck); } },
    });
  }
}

const nameOf = (deck: Deck): string => deck.title || t('Untitled', 'ไม่มีชื่อ');

/** Another tab changed or deleted the deck, and the person left without choosing. Both versions stay. */
async function keepCopy(deck: Deck): Promise<void> {
  const gone = !(await getDeckMeta(deck.id)), title = gone ? nameOf(deck) : copyTitle(nameOf(deck)), copy: Deck = { ...deck, id: uid(16), title };
  await saveDeck(copy);
  void drawCover(copy);
  toast(gone ? t('This deck was deleted in another tab. Your version is kept as “{title}”.', 'งานนี้ถูกลบในแท็บอื่น จึงเก็บเวอร์ชันของคุณไว้ในชื่อ “{title}”', { title })
    : t('This deck was also changed in another tab. Your version is kept as a copy, “{title}”.', 'งานนี้ถูกแก้ในแท็บอื่นด้วย จึงเก็บเวอร์ชันของคุณเป็นสำเนาชื่อ “{title}”', { title }), {
    duration: 12_000, action: { label: t('Open it', 'เปิดสำเนา'), onClick: () => navigate(`/edit/${copy.id}`) },
  });
}
