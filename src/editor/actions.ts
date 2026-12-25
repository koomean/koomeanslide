/** Editing commands shared by the canvas, inspector, menus and keyboard. */
import { current, isDraft } from 'immer';
import { scaleAnimation, scaleElement } from '../engine/scale';
import type { Animation, Deck, GroupElement, Id, Paint, Slide, SlideElement, Theme } from '../model/types';
import { cloneElements, cloneSlide, makeGroup, makeSlide, uid } from '../model/factory';
import { elementBounds, findElement, joinGroup, leaveGroup, unionRects, walk } from '../model/transform';
import { LIMITS } from '../model/validate';
import { animationsOf, keepAnimations, withCopies } from './animate/moves';
import { activeMatrix, deltaIn, elementAt, locate } from './canvas/tree';
import { currentSlide, mutate, mutateElements, mutateSlide, select, selectSlide, selectedElements, settledDeck, useEditor } from './store';

const state = useEditor.getState;
const plain = <T extends object>(v: T): T => (isDraft(v) ? (current(v as never) as T) : v);

/** The list being edited: the slide's elements, or the children of the open group. */
function activeList(slide: Slide): SlideElement[] {
  const { groupId } = state();
  if (!groupId) return slide.elements;
  const found = findElement(slide, groupId);
  return found?.el.type === 'group' ? found.el.children : slide.elements;
}

/** The open group and those around it, the outermost first. Empty when nothing is open. */
function openGroups(slide: Slide): GroupElement[] {
  const { groupId } = state(), at = groupId ? locate(slide, groupId) : null;
  return at?.el.type === 'group' ? at.path.map((_, i) => elementAt(slide, at.path.slice(0, i + 1)) as GroupElement) : [];
}

/* --------------------------------------------------------------- elements */

/** Adds on top and selects. Returns the ids. */
export function addElements(elements: SlideElement[], animations: Animation[] = []): Id[] {
  const ids = elements.map(e => e.id);
  useEditor.setState({ groupId: null, tool: { id: 'select' }, scrub: null });
  mutateSlide(slide => { slide.elements.push(...elements); slide.animations.push(...animations); }, { select: ids });
  return ids;
}

/** Puts an element in the middle of the slide, a little lower and to the right when something already sits there. */
export function placeCentred(el: SlideElement): SlideElement {
  const { deck } = state();
  const slide = currentSlide();
  if (!deck || !slide) return el;
  el.x = (deck.size.w - el.w) / 2;
  el.y = (deck.size.h - el.h) / 2;
  while (slide.elements.some(o => Math.abs(o.x - el.x) < 2 && Math.abs(o.y - el.y) < 2) && el.x < deck.size.w - 40) { el.x += 20; el.y += 20; }
  return el;
}

const allIds = (elements: SlideElement[]): Set<Id> => {
  const ids = new Set<Id>();
  walk(elements, e => { ids.add(e.id); });
  return ids;
};

/**
 * For the end of a recipe that took elements out or swapped them: their animations go, and every other one stays on its click
 * and at its time. `heirs` names elements that carry on with the animations of an old one.
 */
export function pruneAnimations(slide: Slide, heirs?: ReadonlyMap<Id, Id>): void {
  const before = settledDeck()?.slides.find(s => s.id === slide.id);
  if (before?.animations.length) slide.animations = keepAnimations(before, plain(slide).elements, heirs);
}

export function deleteSelection(): void {
  const targets = selectedElements().filter(e => !e.locked).map(e => e.id);
  if (!targets.length) return;
  mutateSlide(slide => {
    const list = activeList(slide as Slide), around = openGroups(slide as Slide);
    for (let i = list.length - 1; i >= 0; i--) if (targets.includes(list[i].id)) list.splice(i, 1);
    // A group that has nothing left goes as well.
    for (const g of around.reverse()) if (!g.children.length) { const at = findElement(slide as Slide, g.id)!; at.list.splice(at.index, 1); }
    pruneAnimations(slide as Slide);
  }, { select: [] });
  const { groupId } = state(), left = currentSlide();
  if (groupId && left && !findElement(left, groupId)) select([], null);
}

