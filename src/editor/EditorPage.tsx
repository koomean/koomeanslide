import { useCallback, useEffect, useRef, useState } from 'react';
import { FileQuestionMark, HardDrive } from 'lucide-react';
import { useLocation } from 'wouter';
import type { Deck, Id } from '../model/types';
import { getDeckMeta, loadDeck, restoreDeck, saveDeck } from '../storage/db';
import { StorageError } from '../storage/errors';
import { Button, Dialog, EmptyState, Spinner, t, toast, useCompact, usePhone } from '../ui';
import { dropChanges, useAutosave } from './autosave';
import { putLatePictures, useShortcuts } from './canvas';
import { DeckResources } from './panels/DeckResources';
import { DesktopLayout } from './panels/DesktopLayout';
import { DialogHost } from './panels/dialogs/DialogHost';
import { PhoneLayout } from './panels/phone/PhoneLayout';
import { PictureChooserHost } from './panels/pictures';
import { useRail } from './panels/rail/railState';
import { downloadDeck, retrySave } from './panels/topbar/deckCommands';
import { useUi } from './panels/uiStore';
import { useTabOut } from './panels/useTabOut';
import { closeDeck, openDeck, selectSlide, setSaveState, useEditor } from './store';
import './editor.css';

/** The slide that was open in each deck, so coming back from presenting or from the home screen continues there. */
const lastSlides = new Map<Id, Id>();
function rememberSlide(): void {
  const { deck, slideId } = useEditor.getState();
  if (deck) lastSlides.set(deck.id, slideId);
}
function openWhereLeft(deck: Deck): void {
  rememberSlide();
  openDeck(deck);
  const last = lastSlides.get(deck.id);
  if (last && deck.slides.some(s => s.id === last)) selectSlide(last);
}

type Phase = 'loading' | 'ready' | 'missing' | 'blocked' | 'broken';

export default function EditorPage({ id }: { id: Id }) {
  // Changing the language builds the whole page again. The deck is still in the store then, with its undo steps and the open slide.
  const [kept] = useState(() => useEditor.getState().deck?.id === id);
  const [phase, setPhase] = useState<Phase>(kept ? 'ready' : 'loading');
  /** Autosave remembers which change it wrote last, so a deck that is swapped in place needs a new session. */
  const [session, setSession] = useState(0);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    setPhase('loading');
    try {
      const deck = await loadDeck(id);
      if (turn !== latest.current) return;
      if (!deck) { setPhase('missing'); return; }
      openWhereLeft(deck);
      setSession(n => n + 1);
      setPhase('ready');
      void offerRestore(id);
    } catch (e) {
      if (turn === latest.current) setPhase(storageRefused(e) ? 'blocked' : 'broken');
    }
  }, [id]);
  useEffect(() => {
    if (!kept) void load();
    // A change that was still being saved is written once more, because the page that was saving it is gone.
    else if (['dirty', 'saving'].includes(useEditor.getState().saveState)) retrySave();
    return () => { latest.current++; };
  }, [load, kept]);

  const swap = useCallback((deck: Deck) => { openWhereLeft(deck); setSession(n => n + 1); }, []);
  if (phase === 'ready') return <Session key={session} onSwap={swap} onReload={() => { void load(); }} onKept={() => setSession(n => n + 1)} />;
  return <div className="ed-wait">{phase === 'loading' ? <Spinner label={t('Opening', 'กำลังเปิด')} /> : <Trouble phase={phase} onRetry={() => { void load(); }} />}</div>;
}

/** Some browsers refuse at once, before the storage code can turn the refusal into a StorageError. */
function storageRefused(e: unknown): boolean {
  try { if (!window.indexedDB) return true; } catch { return true; }
  return e instanceof StorageError ? e.code === 'unavailable' : (e as { name?: unknown } | null)?.name === 'SecurityError';
}

async function offerRestore(id: Id): Promise<void> {
  const meta = await getDeckMeta(id).catch(() => null);
  if (meta?.trashedAt === undefined) return;
  toast(t('This deck is in the trash.', 'งานนี้อยู่ในถังขยะ'), { duration: 10_000, action: { label: t('Restore', 'กู้คืน'), onClick: () => { void restoreDeck(id).catch(() => undefined); } } });
}

function Trouble({ phase, onRetry }: { phase: Exclude<Phase, 'loading' | 'ready'>; onRetry(): void }) {
  const [, go] = useLocation();
  const home = <Button variant={phase === 'missing' ? 'primary' : 'secondary'} onClick={() => go('/')}>{t('Go to your decks', 'ไปที่งานของคุณ')}</Button>;
  if (phase === 'missing') {
    return <EmptyState icon={FileQuestionMark} title={t('This deck isn’t on this device', 'ไม่พบงานนี้ในเครื่อง')} action={home}>{t('Decks stay in the browser they were made in. It may have been deleted, or it is in another browser or on another device.', 'งานจะเก็บไว้ในเบราว์เซอร์ที่สร้าง อาจถูกลบไปแล้ว หรืออยู่ในเบราว์เซอร์หรือเครื่องอื่น')}</EmptyState>;
  }
  return (
    <EmptyState icon={HardDrive} title={phase === 'blocked' ? t('This browser doesn’t let the page store anything', 'เบราว์เซอร์นี้ไม่อนุญาตให้เก็บข้อมูล') : t('The deck could not be opened', 'เปิดงานไม่สำเร็จ')}
      action={<div className="ed-buttons"><Button variant="primary" onClick={onRetry}>{t('Try again', 'ลองอีกครั้ง')}</Button>{home}</div>}>
      {phase === 'blocked' ? t('Allow cookies and site data for this site, or leave the private window, then try again.', 'อนุญาตคุกกี้และข้อมูลไซต์สำหรับเว็บนี้ หรือออกจากหน้าต่างส่วนตัว แล้วลองอีกครั้ง')
        : t('Nothing has been changed. Reload the page if trying again doesn’t help.', 'ข้อมูลยังอยู่ครบ หากลองอีกครั้งแล้วไม่ได้ ให้โหลดหน้านี้ใหม่')}
    </EmptyState>
  );
}

