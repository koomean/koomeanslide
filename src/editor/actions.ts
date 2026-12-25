/** Editing commands shared by the canvas, inspector, menus and keyboard. */
import { current, isDraft } from 'immer';
import type { Animation, Deck, GroupElement, Id, Paint, Slide, SlideElement, Theme } from '../model/types';
import { cloneAnimations, cloneElements, cloneSlide, makeGroup, makeSlide, uid } from '../model/factory';
import { decompose, elementBounds, elementMatrix, findElement, multiply, resizeElement, unionRects, walk } from '../model/transform';
import { currentSlide, mutate, mutateElements, mutateSlide, select, selectSlide, selectedElements, useEditor } from './store';

const state = useEditor.getState;
const plain = <T extends object>(v: T): T => (isDraft(v) ? (current(v as never) as T) : v);

/** The list being edited: the slide's elements, or the children of the open group. */
function activeList(slide: Slide): SlideElement[] {
  const { groupId } = state();
  if (!groupId) return slide.elements;
  const found = findElement(slide, groupId);
  return found?.el.type === 'group' ? found.el.children : slide.elements;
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

/** Drops animations that point at removed elements, and references to removed animations. */
export function pruneAnimations(slide: Slide): void {
  const ids = allIds(plain(slide.elements));
  const kept = slide.animations.filter(a => ids.has(a.target) && (a.start.on !== 'object' || ids.has(a.start.elementId)));
  if (kept.length === slide.animations.length) return;
  const animIds = new Set(kept.map(a => a.id));
  for (const a of kept) if ((a.start.on === 'with' || a.start.on === 'after') && a.start.ref && !animIds.has(a.start.ref)) a.start = { on: a.start.on };
  slide.animations = kept;
}

export function deleteSelection(): void {
  const targets = selectedElements().filter(e => !e.locked).map(e => e.id);
  if (!targets.length) return;
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    for (let i = list.length - 1; i >= 0; i--) if (targets.includes(list[i].id)) list.splice(i, 1);
    const { groupId } = state();
    const group = groupId ? findElement(slide as Slide, groupId) : null;
    if (group?.el.type === 'group' && !group.el.children.length) group.list.splice(group.index, 1);
    pruneAnimations(slide as Slide);
  }, { select: [] });
}

export interface ClipData { elements: SlideElement[]; animations: Animation[] }
export function copySelection(): ClipData | null {
  const elements = selectedElements();
  if (!elements.length) return null;
  const ids = allIds(elements);
  return structuredClone({ elements, animations: currentSlide()!.animations.filter(a => ids.has(a.target)) });
}
export function pasteElements(clip: ClipData, offset = 20): Id[] {
  const { elements, ids } = cloneElements(clip.elements, false);
  for (const e of elements) { e.x += offset; e.y += offset; }
  return addElements(elements, cloneAnimations(clip.animations, ids));
}
export function duplicateSelection(offset = 20): void {
  const clip = copySelection();
  if (clip) pasteElements(clip, offset);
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
  const groups = selectedElements().filter((e): e is GroupElement => e.type === 'group');
  if (!groups.length) return;
  const freed: Id[] = [];
  mutateSlide(slide => {
    const list = activeList(slide as Slide);
    for (const g of groups) {
      const at = list.findIndex(e => e.id === g.id);
      const children = structuredClone(g.children).map(child => bake(child, g));
      freed.push(...children.map(c => c.id));
      list.splice(at, 1, ...children);
    }
    pruneAnimations(slide as Slide);
  });
  select([...freed, ...state().selection.filter(id => !groups.some(g => g.id === id))]);
}
/** Applies the group's own position, rotation, flip and opacity to a child that leaves it. */
function bake(child: SlideElement, group: GroupElement): SlideElement {
  const box = decompose(multiply(elementMatrix(group), elementMatrix(child)), child.w, child.h);
  resizeElement(child, box.w, box.h);
  return { ...child, ...box, opacity: child.opacity * group.opacity };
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
    if (next[0]) for (const a of slide.animations) if (a.target === old[0]) a.target = next[0].id;
    pruneAnimations(slide as Slide);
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
        for (const a of slide.animations) if (a.path) for (const n of a.path.nodes) for (const p of [n, n.hin, n.hout]) if (p) { p.x *= k; p.y *= k; }
      }
    }
    deck.size = { w, h };
  });
}
/** Even scaling of everything that has a size, including text, outlines and effects. */
export function scaleElement(el: SlideElement, k: number): void {
  if (el.type === 'group') for (const c of el.children) scaleElement(c, k);
  if (el.type === 'line') for (const p of [el.a, el.b, el.c1, el.c2]) if (p) { p.x *= k; p.y *= k; }
  el.x *= k; el.y *= k; el.w *= k; el.h *= k;
  if ('stroke' in el && el.stroke) el.stroke.width *= k;
  if (el.shadow) { el.shadow.dx *= k; el.shadow.dy *= k; el.shadow.blur *= k; el.shadow.spread *= k; }
  const text = el.type === 'text' || el.type === 'shape' ? el.text : undefined;
  if (text) {
    text.style.size *= k;
    text.padding = text.padding.map(p => p * k) as [number, number, number, number];
    if (text.minHeight) text.minHeight *= k;
    for (const p of text.paragraphs) { p.spaceBefore *= k; p.spaceAfter *= k; for (const r of p.runs) if (r.style?.size) r.style.size *= k; }
  }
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
