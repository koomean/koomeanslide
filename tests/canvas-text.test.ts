// @vitest-environment happy-dom
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDeck, makeGroup, makeSlide, makeText, makeTextElement, presetShape } from '../src/model/factory';
import type { Paragraph, SlideElement } from '../src/model/types';
import { currentSlide, mutateElements, openDeck, select, undo, useEditor } from '../src/editor/store';
import { applyParagraph, applyTextStyle, nextSize, readFormat, setTextFit, setTextStretch, toggleTextStyle } from '../src/editor/canvas/textCommands';
import { htmlToParagraphs, textToParagraphs } from '../src/editor/canvas/text/paste';
import { docFrom, isBlank, mergeStyle, paragraphsFrom } from '../src/editor/canvas/text/schema';
import { collapseHistory, lastEntry, takeOptions } from '../src/editor/canvas/text/session';
import { addBreaks } from '../src/editor/canvas/text/stretch';
import { CLIP_TYPE, onCopy, pasteData, readClip, writeClip } from '../src/editor/canvas/clipboard';
import { addDeckPicture } from '../src/editor/canvas/insertPictures';
import { SHORTCUTS } from '../src/editor/canvas/shortcutList';
import { letterOf, runKey } from '../src/editor/canvas/keyCommands';
import { sizeTo } from '../src/editor/inspector/ArrangeSection';
import { LIMITS, validateDeck } from '../src/model/validate';

const base = makeText('x').style;
const start = (...elements: SlideElement[]) => { openDeck(makeDeck({ slides: [makeSlide({ elements })] })); };
const el = (id: string) => currentSlide()!.elements.find(e => e.id === id)!;
const body = (id: string) => { const e = el(id); if (!('text' in e) || !e.text) throw new Error('no text'); return e.text; };

describe('text and editor document', () => {
  it('go back and forth without a change', () => {
    const paragraphs: Paragraph[] = [
      { ...makeText('a').paragraphs[0], runs: [{ text: 'Plain ' }, { text: 'หนา', style: { weight: 700, color: '@accent' } }, { text: ' soft\vbreak', style: { italic: true, letterSpacing: 2 } }], align: 'center', level: 1, bullet: { type: 'char', char: '•' } },
      { ...makeText('').paragraphs[0], runs: [], spaceBefore: 12 },
    ];
    const back = paragraphsFrom(docFrom(paragraphs));
    expect(back[0]).toMatchObject(paragraphs[0]);
    expect(back[1].spaceBefore).toBe(12);
    expect(isBlank(back)).toBe(false);
  });
  it('keeps only what differs from the box on a run', () => {
    expect(mergeStyle({ weight: 700 }, { weight: base.weight, italic: true }, base)).toEqual({ italic: true });
  });
});

describe('pasted text', () => {
  it('keeps simple formatting and drops the rest', () => {
    const p = htmlToParagraphs('<h1 style="position:fixed">Title</h1><p onclick="x()">a <b>b</b> <span style="font-style:italic">c</span><script>alert(1)</script><img src=x onerror=alert(1)></p><ol><li>one<ul><li>two</li></ul></li></ol>');
    const text = p.map(x => x.runs.map(r => r.text).join('')), all = JSON.stringify(p);
    expect(text).toEqual(['Title', 'a b c', 'one', 'two']);
    expect(p[1].runs.find(r => r.text === 'b')?.style?.weight).toBeGreaterThanOrEqual(600);
    expect(p[2].bullet).toMatchObject({ type: 'number' });
    expect(p[3].level).toBe(1);
    expect(all).not.toMatch(/alert|onclick|fixed/);
  });
  it('makes a paragraph of each line', () => expect(textToParagraphs('one\r\nสอง\n').map(p => p.runs[0]?.text ?? '')[1]).toBe('สอง'));
});

