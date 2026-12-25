import { beforeEach, describe, expect, it, vi } from 'vitest';
import { matchMorph } from '../src/engine/morph';
import { addDeckPicture, insertPictures, putLatePictures } from '../src/editor/canvas/insertPictures';
import { beginGesture, cancelGesture, closeDeck, endGesture, gestureOver, mutateElements, openDeck, select, selectSlide, undo, updateGesture, useEditor } from '../src/editor/store';
import { slideLabel } from '../src/editor/panels/slideTransfer';
import { SLIDE_LAYOUTS } from '../src/home/layouts';
import { cloneSlide, makeDeck, makeGroup, makeSlide, makeText, makeTextElement, presetShape, solid } from '../src/model/factory';
import { keepPlaceholder, withPrompts } from '../src/model/placeholder';
import { findElement, walk } from '../src/model/transform';
import type { AssetMeta, Slide, SlideElement } from '../src/model/types';
import { validateDeck } from '../src/model/validate';
import { renderSlideSvg } from '../src/render/staticSvg';

const meta = (id: string, w = 400, h = 200): AssetMeta => ({ id: id.repeat(64), kind: 'image', name: `${id}.png`, mime: 'image/png', size: 10, w, h });
let ready: (() => void)[] = [];
vi.mock('../src/storage/assets', async original => ({
  ...(await original<object>()),
  addImageAsset: () => new Promise(resolve => { ready.push(() => resolve(meta('c'))); }),
}));

