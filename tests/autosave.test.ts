import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../src/model/types';
import { ConflictError, StorageFullError } from '../src/storage/errors';

/** What the browser would have stored: every write in order, and the writes that are still waiting. */
const writes: { id: string; title: string; x: number; thumb: boolean }[] = [], covers: string[] = [], toasts: string[] = [];
let saveDeck = async (deck: Deck, opts: { thumb?: Blob } = {}): Promise<void> => { writes.push({ id: deck.id, title: deck.title, x: deck.slides[0].elements[0].x, thumb: !!opts.thumb }); };
let refuse: (deck: Deck) => Error | null = () => null, slow = 0, meta: object | null = {};
const cover = vi.fn((deck: Deck): Promise<void> => { covers.push(deck.id); return new Promise(() => undefined); }); // never ready

vi.mock('../src/storage/db', async () => ({
  ...(await vi.importActual<object>('../src/storage/errors')),
  saveDeck: async (deck: Deck, opts?: { thumb?: Blob }) => {
    if (slow) await new Promise(r => setTimeout(r, slow));
    const error = refuse(deck);
    if (error) throw error;
    await saveDeck(deck, opts);
  },
  getDeckMeta: async () => meta, copyTitle: (title: string) => `${title} (2)`,
}));
vi.mock('../src/home/cover', () => ({ drawCover: (deck: Deck) => cover(deck) }));
vi.mock('../src/editor/panels/topbar/deckCommands', () => ({ downloadDeck: vi.fn() }));
vi.mock('../src/ui', () => ({ t: (en: string, _th: string, v: Record<string, string> = {}) => en.replace(/\{(\w+)\}/g, (_, k: string) => v[k]), toast: (text: string) => toasts.push(text) }));

const { makeDeck, makeSlide, presetShape } = await import('../src/model/factory');
const store = await import('../src/editor/store');
const { dropChanges, startAutosave } = await import('../src/editor/autosave');

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const moveTo = (x: number) => store.mutateElements(['A'], el => { el.x = x; });
const state = () => store.useEditor.getState().saveState;
const flush = () => vi.advanceTimersByTimeAsync(0);
let stop = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) }));
  writes.length = covers.length = toasts.length = 0;
  refuse = () => null; slow = 0; meta = {}; page.visibilityState = 'visible';
  store.openDeck(makeDeck({ id: 'deck', title: 'Plan', slides: [makeSlide({ elements: [presetShape('rect', 0, 0, 100, 100, { id: 'A' })] })] }));
  stop = startAutosave();
});
afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('autosave', () => {
  it('stores the slides while the cover picture never gets ready', async () => {
    for (let i = 1; i <= 20; i++) { moveTo(i); await vi.advanceTimersByTimeAsync(1800); }
    expect(writes.map(w => w.x)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(state()).toBe('saved');
    expect(covers.length).toBeGreaterThan(1);
    expect(covers.length).toBeLessThan(8);
  });
  it('never writes slides together with a picture', async () => {
    moveTo(5); await vi.advanceTimersByTimeAsync(1000);
    stop(); await flush();
    expect(writes.map(w => [w.x, w.thumb])).toEqual([[5, false]]);
  });
  it('writes the last change right after a save that is still running when the page is hidden', async () => {
    slow = 100;
    moveTo(1); await vi.advanceTimersByTimeAsync(750);
    expect(state()).toBe('saving');
    moveTo(2);
    page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(210);
    expect(writes.map(w => w.x)).toEqual([1, 2]);
    expect(state()).toBe('saved');
  });
  it('saves when the page is closed, without starting a picture then', async () => {
    moveTo(3); window.dispatchEvent(new Event('beforeunload', { cancelable: true })); await vi.advanceTimersByTimeAsync(100);
    expect([writes.map(w => w.x), covers]).toEqual([[3], []]);
    await vi.advanceTimersByTimeAsync(1000); // the person stayed after all
    expect(covers).toEqual(['deck']);
  });
  it('writes the last change on leaving, once, and puts nothing older back later', async () => {
    moveTo(7);
    stop(); await flush();
    expect(writes.map(w => w.x)).toEqual([7]);
    stop = startAutosave();
    moveTo(8); await vi.advanceTimersByTimeAsync(30_000);
    expect(writes.map(w => w.x)).toEqual([7, 8]);
  });
  it('leaves the next deck alone when a save of the last one ends late', async () => {
    slow = 1000;
    moveTo(1); await vi.advanceTimersByTimeAsync(800);
    store.openDeck(makeDeck({ id: 'other', slides: [makeSlide({ elements: [presetShape('rect', 0, 0, 100, 100, { id: 'A' })] })] }));
    stop(); stop = startAutosave();
    await vi.advanceTimersByTimeAsync(5000);
    expect(state()).toBe('saved');
  });
  it('does not store a drag that may still be cancelled', async () => {
    moveTo(168);
    store.beginGesture();
    store.updateGesture(deck => { deck.slides[0].elements[0].x = 676; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(writes.map(w => w.x)).toEqual([168]);
    store.cancelGesture();
    await vi.advanceTimersByTimeAsync(3000);
    expect([writes.at(-1)!.x, store.useEditor.getState().deck!.slides[0].elements[0].x, state()]).toEqual([168, 168, 'saved']);
    store.beginGesture();
    store.updateGesture(deck => { deck.slides[0].elements[0].x = 300; });
    store.endGesture();
    await vi.advanceTimersByTimeAsync(1000);
    expect(writes.at(-1)!.x).toBe(300);
  });
});

describe('leaving when the deck could not be written', () => {
  const conflict = async () => { refuse = deck => (deck.id === 'deck' ? new ConflictError('newer') : null); moveTo(444); await vi.advanceTimersByTimeAsync(1000); };
  it('keeps a copy when another tab saved the deck', async () => {
    await conflict();
    expect([state(), writes.length]).toEqual(['conflict', 0]);
    stop(); await flush();
    expect(writes).toEqual([{ id: expect.not.stringMatching(/^deck$/), title: 'Plan (2)', x: 444, thumb: false }]);
    expect(toasts).toEqual([expect.stringContaining('“Plan (2)”')]);
  });
  it('keeps the name when the deck was deleted, and also when the conflict only shows on leaving', async () => {
    refuse = deck => (deck.id === 'deck' ? new ConflictError('deleted') : null); meta = null;
    moveTo(9);
    stop(); await flush();
    expect(writes.map(w => [w.title, w.x])).toEqual([['Plan', 9]]);
  });
  it('makes no copy when the person chose the other version', async () => {
    await conflict();
    dropChanges();
    stop(); await flush();
    expect([writes.length, toasts.length, covers.length]).toEqual([0, 0, 0]);
  });
  it('says so when the device is full', async () => {
    refuse = () => new StorageFullError();
    moveTo(3); await vi.advanceTimersByTimeAsync(1000);
    expect(state()).toBe('full');
    stop(); await flush();
    expect(toasts).toEqual([expect.stringContaining('“Plan”')]);
  });
});
