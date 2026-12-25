import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { create } from 'zustand';
import type { Deck, Id, Slide, SlideElement } from '../model/types';
import { findElement } from '../model/transform';
import { fitGroups } from './groupFrames';
import { fixTextHeights } from './textHeights';

enablePatches();

export type Tool =
  | { id: 'select' }
  | { id: 'hand' }
  | { id: 'text' }
  | { id: 'shape'; preset: string }
  | { id: 'line'; kind: 'straight' | 'curve' | 'elbow'; arrow?: boolean; dash?: boolean }
  | { id: 'pen' }                                   // click for corners, drag for curves
  | { id: 'draw' }                                  // freehand
  | { id: 'nodes'; elementId: Id }                  // edit the points of a path or shape
  | { id: 'crop'; elementId: Id }
  | { id: 'motion'; elementId: Id; mode: 'pen' | 'freehand'; replaceAnimId?: Id };  // draw a motion path

export type InsertPanel = 'elements' | 'text' | 'pictures' | 'templates' | 'background' | 'theme';

export interface View { zoom: number; x: number; y: number; fit: boolean }

/** Position of the animation preview on the canvas. null shows the slide at rest, ready to edit. */
export interface Scrub { step: number; ms: number; playing: boolean }

interface HistoryEntry { patches: Patch[]; inverse: Patch[]; key?: string; at: number; before: Focus; after: Focus }
interface Focus { slideId: Id; selection: Id[] }

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'full';

export interface EditorState {
  deck: Deck | null;
  slideId: Id;
  selection: Id[];
  /** group whose children are being edited; null edits top-level elements */
  groupId: Id | null;
  /** element whose text is open in the text editor */
  editingId: Id | null;
  selectedAnims: Id[];
  tool: Tool;
  view: View;
  insertPanel: InsertPanel | null;
  inspector: 'design' | 'animate';
  bottom: 'timeline' | 'notes' | null;
  scrub: Scrub | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  saveState: SaveState;
  /** counts changes to the deck; autosave compares it */
  revision: number;
}

const HISTORY_LIMIT = 200;
const COALESCE_MS = 900;

export const useEditor = create<EditorState>(() => initialState());

function initialState(): EditorState {
  return {
    deck: null, slideId: '', selection: [], groupId: null, editingId: null, selectedAnims: [], tool: { id: 'select' },
    view: { zoom: 1, x: 0, y: 0, fit: true }, insertPanel: null, inspector: 'design', bottom: null, scrub: null,
    past: [], future: [], saveState: 'saved', revision: 0,
  };
}

const get = useEditor.getState;
const set = useEditor.setState;

export function openDeck(deck: Deck): void {
  release();
  set({ ...initialState(), deck, slideId: deck.slides[0]?.id ?? '' });
}
export function closeDeck(): void { release(); set(initialState()); }

/* ---------------------------------------------------------------- reading */

export const currentSlide = (s: EditorState = get()): Slide | undefined => s.deck?.slides.find(x => x.id === s.slideId);

/** Selected elements in stacking order, back to front. */
export function selectedElements(s: EditorState = get()): SlideElement[] {
  const slide = currentSlide(s);
  if (!slide || !s.selection.length) return [];
  const list = s.groupId ? groupChildren(slide, s.groupId) : slide.elements;
  return list.filter(e => s.selection.includes(e.id));
}
function groupChildren(slide: Slide, groupId: Id): SlideElement[] {
  const found = findElement(slide, groupId);
  return found?.el.type === 'group' ? found.el.children : slide.elements;
}

/* ---------------------------------------------------------------- changing */

type DeckRecipe = (deck: Draft<Deck>) => void;
const focus = (s: EditorState): Focus => ({ slideId: s.slideId, selection: s.selection });

