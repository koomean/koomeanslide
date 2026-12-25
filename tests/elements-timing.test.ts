import { beforeEach, describe, expect, it } from 'vitest';
import { buildTimeline, type Step, type Timeline } from '../src/engine';
import { copySelection, deleteSelection, duplicateSelection, pasteElements, replaceSelection, ungroupSelection } from '../src/editor/actions';
import { animationsOf } from '../src/editor/animate/moves';
import { currentSlide, mutateSlide, openDeck, select, undo, useEditor } from '../src/editor/store';
import { makeAnimation, makeDeck, makeGroup, makeSlide, makeText, presetShape } from '../src/model/factory';
import { walk } from '../src/model/transform';
import type { Animation, AnimStart, Id, Slide, SlideElement } from '../src/model/types';

/*
 * The rule: deleting, ungrouping, replacing or copying elements never changes on which click another animation plays, nor when
 * within that click. The engine's own timeline is the judge.
 */

const anim = (id: Id, target: Id, start: AnimStart, over: Partial<Animation> = {}): Animation => ({ ...makeAnimation(target, { cls: 'entrance', effect: 'fade', duration: 1000 }), id, start, ...over });
const box = (id: Id): SlideElement => ({ ...presetShape('rect', 10, 10, 100, 100), id });
const show = (slide: Slide): Slide => { openDeck(makeDeck({ slides: [slide] })); return currentSlide()!; };
const round = (ms: number) => Math.round(ms * 100) / 100 + 0;

/** Every click as the animations in it with their starts, in play order, for the ones that are asked about. Clicks with none of them are left out. */
function story(tl: Timeline, who: (a: Animation) => string | null) {
  const read = (steps: Step[]) => steps.map(s => s.items.flatMap(i => { const name = who(i.anim); return name === null ? [] : [`${name}@${round(i.start)}`]; }).sort());
  const [auto, ...clicks] = read(tl.steps);
  return { auto, clicks: clicks.filter(c => c.length), objects: tl.sequences.map(q => ({ on: q.elementId, clicks: read(q.steps).filter(c => c.length) })).filter(q => q.clicks.length).sort((a, b) => a.on.localeCompare(b.on)) };
}
const plays = (slide: Slide) => story(buildTimeline(slide), a => a.id);
const idsIn = (elements: SlideElement[]): Set<Id> => { const out = new Set<Id>(); walk(elements, el => { out.add(el.id); }); return out; };

function seeded(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
/** Three loose shapes and two groups, one of them in the other, with animations of every start type, forward references and circles included. */
function randomSlide(random: () => number): Slide {
  const words = { ...box('w'), text: { ...makeText('one two three') } } as SlideElement;
  const inner = { ...makeGroup([box('d'), box('e')], 0, 0, 200, 200), id: 'h' }, outer = { ...makeGroup([box('c'), inner], 300, 100, 300, 300), id: 'g' };
  const targets = ['a', 'b', 'w', 'c', 'd', 'e', 'g', 'h'], pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)];
  const names = Array.from({ length: 1 + Math.floor(random() * 9) }, (_, i) => `n${i}`);
  return makeSlide({
    elements: [box('a'), box('b'), words, outer],
    animations: names.map((id, i) => {
      const r = random(), ref = random() < 0.5 ? undefined : random() < 0.7 ? names[Math.floor(random() * Math.max(1, i))] : pick(names);
      const start: AnimStart = r < 0.28 ? { on: 'click' } : r < 0.4 ? { on: 'object', elementId: pick(targets) } : { on: r < 0.72 ? 'with' : 'after', ...(ref && ref !== id && { ref }) };
      return anim(id, pick(targets), start, {
        delay: Math.floor(random() * 13) * 100 - 200, duration: 100 + Math.floor(random() * 10) * 100,
        ...(random() < 0.2 && { split: { by: pick(['word', 'letter', 'paragraph'] as const), stagger: 40, order: 'forward' as const } }), ...(random() < 0.1 && { autoReverse: true }),
      });
    }),
  });
}
const ROUNDS = 1500;
const tell = (s: Slide, ...more: unknown[]) => JSON.stringify([s.animations.map(a => [a.id, a.target, a.start, a.delay, a.split?.by]), ...more]);