describe('formatting whole elements', () => {
  beforeEach(() => {
    const a = makeTextElement({ ...makeText('One two', { size: 24 }), paragraphs: [{ ...makeText('').paragraphs[0], runs: [{ text: 'One ' }, { text: 'two', style: { size: 40, italic: true } }] }] }, 0, 0, 300, 50, { id: 'a' });
    start(a, presetShape('rect', 0, 100, 100, 100, { id: 'b' }));
  });
  it('sets the base style and clears the same keys from the runs', () => {
    select(['a']);
    expect(readFormat()?.style).not.toHaveProperty('size');
    applyTextStyle({ size: 30 });
    expect(body('a').style.size).toBe(30);
    expect(body('a').paragraphs[0].runs.map(r => r.style?.size)).toEqual([undefined, undefined]);
    expect(body('a').paragraphs[0].runs.at(-1)?.style?.italic).toBe(true);
    expect(readFormat()?.style.size).toBe(30);
  });
  it('gives a shape without text a body', () => {
    select(['b']);
    toggleTextStyle('bold');
    expect(body('b').style.weight).toBeGreaterThanOrEqual(600);
  });
  it('sets paragraphs of every selected element in one step', () => {
    select(['a', 'b']);
    const n = useEditor.getState().past.length;
    applyParagraph({ align: 'right' });
    expect([body('a').paragraphs[0].align, body('b').paragraphs[0].align]).toEqual(['right', 'right']);
    expect(useEditor.getState().past.length).toBe(n + 1);
  });
  it('switches to stretching without moving a letter', () => {
    select(['a']);
    const { x, y, w } = el('a');
    setTextFit('stretch');
    expect(body('a').fit).toBe('stretch');
    expect(el('a')).toMatchObject({ x, y });
    expect(el('a').w).toBeLessThan(w);   // the box closes around the words, so their scale starts at 1
  });
  it('steps through the usual sizes', () => {
    expect(nextSize(24, 1)).toBeGreaterThan(24);
    expect(nextSize(nextSize(24, 1), -1)).toBeCloseTo(24, 0);
  });
});

describe('undo', () => {
  it('joins the steps of one edit and leaves earlier ones', () => {
    start(presetShape('rect', 0, 0, 100, 100, { id: 'r' }));
    mutateElements(['r'], e => { e.x = 5; }, { key: 'one' });
    const since = lastEntry();
    mutateElements(['r'], e => { e.x = 10; }, { key: 'typing-a' });
    mutateElements(['r'], e => { e.y = 10; }, { key: 'typing-b' });
    collapseHistory(since, e => !!e.key?.startsWith('typing'));
    expect(useEditor.getState().past).toHaveLength(2);
    undo();
    expect(el('r')).toMatchObject({ x: 5, y: 0 });
    undo();
    expect(el('r').x).toBe(0);
  });
});

describe('clipboard', () => {
  const transfer = () => { const map = new Map<string, string>(); return { map, setData: (k: string, v: string) => void map.set(k, v), getData: (k: string) => map.get(k) ?? '', files: [] as unknown as FileList }; };
  beforeEach(() => { start(presetShape('rect', 10, 10, 100, 100, { id: 'r', text: makeText('Words <b>') }), presetShape('star', 200, 10, 100, 100, { id: 's' })); select(['r', 's']); });
  it('carries elements by type and inside html', async () => {
    for (const type of [CLIP_TYPE, 'text/html']) {
      const data = transfer(), only = transfer();
      expect(writeClip(data as unknown as DataTransfer)).toBe(true);
      only.map.set(type, data.map.get(type)!);
      const n = currentSlide()!.elements.length;
      await pasteData(only);
      expect(currentSlide()!.elements).toHaveLength(n + 2);
      expect(new Set(currentSlide()!.elements.map(e => e.id)).size).toBe(n + 2);
      expect(data.map.get('text/plain')).toBe('Words <b>');
    }
  });
  it('cuts only what can be pasted again', () => {
    const cut = () => { onCopy({ clipboardData: transfer(), preventDefault: () => {} } as unknown as ClipboardEvent, true); return currentSlide()!.elements.length; };
    expect(cut()).toBe(0);
    let deep: SlideElement = presetShape('rect', 0, 0, 10, 10);
    for (let i = 0; i <= LIMITS.groupDepth; i++) deep = { ...makeGroup([deep], 0, 0, 10, 10), id: `g${i}` };
    start(deep); select([deep.id], null);
    expect(cut()).toBe(1);
  });
  it('accepts nothing the deck format does not allow', () => {
    expect(readClip('no json')).toBeNull();
    expect(readClip('{"elements":"x"}')).toBeNull();
    expect(readClip('null')).toBeNull();
    const clip = readClip(JSON.stringify({ elements: [{ ...presetShape('rect', 0, 0, 10, 10), x: 'far', evil: 1, link: { type: 'url', url: 'javascript:alert(1)' } }] }));
    expect(JSON.stringify(clip)).not.toMatch(/evil|javascript/);
    expect(clip === null || Number.isFinite(clip.elements[0].x)).toBe(true);
  });
});