const text = (words: string, over: Partial<SlideElement> = {}) => makeTextElement(makeText(words), 0, 0, 200, 50, over as object);
const box = (id: string, over: object = {}) => presetShape('roundRect', 100, 50, 200, 200, { id, placeholder: 'picture', fill: solid('@bg2'), text: makeText('Picture'), ...over }, { r: 0.2 });
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const layout = (id: string): Slide => SLIDE_LAYOUTS.find(l => l.id === id)!.build(makeDeck({}));
const svg = (slide: Slide): string => renderSlideSvg(slide, makeDeck({ slides: [slide] }), { assetHref: () => undefined });
const wordsIn = (markup: string): string => markup.replace(/<style.*?<\/style>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const here = (): Slide => { const s = useEditor.getState(); return s.deck!.slides.find(x => x.id === s.slideId)!; };

describe('the mark of a placeholder', () => {
  it('is kept in files and copies, and nothing else is accepted', () => {
    const slide = makeSlide({ elements: [text('a', { placeholder: 'text' }), text('b', { placeholder: 'words' }), makeGroup([box('p')], 0, 0, 300, 250), text('d')] });
    const read = validateDeck(plain(makeDeck({ slides: [slide] }))).slides[0];
    const marks = (s: Slide) => { const out: unknown[] = []; walk(s.elements, e => { out.push(e.placeholder); }); return out; };
    expect(marks(read)).toEqual(['text', 'words', undefined, 'picture', undefined]);
    expect(marks(cloneSlide(read))).toEqual(marks(read));
    expect('placeholder' in read.elements[3]).toBe(false);
    const odd = plain(makeDeck({ slides: [makeSlide({ elements: [text('a', { placeholder: 'picture' }), text('b', { placeholder: 'x' as never }), makeGroup([text('c')], 0, 0, 200, 50, { placeholder: 'text' })] })] }));
    expect(marks(validateDeck(odd).slides[0])).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('goes with the first change of the words, comes back with them, and survives styling', () => {
    const el = text('Slide title', { placeholder: 'text' }), was = { placeholder: el.placeholder, paragraphs: structuredClone(el.text.paragraphs) };
    el.text.paragraphs = [{ ...el.text.paragraphs[0], align: 'right', runs: [{ text: 'Slide ', style: { weight: 700 } }, { text: 'title' }] }];
    keepPlaceholder(el, was);
    expect(el.placeholder).toBe('text');
    el.text.paragraphs[0].runs = [{ text: 'M' }];
    keepPlaceholder(el, was);
    expect('placeholder' in el).toBe(false);
    el.text.paragraphs[0].runs = [{ text: 'Slide title' }];
    keepPlaceholder(el, was);
    expect(el.placeholder).toBe('text');
  });
  it('is on every text and picture box of the layouts', () => {
    for (const l of SLIDE_LAYOUTS) walk(l.build(makeDeck({})).elements, el => {
      if (el.type === 'text' || (el.type === 'shape' && el.text)) expect(el.placeholder, l.id).toBeTruthy();
      else expect(el.placeholder, l.id).toBeUndefined();
    });
  });
});

describe('what the audience sees', () => {
  it('is none of the prompts, but the words that stand by themselves', () => {
    expect(wordsIn(svg(layout('title')))).toBe('');
    expect(wordsIn(svg(layout('title-content')))).toBe('');
    expect(svg(layout('picture-caption'))).not.toContain('data-id');
    expect(svg(layout('big-picture'))).not.toContain('data-id');
    expect(wordsIn(svg(layout('thanks')))).toBe('Thank you Questions are welcome');
    expect(wordsIn(svg(withPrompts({ slides: [layout('title')] }).slides[0]))).toContain('Presentation title');
  });
  it('is what was typed over a prompt', () => {
    const slide = layout('title');
    delete slide.elements[1].placeholder;
    expect(wordsIn(svg(slide))).toBe('Presentation title');
  });
  it('leaves prompts out of a morph and out of slide names', () => {
    const a = makeSlide({ elements: [text('a', { morphKey: 'k', placeholder: 'text' })] }), b = makeSlide({ elements: [text('b', { morphKey: 'k' })] });
    expect(matchMorph(a, b)).toMatchObject({ pairs: [], leaving: [], entering: [{ morphKey: 'k' }] });
    expect(slideLabel(layout('title'))).toBe('');
    expect(slideLabel(layout('thanks'))).toBe('Thank you');
  });
});

describe('adding a picture', () => {
  const start = (...elements: SlideElement[]) => openDeck(makeDeck({ slides: [makeSlide({ elements }), makeSlide({})] }));
  beforeEach(() => { cancelGesture(); closeDeck(); ready = []; });

  it('fills the only waiting box: same place, shape, order and animations, cut to cover it', () => {
    start(text('below'), box('p', { rotation: 30, opacity: 0.5, link: { type: 'url', url: 'https://example.com/' } }), text('above'));
    addDeckPicture(meta('a'));
    const slide = here(), el = slide.elements[1];
    expect(slide.elements).toHaveLength(3);
    expect(el).toMatchObject({ id: 'p', type: 'image', assetId: 'a'.repeat(64), x: 100, y: 50, w: 200, h: 200, rotation: 30, opacity: 0.5, name: 'a', mask: { kind: 'preset', preset: 'roundRect', adj: { r: 0.2 } }, crop: { x: 0.25, y: 0, w: 0.5, h: 1 }, link: { type: 'url' } });
    for (const key of ['placeholder', 'text', 'fill', 'geom']) expect(key in el, key).toBe(false);
    expect(useEditor.getState()).toMatchObject({ selection: ['p'], past: [expect.anything()] });
    expect(validateDeck(plain(useEditor.getState().deck))).toMatchObject({ slides: [{ elements: [{}, { type: 'image' }, {}] }, {}] });
    undo();
    expect(here().elements[1]).toMatchObject({ type: 'shape', placeholder: 'picture' });
    expect(useEditor.getState().deck!.assets).toEqual({});
  });
  it('fills the selected one of several, also inside a group, and none when it is not clear which', () => {
    start(box('p'), makeGroup([box('q'), text('x')], 300, 0, 300, 250, { id: 'g' }));
    addDeckPicture(meta('a'));
    expect(here().elements.map(e => e.type)).toEqual(['shape', 'group', 'image']);
    select(['q'], 'g');
    addDeckPicture(meta('b'));
    expect(findElement(here(), 'q')?.el).toMatchObject({ type: 'image', assetId: 'b'.repeat(64) });
    expect(useEditor.getState()).toMatchObject({ selection: ['q'], groupId: 'g' });
    expect(here().elements[0].placeholder).toBe('picture');
  });
  it('goes into the box it is dropped on, and otherwise to the point', () => {
    start(box('p'));
    addDeckPicture(meta('a'), { x: 900, y: 500 });
    expect(here().elements.map(e => e.type)).toEqual(['shape', 'image']);
    addDeckPicture(meta('b'), { x: 150, y: 100 });
    expect(here().elements[0]).toMatchObject({ id: 'p', type: 'image', assetId: 'b'.repeat(64) });
  });
  it('leaves locked boxes alone', () => {
    start(box('p', { locked: true }));
    addDeckPicture(meta('a'));
    expect(here().elements.map(e => e.type)).toEqual(['shape', 'image']);
  });

  const settled = () => new Promise(r => setTimeout(r));
  it('waits for a running drag, so the drag cannot take it away', async () => {
    start(presetShape('rect', 100, 100, 50, 50, { id: 'r' }));
    const move = (x: number) => updateGesture(d => { d.slides[0].elements[0].x = x; });
    const done = insertPictures([new Blob()]);
    beginGesture();
    move(120);
    ready.shift()!();
    await settled();
    move(200);
    expect(here().elements).toHaveLength(1);
    endGesture();
    expect(await done).toHaveLength(1);
    expect(here().elements).toMatchObject([{ id: 'r', x: 200 }, { type: 'image' }]);
    expect(Object.keys(useEditor.getState().deck!.assets)).toHaveLength(1);
    undo();
    expect(here().elements).toMatchObject([{ id: 'r', x: 200 }]);
    undo();
    expect(here().elements).toMatchObject([{ id: 'r', x: 100 }]);
  });
  it('waits for a drag that is cancelled, and not without one', async () => {
    start();
    let over = 0;
    beginGesture();
    void gestureOver().then(() => { over++; });
    await settled();
    expect(over).toBe(0);
    cancelGesture();
    await settled();
    expect(over).toBe(1);
    await gestureOver();
  });
  it('lands on the slide it was meant for after the person has gone on', async () => {
    start(text('x', { id: 'x' }));
    const { deck } = useEditor.getState(), done = insertPictures([new Blob()]);
    selectSlide(deck!.slides[1].id);
    ready.shift()!();
    await done;
    const { deck: after, slideId, selection } = useEditor.getState();
    expect(after!.slides.map(s => s.elements.length)).toEqual([2, 0]);
    expect([slideId, selection]).toEqual([deck!.slides[1].id, []]);
  });
  it('is kept for a deck that was closed, and goes in when it opens again', async () => {
    start(text('x'));
    const { deck } = useEditor.getState(), done = insertPictures([new Blob()]);
    closeDeck();
    ready.shift()!();
    expect(await done).toEqual([]);
    openDeck(makeDeck({}));
    putLatePictures();
    expect(here().elements).toHaveLength(0);
    openDeck(deck!);
    putLatePictures();
    expect(here().elements).toHaveLength(2);
    putLatePictures();
    expect(here().elements).toHaveLength(2);
  });
  it('does not take the selection from someone who is typing', async () => {
    start(text('x', { id: 'x' }));
    const done = insertPictures([new Blob()]);
    useEditor.setState({ selection: ['x'], editingId: 'x' });
    mutateElements(['x'], el => { el.name = 'y'; });
    ready.shift()!();
    await done;
    expect(here().elements).toHaveLength(2);
    expect(useEditor.getState()).toMatchObject({ selection: ['x'], editingId: 'x' });
  });
});