/** Elements as they look on the slide, also when they were copied out of a group, with animations that make sense on their own. */
export interface ClipData { elements: SlideElement[]; animations: Animation[] }
export function copySelection(): ClipData | null {
  const elements = structuredClone(selectedElements()), slide = currentSlide();
  if (!elements.length || !slide) return null;
  for (const group of openGroups(slide).reverse()) for (const el of elements) leaveGroup(el, group);
  return { elements, animations: structuredClone(animationsOf(slide, allIds(elements))) };
}
const depthOf = (el: SlideElement): number => (el.type === 'group' ? 1 + Math.max(0, ...el.children.map(depthOf)) : 0);
/** Goes into the open group, if there is one, and lands in the same place on the slide either way. */
export function pasteElements(clip: ClipData, offset = 20): Id[] {
  const { elements, ids } = cloneElements(clip.elements, false), slide = currentSlide();
  if (!slide) return [];
  for (const e of elements) { e.x += offset; e.y += offset; }
  const groups = openGroups(slide);
  if (groups.length + Math.max(...elements.map(depthOf)) > LIMITS.groupDepth) select([], null);
  else for (const group of groups) for (const el of elements) joinGroup(el, group);
  return addCopies(elements, clip, ids);
}
/** The copies stay beside their originals, in the same group. */
export function duplicateSelection(offset = 20): void {
  const originals = selectedElements(), slide = currentSlide();
  if (!originals.length || !slide) return;
  const { elements, ids } = cloneElements(originals, false), d = deltaIn(activeMatrix(slide, state().groupId), { x: offset, y: offset });
  for (const e of elements) { e.x += d.x; e.y += d.y; }
  addCopies(elements, { elements: originals, animations: slide.animations.filter(a => ids.has(a.target)) }, ids);
}
function addCopies(elements: SlideElement[], clip: ClipData, ids: Map<Id, Id>): Id[] {
  const made = elements.map(e => e.id);
  useEditor.setState({ tool: { id: 'select' }, scrub: null });
  mutateSlide(slide => {
    activeList(slide as Slide).push(...elements);
    slide.animations = withCopies(plain(slide as Slide), clip, ids);
  }, { select: made });
  return made;
}

/* ---------------------------------------------------------------- arrange */

export type Order = 'front' | 'forward' | 'backward' | 'back';
export function reorder(order: Order): void {
  const ids = state().selection;
  if (!ids.length) return;
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    const picked = (e: SlideElement) => ids.includes(e.id);
    if (order === 'front' || order === 'back') {
      const moved = list.filter(picked), rest = list.filter(e => !picked(e));
      list.splice(0, list.length, ...(order === 'front' ? [...rest, ...moved] : [...moved, ...rest]));
    } else if (order === 'forward') {
      for (let i = list.length - 2; i >= 0; i--) if (picked(list[i]) && !picked(list[i + 1])) [list[i], list[i + 1]] = [list[i + 1], list[i]];
    } else {
      for (let i = 1; i < list.length; i++) if (picked(list[i]) && !picked(list[i - 1])) [list[i], list[i - 1]] = [list[i - 1], list[i]];
    }
  });
}

export type Align = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
/** One element aligns to the slide (or its group); several align to each other. */
export function align(to: Align): void {
  const elements = selectedElements().filter(e => !e.locked);
  const { deck, groupId } = state();
  const slide = currentSlide();
  if (!elements.length || !deck || !slide) return;
  const group = groupId ? findElement(slide, groupId)?.el : null;
  const frame = elements.length > 1 ? unionRects(elements.map(e => elementBounds(e)))
    : group ? { x: 0, y: 0, w: group.w, h: group.h } : { x: 0, y: 0, ...deck.size };
  mutateElements(elements.map(e => e.id), el => {
    const b = elementBounds(el);
    if (to === 'left') el.x += frame.x - b.x;
    if (to === 'centerX') el.x += frame.x + frame.w / 2 - (b.x + b.w / 2);
    if (to === 'right') el.x += frame.x + frame.w - (b.x + b.w);
    if (to === 'top') el.y += frame.y - b.y;
    if (to === 'centerY') el.y += frame.y + frame.h / 2 - (b.y + b.h / 2);
    if (to === 'bottom') el.y += frame.y + frame.h - (b.y + b.h);
  });
}
/** Equal gaps between three or more elements. */
export function distribute(axis: 'x' | 'y'): void {
  const size = axis === 'x' ? 'w' : 'h';
  const items = selectedElements().filter(e => !e.locked).map(e => ({ id: e.id, b: elementBounds(e) })).sort((p, q) => p.b[axis] - q.b[axis]);
  if (items.length < 3) return;
  const first = items[0].b, last = items.at(-1)!.b;
  const gap = (last[axis] + last[size] - first[axis] - items.reduce((n, i) => n + i.b[size], 0)) / (items.length - 1);
  let at = first[axis];
  const moves = new Map(items.map(i => { const d = at - i.b[axis]; at += i.b[size] + gap; return [i.id, d]; }));
  mutateElements([...moves.keys()], el => { el[axis] += moves.get(el.id)!; });
}