describe('pictures', () => {
  it('that fill a box inside a group are selected with that group open', () => {
    const box = presetShape('rect', 0, 0, 100, 100, { id: 'box', placeholder: 'picture' }), meta = { id: 'a'.repeat(64), kind: 'image' as const, mime: 'image/png', name: 'p', size: 1, w: 40, h: 30 };
    start({ ...makeGroup([box, presetShape('rect', 100, 0, 100, 100)], 0, 0, 200, 100), id: 'g' }); select([], null);
    addDeckPicture(meta);
    expect([useEditor.getState().selection, useEditor.getState().groupId]).toEqual([['box'], 'g']);
    addDeckPicture(meta);
    expect([useEditor.getState().selection.length, useEditor.getState().groupId]).toEqual([1, null]);
  });
});

describe('text with more changes of style than a file can hold', () => {
  it('keeps all its words', () => {
    const n = LIMITS.runs + 50, [p] = htmlToParagraphs(`<p>${Array.from({ length: n }, (_, i) => (i % 2 ? `<b>${i} </b>` : `${i} `)).join('')}</p>`);
    expect(p.runs).toHaveLength(LIMITS.runs);
    expect(p.runs.map(r => r.text).join('').trim().split(/\s+/)).toEqual(Array.from({ length: n }, (_, i) => String(i)));
  });
});

describe('stretching text that is open', () => {
  it('brings the wrapped lines into the editor and keeps the caret at its letter', () => {
    const runs = [{ text: 'one two ', style: { weight: 700 } }, { text: 'three  four' }, { text: ' five\vsix' }], wrapped = [{ ...makeText('').paragraphs[0], runs: [{ text: 'a' }] }, { ...makeText('').paragraphs[0], runs }];
    const to = structuredClone(wrapped);
    to[1].runs = [{ text: 'one two\v', style: { weight: 700 } }, { text: 'three\vfour' }, { text: '\vfive\vsix' }] as typeof runs;
    const doc = docFrom(wrapped), start = EditorState.create({ doc }), at = (s: typeof start, word: string) => { let pos = -1; s.doc.descendants((n, p) => { if (n.isText && n.text!.includes(word)) pos = p + n.text!.indexOf(word); }); return pos; };
    const held = start.apply(start.tr.setSelection(TextSelection.create(doc, at(start, 'four'), at(start, 'four') + 4))), next = held.apply(addBreaks(held, to));
    expect(paragraphsFrom(next.doc)).toEqual(paragraphsFrom(docFrom(to)));
    expect(next.doc.textBetween(next.selection.from, next.selection.to)).toBe('four');
    expect(addBreaks(next, to).docChanged).toBe(false);
  });
});

describe('the height of a text box', () => {
  const box = (minHeight?: number) => makeTextElement(makeText('a', { size: 20 }, {}, { minHeight }), 0, 0, 200, 40, { id: 'a' });
  const write = (words: string) => mutateElements(['a'], e => { if (e.type === 'text') e.text.paragraphs[0].runs = [{ text: words }]; });
  it('follows the text, but not below the height set by hand', () => {
    start(box(150));
    write('b');
    expect(el('a').h).toBe(150);
    write('many words '.repeat(60));
    const { h } = el('a');
    expect(h).toBeGreaterThan(150);
    write('b');
    expect(el('a').h).toBe(150);
    mutateElements(['a'], e => sizeTo(e as SlideElement, 'h', 90, false));
    expect(el('a').h).toBe(90);
    mutateElements(['a'], e => sizeTo(e as SlideElement, 'h', 5, false));
    expect(el('a').h).toBeGreaterThan(20);
    undo();
    expect(el('a')).toMatchObject({ h: 90, text: { minHeight: 90 } });
  });
  it('is kept in files, and only where it counts', () => {
    const deck = makeDeck({ slides: [makeSlide({ elements: [box(150), makeTextElement(makeText('b', {}, {}, { fit: 'shrink', minHeight: 9 }), 0, 0, 10, 10), makeTextElement(makeText('c', {}, {}, { minHeight: 'x' as never }), 0, 0, 10, 10)] })] });
    expect(validateDeck(JSON.parse(JSON.stringify(deck))).slides[0].elements.map(e => e.type === 'text' && e.text.minHeight)).toEqual([150, undefined, undefined]);
  });
  it('is forgotten when the box behaves differently, and the switch stretches and gives the box back', () => {
    start(box(150), presetShape('rect', 0, 0, 90, 90, { id: 'r', text: makeText('x', {}, {}, { fit: 'shrink' }) }));
    select(['a', 'r']);
    setTextStretch(true);
    expect([body('a'), body('r')]).toMatchObject([{ fit: 'stretch' }, { fit: 'stretch' }]);
    expect(body('a').minHeight).toBeUndefined();
    setTextStretch(false);
    expect([body('a').fit, body('r').fit]).toEqual(['height', 'shrink']);
  });
});