function change(base: Deck, recipe: DeckRecipe): [Deck, Patch[], Patch[]] {
  const [next, patches, inverse] = produceWithPatches(base, d => { recipe(d); });
  if (!patches.length) return [base, [], []];
  const [fixed, morePatches, moreInverse] = produceWithPatches(next, d => {
    fixTextHeights(base, next, d);
    d.updatedAt = Date.now();
  });
  const [fitted, lastPatches, lastInverse] = produceWithPatches(fixed, d => { fitGroups(base, next, fixed, d); });
  return [fitted, [...patches, ...morePatches, ...lastPatches], [...lastInverse, ...moreInverse, ...inverse]];
}

function push(entry: HistoryEntry, past: HistoryEntry[]): HistoryEntry[] {
  return [...past.slice(-(HISTORY_LIMIT - 1)), entry];
}

/**
 * The one way to edit the deck. The recipe gets an Immer draft.
 * Calls that share a key within a short time become one undo step, for sliders and typing.
 * While a gesture runs, the recipe is applied to the deck as it was when the gesture began.
 */
export function mutate(recipe: DeckRecipe, options: { key?: string; select?: Id[]; slideId?: Id } = {}): void {
  const s = get();
  if (!s.deck) return;
  if (gesture) { updateGesture(recipe); return; }
  const [deck, patches, inverse] = change(s.deck, recipe);
  const nextFocus: Focus = { slideId: options.slideId ?? s.slideId, selection: options.select ?? s.selection };
  if (!patches.length) {
    if (options.select || options.slideId) set({ slideId: nextFocus.slideId, selection: nextFocus.selection });
    return;
  }
  const last = s.past.at(-1);
  const now = Date.now();
  const merge = options.key !== undefined && last?.key === options.key && now - last.at < COALESCE_MS && !s.future.length;
  const past = merge
    ? [...s.past.slice(0, -1), { ...last, patches: [...last.patches, ...patches], inverse: [...inverse, ...last.inverse], at: now, after: nextFocus }]
    : push({ patches, inverse, key: options.key, at: now, before: focus(s), after: nextFocus }, s.past);
  set({ deck, past, future: [], slideId: nextFocus.slideId, selection: nextFocus.selection, revision: s.revision + 1, saveState: 'dirty' });
}

/** Shorthand for edits on the slide that is open. */
export function mutateSlide(recipe: (slide: Draft<Slide>, deck: Draft<Deck>) => void, options: { key?: string; select?: Id[] } = {}): void {
  const { slideId } = get();
  mutate(deck => {
    const slide = deck.slides.find(x => x.id === slideId);
    if (slide) recipe(slide, deck);
  }, options);
}

/** Edits elements by id anywhere in the open slide, inside groups too. */
export function mutateElements(ids: Id[], recipe: (el: Draft<SlideElement>) => void, options: { key?: string; select?: Id[] } = {}): void {
  mutateSlide(slide => {
    for (const id of ids) {
      const found = findElement(slide as Slide, id);
      if (found) recipe(found.el as Draft<SlideElement>);
    }
  }, options);
}

/* --------------------------------------------------------------- gestures */

interface Gesture { base: Deck; patches: Patch[]; inverse: Patch[]; before: Focus }
let gesture: Gesture | null = null;

/** Starts a drag. Each update is computed from the state at this moment, so movement never accumulates rounding. */
export function beginGesture(): void {
  const s = get();
  if (s.deck) gesture = { base: s.deck, patches: [], inverse: [], before: focus(s) };
}
export const inGesture = (): boolean => gesture !== null;
/** The deck without a drag that is still going on, which may yet be cancelled. `revision` counts the changes in this one. */
export const settledDeck = (): Deck | null => gesture?.base ?? get().deck;

let waiting: (() => void)[] = [];
/**
 * Resolves once no drag is running. Whoever changes the deck after waiting for a file, a font or the clipboard waits for
 * this as well: the next step of a drag starts from the deck as it was before, and would take the change away again.
 */
export const gestureOver = (): Promise<void> => (gesture ? new Promise(resolve => { waiting.push(resolve); }) : Promise.resolve());
function release(): void { gesture = null; for (const go of waiting.splice(0)) go(); }

export function updateGesture(recipe: DeckRecipe): void {
  if (!gesture) return;
  const [deck, patches, inverse] = change(gesture.base, recipe);
  gesture.patches = patches;
  gesture.inverse = inverse;
  set({ deck });
}