export function setLocked(locked: boolean): void { mutateElements(state().selection, el => { el.locked = locked; }); }

export function groupSelection(): void {
  const elements = selectedElements();
  if (elements.length < 2) return;
  const b = unionRects(elements.map(e => elementBounds(e)));
  const group = makeGroup(structuredClone(elements).map(e => ({ ...e, x: e.x - b.x, y: e.y - b.y })), b.x, b.y, Math.max(1, b.w), Math.max(1, b.h));
  const ids = new Set(elements.map(e => e.id));
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    const top = list.reduce((at, e, i) => (ids.has(e.id) ? i : at), 0);
    list.splice(top + 1, 0, group);
    for (let i = list.length - 1; i >= 0; i--) if (ids.has(list[i].id)) list.splice(i, 1);
  }, { select: [group.id] });
}

export function ungroupSelection(): void {
  const groups = selectedElements().filter((e): e is GroupElement => e.type === 'group' && !e.locked);
  if (!groups.length) return;
  const freed: Id[] = [];
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    for (const g of groups) {
      const at = list.findIndex(e => e.id === g.id);
      const children = structuredClone(g.children);
      for (const child of children) leaveGroup(child, g);
      freed.push(...children.map(c => c.id));
      list.splice(at, 1, ...children);
    }
    pruneAnimations(slide as Slide);
  });
  select([...freed, ...state().selection.filter(id => !groups.some(g => g.id === id))]);
}

/** Replaces the selection, for example with the result of a shape operation. Animations of the first element carry over. */
export function replaceSelection(next: SlideElement[]): void {
  const old = selectedElements().map(e => e.id);
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    // The old elements go first: a new one may carry on under the id of an old one.
    const top = list.reduce((at, e, i) => (old.includes(e.id) ? i : at), -1);
    const at = list.slice(0, top + 1).filter(e => !old.includes(e.id)).length;
    for (let i = list.length - 1; i >= 0; i--) if (old.includes(list[i].id)) list.splice(i, 1);
    list.splice(at, 0, ...next);
    pruneAnimations(slide as Slide, next[0] && new Map([[old[0], next[0].id]]));
  }, { select: next.map(e => e.id) });
}

/* ----------------------------------------------------------------- slides */

export function addSlide(slide: Slide = makeSlide(), after: Id = state().slideId): Id {
  const previous = state().deck?.slides.find(s => s.id === after);
  if (previous && !slide.elements.length) slide.background = structuredClone(previous.background);
  mutate(deck => {
    const at = deck.slides.findIndex(s => s.id === after);
    deck.slides.splice(at + 1, 0, slide);
  });
  selectSlide(slide.id);
  return slide.id;
}
export function duplicateSlides(ids: Id[] = [state().slideId]): void {
  const deck = state().deck;
  if (!deck) return;
  const copies = deck.slides.filter(s => ids.includes(s.id)).map(s => cloneSlide(s));
  if (!copies.length) return;
  mutate(d => {
    const at = d.slides.reduce((n, s, i) => (ids.includes(s.id) ? i : n), 0);
    d.slides.splice(at + 1, 0, ...copies);
  });
  selectSlide(copies[0].id);
}
/** A deck always keeps at least one slide. */
export function deleteSlides(ids: Id[] = [state().slideId]): void {
  const deck = state().deck;
  if (!deck) return;
  const first = deck.slides.findIndex(s => ids.includes(s.id));
  const rest = deck.slides.filter(s => !ids.includes(s.id));
  const blank = makeSlide();
  mutate(d => {
    d.slides = d.slides.filter(s => !ids.includes(s.id));
    if (!d.slides.length) d.slides.push(blank);
  });
  if (ids.includes(state().slideId)) selectSlide(rest[Math.min(first, rest.length - 1)]?.id ?? blank.id);
}
/** Moves a slide so it ends up at index `to`. */
export function moveSlide(id: Id, to: number): void {
  mutate(deck => {
    const from = deck.slides.findIndex(s => s.id === id);
    if (from < 0 || from === to) return;
    const [slide] = deck.slides.splice(from, 1);
    deck.slides.splice(to, 0, slide);
  });
}
export function setBackground(background: Paint, all = false): void {
  const { slideId } = state();
  mutate(deck => { for (const s of deck.slides) if (all || s.id === slideId) s.background = structuredClone(background); }, { key: `bg-${all}` });
}
export function setTheme(theme: Theme): void { mutate(deck => { deck.theme = structuredClone(theme); }, { key: 'theme' }); }

