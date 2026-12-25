import { beforeEach, describe, expect, it, vi } from 'vitest';
import { align, copySelection, deleteSelection, distribute, duplicateSelection, pasteElements, replaceSelection, ungroupSelection } from '../src/editor/actions';
import { locate, refitAncestors } from '../src/editor/canvas/tree';
import { moveTo, placeOf } from '../src/editor/inspector/ArrangeSection';
import { correct, currentSlide, mutateElements, mutateSlide, openDeck, redo, select, undo, useEditor } from '../src/editor/store';
import { makeDeck, makeGroup, makeSlide, makeTextElement, makeText, presetShape } from '../src/model/factory';
import { corners, elementBounds, joinGroup, leaveGroup, unionRects } from '../src/model/transform';
import type { GroupElement, Id, Pt, Slide, SlideElement } from '../src/model/types';
import { LIMITS } from '../src/model/validate';

vi.mock('../src/ui', () => ({ t: (en: string) => en }));
vi.mock('../src/editor/inspector/lineKind', () => ({ refitLine: () => {} }));
vi.mock('../src/editor/inspector/useSelected', () => ({ edit: () => {} }));

const box = (id: Id, x: number, y: number, w = 100, h = 60, over: Partial<SlideElement> = {}): SlideElement => ({ ...presetShape('rect', x, y, w, h), id, ...over } as SlideElement);
const group = (id: Id, children: SlideElement[], over: Partial<GroupElement> = {}): GroupElement => ({ ...makeGroup(children, 600, 300, 300, 160), id, ...over });
const show = (...elements: SlideElement[]) => openDeck(makeDeck({ slides: [makeSlide({ elements })] }));
const top = () => currentSlide()!.elements;
const g = () => top().find((e): e is GroupElement => e.type === 'group')!;
/** Where the corners of an element are on the slide, in its own order, so a turn or a flip shows as well. */
const onSlide = (id: Id): Pt[] => { const at = locate(currentSlide()!, id)!; return corners(at.el, at.parent); };
const near = (a: Pt[], b: Pt[], d = { x: 0, y: 0 }) => a.forEach((p, i) => { expect(p.x + d.x).toBeCloseTo(b[i].x, 3); expect(p.y + d.y).toBeCloseTo(b[i].y, 3); });
const fits = (el: GroupElement) => { const b = unionRects(el.children.map(c => elementBounds(c))); expect([b.x, b.y, b.w - el.w, b.h - el.h].map(v => Math.abs(v) < 0.02)).toEqual([true, true, true, true]); };

/** Groups turned, flipped, slanted and in each other. */
const LOOKS: Partial<GroupElement>[] = [{}, { rotation: 90 }, { rotation: 200, flipX: true }, { flipY: true, rotation: -30 }, { flipX: true, flipY: true }, { rotation: 25, skewX: 20 }, { flipX: true, skewY: -15 }];
const CHILDREN: Partial<SlideElement>[] = [{}, { rotation: 45 }, { flipX: true, rotation: 170 }, { skewX: 15, rotation: -100, flipY: true }];
const each = (run: (outer: Partial<GroupElement>, child: Partial<SlideElement>) => void) => { for (const o of LOOKS) for (const c of CHILDREN) run(o, c); };
const nested = (o: Partial<GroupElement>, c: Partial<SlideElement>) => show(group('o', [box('z', 0, 0), { ...group('g', [box('a', 0, 0, 100, 60, c), box('b', 200, 100)], { x: 120, y: 50, rotation: 15, flipX: true }) }], o));

beforeEach(() => useEditor.setState({ groupId: null }));