describe('keys', () => {
  const key = (k: string, o: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : k, ...o });
  it('lists every shortcut with a name in both languages, once', () => {
    for (const s of SHORTCUTS) expect([s.keys, s.mac, s.label.en, s.label.th, s.group.en, s.group.th].every(Boolean), s.label.en).toBe(true);
    expect(new Set(SHORTCUTS.map(s => s.label.en)).size).toBe(SHORTCUTS.length);
  });
  it('reads the key and not the letter, for Thai keyboards', () => {
    expect(letterOf({ key: 'แ', code: 'KeyC' })).toBe('c');
    expect(letterOf({ key: 'z', code: 'KeyY' })).toBe('z');
  });
  it('nudges, cycles, deletes and undoes', () => {
    start(presetShape('rect', 0, 0, 10, 10, { id: 'a' }), presetShape('rect', 50, 0, 10, 10, { id: 'b' }), presetShape('rect', 90, 0, 10, 10, { id: 'c', locked: true }));
    runKey(key('Tab'), true);
    runKey(key('Tab'), true);
    expect(useEditor.getState().selection).toEqual(['b']);
    runKey(key('ArrowRight', { shiftKey: true }), true);
    runKey(key('ArrowDown'), true);
    expect(el('b')).toMatchObject({ x: 60, y: 1 });
    runKey(key('Delete'), true);
    expect(currentSlide()!.elements).toHaveLength(2);
    runKey(key('z', { ctrlKey: true }), true);
    expect(currentSlide()!.elements).toHaveLength(3);
    expect(runKey(key('F5'), true)).toBe(false);
  });
  it('picks a tool by letter while an empty shape is selected, also on a Thai keyboard, and types everything else', () => {
    const press = (over: Partial<SlideElement>, ...k: Parameters<typeof key>) => { start(presetShape('rect', 0, 0, 10, 10, { id: 'a', ...over as object })); select(['a']); const used = runKey(key(...k), true), { tool, editingId } = useEditor.getState(); takeOptions(); return [used, tool.id, editingId]; };
    expect(press({}, 'o', { code: 'KeyO' })).toEqual([true, 'shape', null]);
    expect(press({}, 'น', { code: 'KeyO' })).toEqual([true, 'shape', null]);
    expect(press({ placeholder: 'picture', text: makeText('Picture') } as never, 'l', { code: 'KeyL' })).toEqual([true, 'line', null]);
    expect(press({}, 'x', { code: 'KeyX' })).toEqual([false, 'select', 'a']);
    expect(press({}, 'O', { code: 'KeyO', shiftKey: true })).toEqual([false, 'select', 'a']);
    expect(press({ text: makeText('Yes') } as never, 'o', { code: 'KeyO' })).toEqual([false, 'select', 'a']);
  });
  it('replaces the words of a placeholder and adds to other words', () => {
    const caretFor = (over: object) => { start(makeTextElement(makeText('Title'), 0, 0, 90, 20, { id: 'a', ...over })); select(['a']); runKey(key('m', { code: 'KeyM' }), true); return takeOptions().caret; };
    expect(caretFor({ placeholder: 'text' })).toBe('all');
    expect(caretFor({ placeholder: 'words' })).toBe('all');
    expect(caretFor({})).toBe('end');
  });
  it('picks tools by letter only when nothing is selected', () => {
    start(presetShape('rect', 0, 0, 10, 10, { id: 'a' }));
    runKey(key('r'), true);
    expect(useEditor.getState().tool.id).toBe('shape');
    runKey(key('Escape'), true);
    expect(useEditor.getState().tool.id).toBe('select');
  });
});
