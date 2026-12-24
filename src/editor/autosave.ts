import { useEffect } from 'react';
import { saveDeck, ConflictError, StorageFullError } from '../storage/db';
import { renderThumb } from '../exporters/images';
import { setSaveState, useEditor } from './store';

const DELAY = 700;
const THUMB_EVERY = 8000;

/** Saves shortly after each change, and at once when the page is hidden. */
export function useAutosave(): void {
  useEffect(() => {
    let timer = 0;
    let running = false;
    let savedRevision = useEditor.getState().revision;
    let lastThumb = 0;

    const save = async (): Promise<void> => {
      clearTimeout(timer);
      const { deck, revision, saveState } = useEditor.getState();
      if (!deck || running || revision === savedRevision || saveState === 'conflict') return;
      running = true;
      setSaveState('saving');
      try {
        const due = Date.now() - lastThumb > THUMB_EVERY && document.visibilityState === 'visible';
        const thumb = due ? await renderThumb(deck, 0, 480).catch(() => undefined) : undefined;
        if (thumb) lastThumb = Date.now();
        await saveDeck(deck, { thumb });
        savedRevision = revision;
        setSaveState(useEditor.getState().revision === revision ? 'saved' : 'dirty');
      } catch (error) {
        setSaveState(error instanceof ConflictError ? 'conflict' : error instanceof StorageFullError ? 'full' : 'error');
      } finally {
        running = false;
        if (useEditor.getState().saveState === 'dirty') schedule();
      }
    };
    const schedule = () => { clearTimeout(timer); timer = window.setTimeout(save, DELAY); };
    const off = useEditor.subscribe((s, old) => { if (s.revision !== old.revision) schedule(); });
    const onHide = () => { if (document.visibilityState === 'hidden') void save(); };
    const onLeave = (e: BeforeUnloadEvent) => { if (useEditor.getState().revision !== savedRevision) { void save(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
      void saveOnLeave(savedRevision);
    };
  }, []);
}

/** Leaving the editor inside the app: write the last change and a fresh cover picture. */
async function saveOnLeave(savedRevision: number): Promise<void> {
  const { deck, revision, saveState } = useEditor.getState();
  if (!deck || saveState === 'conflict') return;
  if (revision !== savedRevision) await saveDeck(deck).catch(() => undefined);
  if (revision > 0) await renderThumb(deck, 0, 480).then(thumb => saveDeck(deck, { thumb })).catch(() => undefined);
}