describe('copies of something in a group', () => {
  it('duplicate stays in the group, a little to the side as seen on the slide', () => each((o, c) => {
    nested(o, c); select(['a'], 'g');
    const was = onSlide('a'); duplicateSelection(20);
    const [copy] = useEditor.getState().selection;
    expect([useEditor.getState().groupId, locate(currentSlide()!, copy)!.path.length]).toEqual(['g', 3]);
    near(was, onSlide(copy), { x: 20, y: 20 }); near(was, onSlide('a'));
  }));
  it('paste on the slide lands where the original is seen, with its turn, flip and opacity', () => each((o, c) => {
    nested({ ...o, opacity: 0.5 }, { ...c, opacity: 0.8 }); select(['a'], 'g');
    const was = onSlide('a'), clip = copySelection()!;
    select([], null); const [copy] = pasteElements(clip, 0);
    expect(locate(currentSlide()!, copy)!.path.length).toBe(1);
    near(was, onSlide(copy)); expect(locate(currentSlide()!, copy)!.el.opacity).toBeCloseTo(0.4);
  }));
  it('paste goes into the open group and lands in the same place there', () => each((o, c) => {
    nested({ ...o, opacity: 0.5 }, { ...c, opacity: 0.8 }); select(['a'], 'g');
    const was = onSlide('a'), [copy] = pasteElements(copySelection()!, 0);
    expect(locate(currentSlide()!, copy)!.path.length).toBe(3);
    near(was, onSlide(copy)); expect(locate(currentSlide()!, copy)!.el.opacity).toBeCloseTo(0.8);
  }));
  it('what is cut from a group can be put back', () => each((o, c) => {
    nested(o, c); select(['a'], 'g');
    const was = onSlide('a'), clip = copySelection()!; deleteSelection();
    const [copy] = pasteElements(clip, 0);
    near(was, onSlide(copy)); fits(locate(currentSlide()!, 'g')!.el as GroupElement);
  }));
  it('leaves the open group when it would get too deep for a file', () => {
    let inner: SlideElement = box('a', 0, 0);
    for (let i = LIMITS.groupDepth; i > 0; i--) inner = group(`g${i}`, [inner, box(`b${i}`, 200, 100)]);
    show(inner, group('other', [box('q', 0, 0), box('r', 200, 100)], { x: 0, y: 0 }));
    select(['other'], null); const clip = copySelection()!; select(['a'], `g${LIMITS.groupDepth}`);
    const [copy] = pasteElements(clip);
    expect([useEditor.getState().groupId, locate(currentSlide()!, copy)!.path.length]).toEqual([null, 1]);
  });
  it('keeps plain numbers when an element goes out and in again', () => {
    const el = box('a', 10, 20, 100, 60, { rotation: 30, flipX: true }), around = group('g', [], { rotation: 90, flipY: true });
    const child = structuredClone(el); leaveGroup(child, around);
    expect([child.rotation, child.flipX, child.flipY, child.w, child.h]).toEqual([60, true, true, 100, 60]);
    joinGroup(child, around);
    expect([child.rotation, child.flipX, child.flipY]).toEqual([30, true, false]);
    expect(child.x).toBeCloseTo(10); expect(child.y).toBeCloseTo(20);
  });
});

describe('undo', () => {
  it('opens the group that holds what is selected again', () => {
    show(group('g', [box('a', 0, 0), box('b', 200, 100)]), box('z', 0, 0));
    select(['a'], 'g'); mutateElements(['a'], el => { el.x += 10; });
    select(['z'], null); undo();
    expect([useEditor.getState().selection, useEditor.getState().groupId]).toEqual([['a'], 'g']);
    select(['z'], null); mutateElements(['z'], el => { el.x += 10; });
    select(['a'], 'g'); undo();
    expect([useEditor.getState().selection, useEditor.getState().groupId]).toEqual([['z'], null]);
  });
  it('takes a correction back together with the edit before it', () => {
    show(box('z', 0, 0)); const before = currentSlide();
    mutateElements(['z'], el => { el.x = 10; });
    correct((_, d) => { d.slides[0].elements[0].h = 75; }, (now, d) => { d.slides[0].elements[0].w = now.slides[0].elements[0].h * 2; });
    const after = currentSlide(); expect(after!.elements[0]).toMatchObject({ x: 10, h: 75, w: 150 });
    expect(useEditor.getState().past).toHaveLength(1);
    undo(); expect(currentSlide()).toEqual(before);
    redo(); expect(currentSlide()).toEqual(after);
  });
});