function Session({ onSwap, onReload, onKept }: { onSwap(deck: Deck): void; onReload(): void; onKept(): void }) {
  // Its cleanup writes the last change, so it has to run before the deck is closed below.
  useAutosave();
  useEffect(putLatePictures, []);
  useEffect(() => () => {
    // A new session for a swapped deck has not mounted yet, but its deck is already in the store.
    const leaving = useEditor.getState().deck;
    rememberSlide();
    queueMicrotask(() => { if (!mounted && useEditor.getState().deck === leaving) closeDeck(); });
  }, []);
  useEffect(() => { mounted++; return () => { mounted--; }; }, []);
  useEffect(() => () => { useUi.setState({ dialog: null, sheet: null, overlay: false }); useRail.setState({ picked: [], anchor: '' }); }, []);
  useShortcuts();
  useTabOut();
  useTitle();
  const phone = usePhone(), compact = useCompact();
  return (
    <DeckResources>
      {phone ? <PhoneLayout /> : <DesktopLayout compact={compact} />}
      <DialogHost onRestored={onSwap} />
      <PictureChooserHost />
      <ConflictDialog onReload={onReload} onKept={onKept} />
    </DeckResources>
  );
}
let mounted = 0;

function useTitle(): void {
  const title = useEditor(s => s.deck?.title ?? '');
  useEffect(() => {
    const before = document.title;
    return () => { document.title = before; };
  }, []);
  useEffect(() => { document.title = `${title || t('Untitled', 'ไม่มีชื่อ')} – Koo Mean Slide`; }, [title]);
}

/** The deck changed or went away in another tab. Nothing is written until the person has chosen. */
function ConflictDialog({ onReload, onKept }: { onReload(): void; onKept(): void }) {
  const [, go] = useLocation();
  const conflict = useEditor(s => s.saveState === 'conflict');
  const [gone, setGone] = useState<boolean | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!conflict) { setGone(null); return; }
    let on = true;
    void getDeckMeta(useEditor.getState().deck!.id).then(meta => { if (on) setGone(!meta); }, () => { if (on) setGone(false); });
    return () => { on = false; };
  }, [conflict]);
  if (!conflict || gone === null) return null;
  const keep = async () => {
    const { deck } = useEditor.getState();
    if (!deck) return;
    setBusy(true);
    try {
      await saveDeck(deck, { force: true });
      setSaveState('saved');
      onKept();
      if (!gone) toast(t('Your version is saved. The other one is under Earlier versions.', 'บันทึกเวอร์ชันของคุณแล้ว อีกเวอร์ชันอยู่ในเวอร์ชันก่อนหน้า'));
    } catch { retrySave(); toast(t('Your version could not be saved. Download the file to keep it.', 'บันทึกเวอร์ชันของคุณไม่สำเร็จ ดาวน์โหลดไฟล์เก็บไว้ก่อน'), { tone: 'error', action: { label: t('Download', 'ดาวน์โหลด'), onClick: () => { void downloadDeck(); } } }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={() => undefined} title={gone ? t('This deck was deleted in another tab', 'งานนี้ถูกลบในแท็บอื่น') : t('This deck was changed in another tab', 'งานนี้ถูกแก้ในแท็บอื่น')}
      description={gone ? t('What you see here is the only copy left. Keep it, or let it go.', 'ที่เห็นอยู่นี้เป็นสำเนาสุดท้าย จะเก็บไว้หรือปล่อยทิ้งก็ได้') : t('Both versions have changes. If you keep yours, the other one stays under Earlier versions.', 'ทั้งสองเวอร์ชันมีการแก้ไข หากเก็บของคุณ อีกเวอร์ชันจะอยู่ในเวอร์ชันก่อนหน้า')}
      footer={<>
        <Button disabled={busy} onClick={() => { dropChanges(); if (gone) go('/'); else onReload(); }}>{gone ? t('Let it go', 'ปล่อยทิ้ง') : t('Open the other version', 'เปิดอีกเวอร์ชัน')}</Button>
        <Button variant="primary" disabled={busy} onClick={() => { void keep(); }}>{t('Keep mine', 'เก็บของฉัน')}</Button>
      </>}>
      <Button variant="ghost" onClick={() => { void downloadDeck(); }}>{t('Download my version as a file', 'ดาวน์โหลดเวอร์ชันของฉันเป็นไฟล์')}</Button>
    </Dialog>
  );
}