/** Ends the drag as one undo step. Nothing is recorded when nothing changed. */
export function endGesture(): void {
  const g = gesture;
  release();
  if (!g || !g.patches.length) return;
  const s = get();
  set({
    past: push({ patches: g.patches, inverse: g.inverse, at: Date.now(), before: g.before, after: focus(s) }, s.past),
    future: [], revision: s.revision + 1, saveState: 'dirty',
  });
}

export function cancelGesture(): void {
  if (gesture) set({ deck: gesture.base });
  release();
}

/* ---------------------------------------------------------------- history */

function restore(deck: Deck, f: Focus, s: EditorState): Partial<EditorState> {
  const slideId = deck.slides.some(x => x.id === f.slideId) ? f.slideId : deck.slides[0]?.id ?? '';
  const slide = deck.slides.find(x => x.id === slideId);
  const found = slide ? f.selection.flatMap(id => findElement(slide, id) ?? []) : [], [first] = found;
  // The group the selection sits in may have been closed since, and what is selected has to be within reach.
  const groupId = first ? first.parent?.id ?? null : s.groupId && slide && findElement(slide, s.groupId) ? s.groupId : null;
  const selection = found.filter(x => x.parent === first.parent).map(x => x.el.id);
  const tool = 'elementId' in s.tool ? { id: 'select' as const } : s.tool;
  return { deck, slideId, selection, groupId, editingId: null, tool, revision: s.revision + 1, saveState: 'dirty', scrub: null };
}

export function undo(): void {
  const s = get();
  const entry = s.past.at(-1);
  if (!entry || !s.deck || gesture) return;
  set({ ...restore(applyPatches(s.deck, entry.inverse), entry.before, s), past: s.past.slice(0, -1), future: [entry, ...s.future] });
}
export function redo(): void {
  const s = get();
  const entry = s.future[0];
  if (!entry || !s.deck || gesture) return;
  set({ ...restore(applyPatches(s.deck, entry.patches), entry.after, s), past: [...s.past, entry], future: s.future.slice(1) });
}

/** A correction that is no edit of its own, such as new text heights when a font arrives late. It is undone together with the last step. */
export function correct(...recipes: ((deck: Deck, draft: Draft<Deck>) => void)[]): void {
  const s = get();
  if (!s.deck) return;
  let deck = s.deck;
  const patches: Patch[] = [], inverse: Patch[] = [];
  for (const recipe of recipes) {
    const now = deck, [next, forward, back] = produceWithPatches(now, d => { recipe(now, d); });
    deck = next; patches.push(...forward); inverse.unshift(...back);
  }
  if (!patches.length) return;
  const last = s.past.at(-1);
  set({ deck, ...(last && { past: [...s.past.slice(0, -1), { ...last, patches: [...last.patches, ...patches], inverse: [...inverse, ...last.inverse] }] }) });
}

/* ---------------------------------------------------------- view and focus */

export function selectSlide(slideId: Id): void {
  if (get().slideId !== slideId) set({ slideId, selection: [], groupId: null, editingId: null, selectedAnims: [], scrub: null, tool: { id: 'select' } });
}
export function select(ids: Id[], groupId: Id | null = get().groupId): void {
  set({ selection: ids, groupId, editingId: null });
}
export function setTool(tool: Tool): void {
  set({ tool, editingId: null, scrub: null, ...(tool.id === 'select' || 'elementId' in tool ? {} : { selection: [] }) });
}
export const setView = (view: Partial<View>): void => set(s => ({ view: { ...s.view, ...view } }));
export const setPanel = (patch: Partial<Pick<EditorState, 'insertPanel' | 'inspector' | 'bottom'>>): void => set(patch);
export const setScrub = (scrub: Scrub | null): void => set({ scrub });
export const editText = (editingId: Id | null): void => set(editingId ? { editingId, selection: [editingId], scrub: null } : { editingId });
export const selectAnims = (selectedAnims: Id[]): void => set({ selectedAnims });
export const setSaveState = (saveState: SaveState): void => set({ saveState });