describe('the frame of a group', () => {
  const three = (o: Partial<GroupElement> = {}) => show(group('g', [box('a', 0, 0), box('b', 200, 100), box('c', 250, 0, 50, 50)], o));
  it('fits after aligning, so the group then aligns by what one sees', () => {
    three(); select(['a', 'b', 'c'], 'g'); align('left'); fits(g());
    select(['g'], null); align('right');
    expect(Math.max(...['a', 'b', 'c'].flatMap(id => onSlide(id).map(p => p.x)))).toBeCloseTo(1280);
  });
  it('fits after every kind of edit inside, and nothing else moves', () => {
    for (const o of LOOKS) for (const run of [
      () => { select(['b'], 'g'); deleteSelection(); }, () => { select(['a', 'b', 'c'], 'g'); distribute('x'); }, () => { select(['b'], 'g'); duplicateSelection(); },
      () => { select(['b', 'c'], 'g'); replaceSelection([box('n', 10, 40)]); }, () => { select(['b'], 'g'); mutateElements(['b'], el => { el.rotation = 30; el.w = 260; }); },
    ]) {
      three(o); const was = onSlide('a'), before = currentSlide();
      run(); fits(g()); if (run.toString().includes("['b'")) near(was, onSlide('a'));
      undo(); expect(currentSlide()).toEqual(before);
    }
  });
  it('fits around groups in groups', () => {
    nested({ rotation: 90 }, {}); select(['b'], 'g'); const was = onSlide('z');
    deleteSelection(); fits(g()); fits(locate(currentSlide()!, 'g')!.el as GroupElement); near(was, onSlide('z'));
  });
  it('keeps the size it is given as a whole, and an outer edit leaves a loose frame alone', () => {
    show(group('g', [box('a', 20, 20), box('b', 100, 80)])); select(['g'], null);
    mutateElements(['g'], el => { el.x += 40; el.rotation = 10; });
    expect([g().w, g().h]).toEqual([300, 160]);
  });
  it('grows with a text in it', () => {
    const text = { ...makeTextElement(makeText('one'), 0, 0, 200, 40), id: 't' };
    show(group('g', [text, box('b', 0, 100)]));
    mutateElements(['t'], el => { if (el.type === 'text') el.text.paragraphs = makeText(Array(12).fill('one').join('\n')).paragraphs; });
    const tall = g().children[0].h; expect(tall).toBeGreaterThan(200); fits(g());
    // Made narrower by its edge, where the frame is fitted before the text has its new height.
    mutateSlide(slide => { const el = slide.elements[0] as GroupElement; el.children[0].w = 20; refitAncestors(slide as Slide, [0, 0]); });
    expect(g().children[0].h).toBeGreaterThan(tall); fits(g());
  });
});

describe('X and Y of something in a group', () => {
  it('count on the slide and follow a dragged field without running away', () => {
    show(group('g', [box('a', 0, 0), box('b', 200, 100)], { rotation: 0 })); select(['a'], 'g');
    const a = () => locate(currentSlide()!, 'a')!.el;
    expect(placeOf(a())).toEqual({ x: 600, y: 300 });
    for (let v = 599; v >= 560; v--) mutateElements(['a'], el => moveTo(el as SlideElement, 'x', v), { key: 'x' });
    expect(placeOf(a())).toEqual({ x: 560, y: 300 }); expect(onSlide('b')[0]).toEqual({ x: 800, y: 400 }); fits(g());
  });
  it('move along the slide in a turned and flipped group', () => each((o, c) => {
    nested(o, c); select(['a'], 'g');
    const was = onSlide('a'), { x } = placeOf(locate(currentSlide()!, 'a')!.el);
    mutateElements(['a'], el => moveTo(el as SlideElement, 'x', x + 33)); near(was, onSlide('a'), { x: 33, y: 0 });
  }));
});

describe('locked groups', () => {
  it('stay whole, locked and selected when others are ungrouped', () => {
    show(group('l', [box('a', 0, 0), box('b', 200, 100)], { locked: true }), group('f', [box('c', 0, 0), box('d', 200, 100)]));
    select(['l', 'f'], null); ungroupSelection();
    expect(top().map(e => [e.id, e.locked])).toEqual([['l', true], ['c', false], ['d', false]]);
    expect([...useEditor.getState().selection].sort()).toEqual(['c', 'd', 'l']);
    deleteSelection(); expect(top().map(e => e.id)).toEqual(['l']);
  });
});