describe('other animations stay where they are', () => {
  beforeEach(() => { useEditor.setState({ groupId: null }); });
  /** Runs an edit on many slides and compares what is left with the same animations before. */
  function check(seed: number, edit: (slide: Slide, random: () => number) => { note: unknown; heirs?: Map<Id, Id> } | null): void {
    const random = seeded(seed);
    let changed = 0;
    for (let round = 0; round < ROUNDS; round++) {
      const before = show(randomSlide(random)), done = edit(before, random), after = currentSlide()!;
      if (!done) continue;
      const here = idsIn(after.elements), heir = (id: Id) => done.heirs?.get(id) ?? id;
      const stays = new Set(before.animations.filter(a => here.has(heir(a.target))).map(a => a.id)), tl = buildTimeline(before);
      // What a click on a removed object started cannot play any more.
      for (const q of tl.sequences) if (!here.has(heir(q.elementId))) for (const s of q.steps) for (const i of s.items) stays.delete(i.anim.id);
      const wanted = story(tl, a => (stays.has(a.id) ? a.id : null));
      for (const q of wanted.objects) q.on = heir(q.on);
      expect(plays(after), tell(before, done.note)).toEqual({ ...wanted, objects: wanted.objects.sort((a, b) => a.on.localeCompare(b.on)) });
      if (stays.size < before.animations.length) changed++;
      undo();
      expect(currentSlide()).toEqual(before);
    }
    expect(changed).toBeGreaterThan(ROUNDS / 5);
  }
  const some = (random: () => number, from: Id[]) => from.filter(() => random() < 0.4);

  it('after deleting on the slide', () => check(3, (_, random) => {
    const gone = some(random, ['a', 'b', 'w', 'g']);
    select(gone, null); deleteSelection();
    return gone.length ? { note: gone } : null;
  }));
  it('after deleting in a group, down to the last one', () => check(5, (_, random) => {
    const deep = random() < 0.5, gone = some(random, deep ? ['d', 'e'] : ['c', 'h']);
    select(gone, deep ? 'h' : 'g'); deleteSelection();
    if (gone.length === 2) expect(useEditor.getState().groupId).toBeNull();
    return gone.length ? { note: gone } : null;
  }));
  it('after ungrouping', () => check(7, (_, random) => {
    if (random() < 0.5) select(['g', 'a'], null); else select(['h'], 'g');
    ungroupSelection();
    return { note: 'ungroup' };
  }));
  it('after replacing', () => check(11, (_, random) => {
    const old = some(random, ['a', 'b', 'w', 'g']), next = box('new');
    if (!old.length) return null;
    select(old, null); replaceSelection([next]);
    return { note: old, heirs: new Map([[old[0], 'new']]) };
  }));

  /** Copies must play together with their originals, and nobody else may notice. */
  function checkCopies(seed: number, copy: () => void): void {
    const random = seeded(seed);
    for (let round = 0; round < ROUNDS; round++) {
      const before = show(randomSlide(random)), inside = random() < 0.4, picked = some(random, inside ? ['c', 'h'] : ['a', 'b', 'w', 'g']);
      if (!picked.length) continue;
      select(picked, inside ? 'g' : null);
      copy();
      const after = currentSlide()!, old = idsIn(before.elements), was = new Set(before.animations.map(a => a.id));
      expect(story(buildTimeline(after), a => (was.has(a.id) ? a.id : null)), tell(before, picked)).toEqual(plays(before));
      // Take the originals of what was copied and every copy, both by the place of their element, and compare the two.
      const originals = new Map<Id, Id>(), order: Id[] = [];
      walk(before.elements.length ? find(before, picked) : [], el => { order.push(el.id); });
      walk(find(after, useEditor.getState().selection), (el, _p) => { originals.set(el.id, order[originals.size]); });
      expect([...originals.keys()].every(id => !old.has(id))).toBe(true);
      const copied = new Set(order), nameOf = (a: Animation) => `${a.duration}${a.cls}`;
      const left = story(buildTimeline(before), a => (copied.has(a.target) ? `${a.target} ${nameOf(a)}` : null));
      const right = story(buildTimeline(after), a => (originals.has(a.target) ? `${originals.get(a.target)} ${nameOf(a)}` : null));
      // A copied trigger starts the copies; any other object starts both.
      expect({ ...right, objects: right.objects.map(q => ({ ...q, on: originals.get(q.on) ?? q.on })).sort((a, b) => a.on.localeCompare(b.on)) }, tell(before, picked, after.animations)).toEqual(left);
      undo();
      expect(currentSlide()).toEqual(before);
    }
  }
  it('after duplicating', () => checkCopies(13, () => duplicateSelection()));
  it('after copying and pasting on the same slide', () => checkCopies(17, () => { pasteElements(copySelection()!); }));

  it('after pasting on another slide, where the copies keep their own order and times', () => {
    const random = seeded(19);
    for (let round = 0; round < ROUNDS; round++) {
      const source = show(randomSlide(random)), picked = some(random, ['a', 'b', 'w', 'g']);
      if (!picked.length) continue;
      select(picked, null);
      const clip = copySelection()!, own = plays({ ...source, elements: clip.elements, animations: clip.animations });
      const target = randomSlide(random);
      for (const a of target.animations) a.id += 'x';
      for (const a of target.animations) if ('ref' in a.start && a.start.ref) a.start.ref += 'x';
      const before = show(target), was = new Set(before.animations.map(a => a.id));
      pasteElements(clip);
      const after = currentSlide()!, tl = buildTimeline(after);
      expect(story(tl, a => (was.has(a.id) ? a.id : null)), tell(before)).toEqual(plays(before));
      const count = (s: ReturnType<typeof story>) => ({ auto: s.auto.map(t => t.split('@')[1]).sort(), clicks: s.clicks.map(c => c.map(t => t.split('@')[1]).sort()) });
      expect(count(story(tl, a => (was.has(a.id) ? null : a.id))), tell(before, clip.animations)).toEqual(count(own));
      // The new clicks come last.
      const steps = tl.steps.slice(1).map(s => s.items.some(i => !was.has(i.anim.id)));
      expect(steps.indexOf(true) === -1 || steps.slice(steps.indexOf(true)).every(Boolean)).toBe(true);
    }
  });
});

