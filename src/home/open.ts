import type { ImportNote, PdfMode } from '../importers';
import type { Deck, Id } from '../model/types';
import { showOpenView } from './OpenHost';
import { groupNotes, guidance, kindOf, problemOf, titleOf, type FileKind, type Problem } from './openText';

/** What a file chooser should offer. */
export const OPEN_TYPES = '.kslide,.pptx,.pdf,.json,.txt,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';

const tell = (problem: Problem): Promise<null> => new Promise(resolve => showOpenView({ type: 'problem', problem, onClose: () => { showOpenView(null); resolve(null); } }));
const askPdfMode = (name: string): Promise<PdfMode | null> => new Promise(resolve => showOpenView({ type: 'pdf', name, onPick: mode => { showOpenView(null); resolve(mode); } }));

/** The readers are large and rarely needed, so they are loaded with the first file of their kind. */
async function read(file: File, kind: FileKind, mode: PdfMode, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<{ deck: Deck; notes: ImportNote[]; ai?: boolean }> {
  if (kind === 'kslide') {
    // An assistant writes its .kslide as plain text. The app's own files are ZIP archives.
    if (await file.slice(0, 2).text() !== 'PK') {
      const { deck, issues } = await (await import('../ai')).deckFromAnswer(await file.text(), { onPhotos: (done, all) => onProgress(done / all) });
      return { deck, notes: issues, ai: true };
    }
    const notes: ImportNote[] = [], { importDeckFile } = await import('../storage/file');
    return { deck: await importDeckFile(file, name => { notes.push({ slide: 0, code: 'picture-complex', ...(name && { detail: name }) }); }), notes };
  }
  const { importPdf, importPptx } = await import('../importers');
  return kind === 'pdf' ? importPdf(file, mode, onProgress, { signal }) : importPptx(file, onProgress, { signal });
}

let busy = false;

/**
 * Opens a .kslide, .pptx or .pdf file as a new deck and stores it. Shows its own dialogs: a question for PDFs, progress,
 * what had to change, or what went wrong. Resolves with the new deck's id, or null when nothing was opened.
 */
export async function openFile(file: File): Promise<Id | null> {
  if (busy) return null;
  busy = true;
  const stop = new AbortController();
  let slow = 0;
  try {
    const kind = await kindOf(file), advice = guidance(kind, file.name);
    if (advice) return await tell(advice);
    const mode = kind === 'pdf' ? await askPdfMode(file.name) : 'editable';
    if (!mode) return null;

    let fraction: number | null = null, shown = false, giveUp: (nothing: null) => void = () => undefined;
    const stopped = new Promise<null>(resolve => { giveUp = resolve; });
    const show = () => { shown = true; showOpenView({ type: 'progress', name: file.name, fraction, onCancel: () => { stop.abort(); giveUp(null); } }); };
    // A small file is open before anyone could read a dialog.
    slow = window.setTimeout(show, 250);
    const work = store(file, kind, mode, value => {
      fraction = Math.min(1, Math.max(fraction ?? 0, value));
      if (shown && !stop.signal.aborted) show();
    }, stop.signal);
    // The readers stop at the next slide. Whatever they made by then is dropped, and unused pictures are cleared later.
    work.catch(() => undefined);
    const opened = await Promise.race([work, stopped]);
    clearTimeout(slow);
    showOpenView(null);
    if (!opened) return null;
    const { deck, notes, ai } = opened;
    if (notes.length) await new Promise<void>(resolve => showOpenView({ type: 'notes', title: deck.title, groups: groupNotes(notes, deck.slides.length), ai, onClose: () => { showOpenView(null); resolve(); } }));
    return deck.id;
  } catch (error) {
    clearTimeout(slow);
    console.error(error);
    return await tell(problemOf(error, file.name));
  } finally {
    busy = false;
  }
}

async function store(file: File, kind: FileKind, mode: PdfMode, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<{ deck: Deck; notes: ImportNote[]; ai?: boolean } | null> {
  const result = await read(file, kind, mode, onProgress, signal);
  const [{ deleteDeckForever, saveDeck }, { drawCover }] = await Promise.all([import('../storage/db'), import('./cover')]);
  if (signal.aborted) { if (kind === 'kslide') await deleteDeckForever(result.deck.id); return null; } // our own files are stored as they are read
  const deck: Deck = { ...result.deck, title: result.deck.title.trim() || titleOf(file.name) };
  await saveDeck(deck);
  if (signal.aborted) { await deleteDeckForever(deck.id); return null; }
  void drawCover(deck);
  return { deck, notes: result.notes, ai: result.ai };
}
