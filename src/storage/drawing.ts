import type { Id } from '../model/types';

/* A deck from someone else can hold a picture or a text that keeps the browser busy for minutes. Screens that draw decks by
   themselves would then freeze on every visit. So a note is kept while a deck is being drawn. A note that is still there on
   the next visit means the drawing never came to an end, and that deck is not drawn unasked again. */

const KEY = 'ks-drawing', MOST = 50;
/** Being drawn by this tab right now. */
const running = new Set<string>();

function read(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function write(list: string[]): void {
  try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-MOST))); else localStorage.removeItem(KEY); } catch { /* then a slow deck is simply drawn again */ }
}

/** True when drawing it froze the page before. */
export const gotStuck = (id: Id): boolean => !running.has(id) && read().includes(id);

/** Call before drawing a deck that nobody asked to see. The function it returns says that it went well. */
export function beginDrawing(id: Id): () => void {
  if (!running.size && typeof addEventListener === 'function') addEventListener('pagehide', leave);
  running.add(id);
  write([...read().filter(known => known !== id), id]);
  return () => {
    if (!running.delete(id)) return;
    write(read().filter(known => known !== id));
    if (!running.size && typeof removeEventListener === 'function') removeEventListener('pagehide', leave);
  };
}

/** Someone who leaves in the middle of it has not been stuck. A frozen page never gets here. */
function leave(): void { write(read().filter(id => !running.has(id))); }