describe('the reported cases', () => {
  it('gives the click to the next one when the first of a click is deleted', () => {
    show(makeSlide({ elements: [box('a'), box('b'), box('c')], animations: [anim('A', 'a', { on: 'click' }), anim('B', 'b', { on: 'with' }, { delay: 300 }), anim('C', 'c', { on: 'click' })] }));
    select(['a'], null); deleteSelection();
    expect(plays(currentSlide()!)).toEqual({ auto: [], clicks: [['B@300'], ['C@0']], objects: [] });
  });
  it('lets a copy of an element that comes by itself come by itself', () => {
    show(makeSlide({ elements: [box('a'), box('b')], animations: [anim('A', 'a', { on: 'with' }), anim('B', 'b', { on: 'click' })] }));
    select(['a'], null); duplicateSelection();
    const { auto, clicks } = plays(currentSlide()!);
    expect([auto.length, clicks]).toEqual([2, [['B@0']]]);
  });
  it('takes what a deleted button started along, with all that followed it', () => {
    show(makeSlide({ elements: [box('a'), box('b'), box('c')], animations: [anim('X', 'c', { on: 'click' }), anim('A', 'b', { on: 'object', elementId: 'a' }), anim('B', 'c', { on: 'after' })] }));
    select(['a'], null); deleteSelection();
    expect(plays(currentSlide()!)).toEqual({ auto: [], clicks: [['X@0']], objects: [] });
  });
  it('makes an ordinary click of one on an object that was not copied', () => {
    const slide = makeSlide({ elements: [box('a'), box('b')], animations: [anim('A', 'b', { on: 'object', elementId: 'a' })] });
    expect(animationsOf(slide, new Set(['b']))[0].start).toEqual({ on: 'click' });
    expect(animationsOf(slide, new Set(['a', 'b']))[0].start).toEqual({ on: 'object', elementId: 'a' });
  });
  it('pastes what was copied when the original has changed since, in the place the original has now', () => {
    show(makeSlide({ elements: [box('a'), box('b')], animations: [anim('B', 'b', { on: 'click' }), anim('A', 'a', { on: 'click' })] }));
    select(['a'], null); const clip = copySelection()!;
    mutateSlide(s => { s.animations[1].effect = 'fly'; s.animations[1].start = { on: 'with' }; s.animations[1].delay = 200; });
    pasteElements(clip);
    const { animations } = currentSlide()!, made = animations.find(a => !['A', 'B'].includes(a.id))!;
    expect([animations.find(a => a.id === 'A')!.effect, made.effect]).toEqual(['fly', 'fade']);
    expect(plays(currentSlide()!).clicks).toEqual([['A@200', 'B@0', `${made.id}@200`].sort()]);
  });
  it('keeps "after previous" between copies', () => {
    show(makeSlide({ elements: [box('a'), box('b'), box('c')], animations: [anim('A', 'a', { on: 'click' }), anim('B', 'b', { on: 'after' }), anim('C', 'c', { on: 'click' })] }));
    select(['a', 'b'], null); duplicateSelection();
    const made = currentSlide()!.animations.filter(a => !['A', 'B', 'C'].includes(a.id));
    expect(made.map(a => a.start.on)).toEqual(['with', 'after']);
  });
});

/** The picked elements themselves, wherever they are. */
function find(slide: Slide, ids: Id[]): SlideElement[] {
  const out: SlideElement[] = [];
  walk(slide.elements, el => { if (ids.includes(el.id)) out.push(el); });
  return out;
}