/** Changes the slide size. fit scales everything evenly and centres it; keep leaves elements as they are. */
export function setSlideSize(w: number, h: number, mode: 'fit' | 'keep'): void {
  mutate(deck => {
    if (mode === 'fit') {
      const k = Math.min(w / deck.size.w, h / deck.size.h);
      const dx = (w - deck.size.w * k) / 2, dy = (h - deck.size.h * k) / 2;
      for (const slide of deck.slides) {
        for (const el of slide.elements) { scaleElement(el as SlideElement, k); el.x += dx; el.y += dy; }
        for (const a of slide.animations) scaleAnimation(a as Animation, k);
      }
      for (const g of deck.settings.guides) g.at = g.at * k + (g.axis === 'x' ? dx : dy);
      deck.settings.grid = Math.round(deck.settings.grid * k * 100) / 100;
    }
    deck.size = { w, h };
  });
}

/* ------------------------------------------------------------- animations */

/** Adds after the selected animation, or at the end, and selects it. */
export function addAnimations(animations: Animation[]): void {
  const { selectedAnims } = state();
  mutateSlide(slide => {
    const at = slide.animations.reduce((n, a, i) => (selectedAnims.includes(a.id) ? i + 1 : n), -1);
    slide.animations.splice(at < 0 ? slide.animations.length : at, 0, ...animations);
  });
  useEditor.setState({ selectedAnims: animations.map(a => a.id) });
}
export function updateAnimations(ids: Id[], recipe: (a: Animation) => void, key?: string): void {
  mutateSlide(slide => { for (const a of slide.animations) if (ids.includes(a.id)) recipe(a as Animation); }, { key });
}
export function deleteAnimations(ids: Id[]): void {
  mutateSlide(slide => {
    slide.animations = slide.animations.filter(a => !ids.includes(a.id));
    for (const a of slide.animations) if ((a.start.on === 'with' || a.start.on === 'after') && a.start.ref && ids.includes(a.start.ref)) a.start = { on: a.start.on };
  });
  useEditor.setState({ selectedAnims: [] });
}
export function duplicateAnimations(ids: Id[]): void {
  const source = currentSlide()?.animations.filter(a => ids.includes(a.id)) ?? [];
  addAnimations(structuredClone(source).map(a => ({ ...a, id: uid() })));
}
/** Moves an animation in play order so it ends up at index `to`. */
export function moveAnimation(id: Id, to: number): void {
  mutateSlide(slide => {
    const from = slide.animations.findIndex(a => a.id === id);
    if (from < 0 || from === to) return;
    const [a] = slide.animations.splice(from, 1);
    slide.animations.splice(to, 0, a);
  });
}

/** Colours the deck already uses, most frequent first, for the colour picker. */
export function deckColors(deck: Deck): string[] {
  const counts = new Map<string, number>();
  const scan = (v: unknown): void => {
    if (typeof v === 'string') { if (v[0] === '#' && (v.length === 7 || v.length === 9)) counts.set(v, (counts.get(v) ?? 0) + 1); }
    else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === 'object') Object.values(v).forEach(scan);
  };
  for (const s of deck.slides) { scan(s.background); scan(s.elements); }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
