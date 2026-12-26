import { beforeAll, describe, expect, it, vi } from 'vitest';
import icons from '../src/ai/icons.json';
import { buildAiDeck, pictureKey } from '../src/ai/build';
import type { IconSet } from '../src/ai/icons';
import { fixMessage, ISSUES } from '../src/ai/issues';
import { readLoose } from '../src/ai/loose';
import { guideText, promptFor } from '../src/ai/prompt';
import { LAYOUTS, readAnswer, type AiDeck } from '../src/ai/read';
import { STYLES } from '../src/ai/styles';
import { walk } from '../src/model/transform';
import type { AssetMeta, Deck, Slide, SlideElement } from '../src/model/types';
import { validateDeck } from '../src/model/validate';
import { timelineOf } from '../src/player/timelines';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});

const read = (text: string): AiDeck => { const deck = readAnswer(text); if (!deck) throw new Error('no slides'); return deck; };
const build = (ai: AiDeck, pictures: ReadonlyMap<string, AssetMeta> = new Map()) => buildAiDeck(ai, { icons: icons as IconSet, pictures });
const make = (slides: object[], more: object = {}, pictures?: ReadonlyMap<string, AssetMeta>) => build(read(JSON.stringify({ format: 'kslide-ai', title: 'T', slides, ...more })), pictures);
const all = (slide: Slide): SlideElement[] => { const out: SlideElement[] = []; walk(slide.elements, el => { out.push(el); }); return out; };
const said = (slide: Slide): string => all(slide).flatMap(e => ((e.type === 'text' || e.type === 'shape') && e.text ? e.text.paragraphs.map(p => p.runs.map(r => r.text).join('')) : [])).join('\n').replaceAll('\v', ' ');
const plain = (deck: Deck): unknown => JSON.parse(JSON.stringify(deck));

/** One slide of every kind, with everything it can hold. */
const items = (n: number, more = {}) => Array.from({ length: n }, (_, i) => ({ title: `Name ${i + 1}`, text: `What number ${i + 1} is about`, icon: 'leaf', ...more }));
const EVERY: Record<(typeof LAYOUTS)[number], object> = {
  cover: { title: 'Clean water', subtitle: 'For all', by: 'Class 5' }, agenda: { title: 'Today', items: ['One', 'Two', 'Three'] }, section: { title: 'Part', subtitle: 'About it' },
  bullets: { title: 'Points', text: 'A lead', icon: 'droplets', items: ['**First** thing', 'Second thing'] }, text: { title: 'Words', text: 'One paragraph.\nAnother one.' },
  cards: { title: 'Cards', items: items(4) }, columns: { title: 'Columns', columns: [{ title: 'L', items: ['a', 'b'] }, { title: 'R', text: 'c' }] },
  steps: { title: 'Steps', items: items(5) }, timeline: { title: 'Years', items: items(4, { when: '1999' }) }, compare: { title: 'Which', left: { title: 'Old', items: ['slow'] }, right: { title: 'New', items: ['fast'] }, text: 'Take the new one' },
  numbers: { title: 'Figures', items: [{ value: '27%', title: 'Share' }, { value: '3', text: 'Times' }] }, chart: { title: 'Growth', chart: { type: 'line', labels: ['a', 'b', 'c'], values: [1, 5, 3], unit: '%', highlight: 2 }, text: 'It grew' },
  table: { title: 'Table', table: { head: ['A', 'B'], rows: [['1', '2'], ['3', '4']] }, text: 'Below' }, quote: { text: 'Every drop counts', by: 'Someone' },
  picture: { title: 'Look', text: 'At this', picture: { describe: 'A canal' } }, diagram: { title: 'Round', kind: 'cycle', items: items(4) },
  quiz: { title: 'Which one?', items: ['Red', 'Blue'], answer: 2, text: 'Because it is' }, end: { title: 'Thanks', by: 'Us' },
  free: { title: 'Own', elements: [{ type: 'text', text: 'Hello', x: 100, y: 300, w: 300, size: 40 }, { type: 'shape', shape: 'ellipse', x: 600, y: 300, w: 80, h: 80, orbit: [900, 400] }] },
};
const EVERY_SLIDE = LAYOUTS.map(layout => ({ layout, notes: `Say this about ${layout}`, ...EVERY[layout] }));

describe('answers as assistants write them', () => {
  const titles = (text: string) => read(text).slides.map(s => s.title);
  it.each([
    ['in a code block with words around it', 'Sure! Here it is:\n```json\n{"format":"kslide-ai","slides":[{"layout":"cover","title":"A"},{"title":"B","items":["x"]}]}\n```\nEnjoy {it}!'],
    ['with curly quotes', '{“format”: “kslide-ai”, “slides”: [{“layout”: “cover”, “title”: “A”}, {“title”: “B”, “items”: [“x”]}]}'],
    ['with comments and commas too many or too few', '{ // the deck\n"slides": [ {"layout":"cover" "title":"A",}, /* next */ {"title":"B","items":["x",],}, ], }'],
    ['with single quotes and bare names', "{slides: [{layout: 'cover', title: 'A'}, {title: 'B', items: ['x']}]}"],
    ['with line breaks inside a text', '{"slides":[{"layout":"cover","title":"A","notes":"one\ntwo"},{"title":"B","items":["x"]}]}'],
    ['as a bare list', '[{"layout":"cover","title":"A"},{"layout":"bullets","title":"B","items":["x"]}]'],
    ['in a deck of its own', '{"presentation":{"title":"T","slides":[{"layout":"cover","title":"A"},{"title":"B","items":["x"]}]}}'],
  ])('are read %s', (_name, text) => expect(titles(text)).toEqual(['A', 'B']));

  it('say so when they stop in the middle, and keep what is there', () => {
    const deck = read('{"slides":[{"layout":"cover","title":"A"},{"layout":"bullets","title":"B","items":["one","tw');
    expect(deck.slides.map(s => s.title)).toEqual(['A', 'B']);
    expect(deck.issues.map(i => i.code)).toContain('cut');
  });

  it('are joined when they come in parts', () => {
    const first = '{"format":"kslide-ai","title":"Deck","style":"forest","slides":[{"layout":"cover","title":"A"},{"title":"B","items":["one","tw';
    const deck = read(`${first}\n\n{"slides":[{"title":"B","items":["one","two"]},{"title":"C","items":["x"]}]}`);
    expect(deck.slides.map(s => [s.title, s.items.length])).toEqual([['A', 0], ['B', 2], ['C', 1]]);
    expect([deck.title, deck.issues.some(i => i.code === 'cut')]).toEqual(['Deck', false]);
    // The whole deck once more, corrected.
    expect(titles('{"slides":[{"layout":"cover","title":"A"},{"title":"Old","text":"x"}]}\n{"slides":[{"layout":"cover","title":"A"},{"title":"New","text":"x"}]}')).toEqual(['A', 'New']);
  });

  it('hold no slides when they are only words', () => {
    for (const text of ['', 'I cannot do that.', '{"a":1}', '{"slides":[]}', '[[[[', '{'.repeat(5000)]) expect(readAnswer(text)).toBeNull();
  });

  it('are read in a time that goes with their length', () => {
    const start = performance.now();
    // Nesting without end is refused, which the page reports as a damaged file.
    for (const part of ['{"a":', '[', '"', '\\"', '/*', '{"slides":[', '“', "'a'", '{"a" "b']) try { readAnswer(part.repeat(60_000)); } catch (e) { expect(e).toBeInstanceOf(RangeError); }
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('uncover the answer of a quiz above the choices, however the slide moves', () => {
    for (const animate of ['auto', 'click', 'none']) {
      const slide = make([{ ...EVERY.quiz, layout: 'quiz', animate }]).deck.slides[0], clicked = slide.animations.filter(x => x.start.on === 'click').at(-1)!;
      const at = slide.elements.findIndex(e => e.id === clicked.target), choices = slide.elements.flatMap((e, i) => (JSON.stringify(e).includes('Blue') && e.id !== clicked.target ? [i] : []));
      expect([animate, at > Math.max(...choices)]).toEqual([animate, true]);
    }
  });

  it('are read and laid out soon, however they were made', { timeout: 20_000 }, () => {
    const n = 100_000, page = 'A'.repeat(12_000_000), texts = [' \n '.repeat(n) + 'x', '"' + ' '.repeat(n) + 'x', '“'.repeat(n), '**a '.repeat(n), '1.'.repeat(n), `${'-'.repeat(n)}1`, '&#'.repeat(n), '['.repeat(n), '* '.repeat(n)];
    const start = performance.now();
    for (const text of texts) for (const slide of [{ layout: 'text', title: 'a', text }, { layout: 'numbers', title: text, items: [{ value: text }] }, { layout: 'chart', title: 'a', chart: { labels: ['a', 'b'], values: [text, 1] } }]) readAnswer(JSON.stringify({ slides: [slide] }));
    for (const picture of ['<svg '.repeat(n), `<svg${' '.repeat(n)}`, { data: `data:image/png;base64,${page} !` }]) readAnswer(JSON.stringify({ slides: [{ title: 'a', text: 'b', picture }] }));
    readAnswer(`{"slides":[{"title":"a","text":"b"},{"title":"c","picture":{"data":"data:image/png;base64,${page}`);
    readAnswer(Array.from({ length: 20_000 }, (_, i) => `{"k${i}":1,"title":"x${i}"}`).join('\n'));
    expect(performance.now() - start).toBeLessThan(6000);
    expect(make([{ layout: 'text', title: 'a', text: 'word '.repeat(n) }]).issues.map(i => i.code)).toContain('long');
  });

  it('do not reach the prototype of anything', () => {
    const { values } = readLoose('{"__proto__":{"evil":1},"slides":[{"layout":"constructor","title":"x","icon":"toString"}]}');
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
    expect(values).toHaveLength(1);
    expect(make([{ layout: 'constructor', title: 'x', icon: '__proto__', style: 'hasOwnProperty' }], { style: '__proto__' }).deck.slides).toHaveLength(1);
  });
});

describe('other names for the same things', () => {
  const one = (slide: object) => read(JSON.stringify({ slides: [{ layout: 'cover', title: 'x' }, slide] })).slides[1];
  it('are understood', () => {
    expect(one({ type: 'process', heading: 'H', steps: [{ name: 'N', description: 'D' }] })).toMatchObject({ layout: 'steps', title: 'H', items: [{ title: 'N', text: 'D' }] });
    expect(one({ layout: 'Two Columns', columns: [{ heading: 'a', bullets: ['b'] }, { title: 'c', points: ['d'] }] })).toMatchObject({ layout: 'columns', blocks: [{ title: 'a' }, { title: 'c' }] });
    expect(one({ title: 'q', options: ['a', 'b'], correct: 'B' })).toMatchObject({ layout: 'quiz', answer: 1 });
    expect(one({ layout: 'quiz', title: 'q', items: ['ก', 'ข'], answer: 'ข' })).toMatchObject({ answer: 1 });
    expect(one({ layout: 'chart', title: 'c', chart: { type: 'horizontal bar', data: [{ label: 'a', value: '1,200 baht' }, { label: 'b', value: 3 }] } })).toMatchObject({ chart: { type: 'bar', labels: ['a', 'b'], series: [{ values: [1200, 3] }] } });
    expect(one({ layout: 'table', title: 't', rows: [{ Name: 'a', Age: 1 }] })).toMatchObject({ table: { head: ['Name', 'Age'], rows: [['a', '1']] } });
    expect(one({ layout: 'cards', title: 't', items: ['Water: two litres', 'Sleep: eight hours'] })).toMatchObject({ items: [{ title: 'Water', text: 'two litres' }, { title: 'Sleep' }] });
  });
});

describe('decks made from an answer', () => {
  it.each(STYLES.map(s => [s.id]))('are sound in the style %s, with every layout', style => {
    const { deck, issues } = make(EVERY_SLIDE, { style });
    expect(deck.slides).toHaveLength(LAYOUTS.length);
    expect(issues.map(i => i.code)).toEqual(['picture-wanted']);
    expect(plain(validateDeck(structuredClone(deck)))).toEqual(plain(deck));
    deck.slides.forEach((slide, i) => {
      expect(slide.notes).toBe(`Say this about ${LAYOUTS[i]}`);
      for (const el of all(slide)) if (el.type === 'text' && !el.hidden) expect(Math.min(...el.text.paragraphs.flatMap(p => p.runs.map(r => r.style?.size ?? el.text.style.size)))).toBeGreaterThanOrEqual(12);
      expect(() => timelineOf(slide)).not.toThrow();
    });
  });

  it('lose nothing of what was written', () => {
    const { deck } = make(EVERY_SLIDE);
    const everything = (v: unknown): string[] => (typeof v === 'string' ? [v] : typeof v === 'object' && v ? Object.entries(v).flatMap(([k, x]) => (['layout', 'notes', 'icon', 'kind', 'type', 'shape', 'describe'].includes(k) ? [] : everything(x))) : []);
    EVERY_SLIDE.forEach((slide, i) => {
      const there = said(deck.slides[i]).replace(/\s+/g, ' ');
      for (const text of everything(slide).flatMap(t => t.replaceAll('**', '').split('\n'))) expect(there, LAYOUTS[i]).toContain(text);
    });
  });

  it('divide what is too long, and still lose nothing', () => {
    const points = Array.from({ length: 19 }, (_, i) => `Point number ${i + 1} with some more words behind it`), rows = Array.from({ length: 30 }, (_, i) => [`row ${i + 1}`, 'x']);
    const { deck, issues } = make([{ layout: 'bullets', title: 'Many', items: points }, { layout: 'table', title: 'Long', table: { head: ['a', 'b'], rows } }, { layout: 'cards', title: 'Cards and a chart', items: items(3), chart: { labels: ['a', 'b'], values: [1, 2] } }]);
    const there = deck.slides.map(said).join('\n');
    for (const text of [...points, ...rows.map(r => r[0])]) expect(there).toContain(text);
    expect(issues.filter(i => i.code === 'split').map(i => i.slide)).toEqual([1, 2, 3]);
  });

  it('keep a number with the word before it in Thai titles', () => {
    for (const title of ['สงครามโลกครั้งที่ 1', 'สนธิสัญญาใดที่ใช้ยุติสงครามโลกครั้งที่ 1 อย่างเป็นทางการในยุโรปและทั่วทั้งโลก']) for (const layout of ['cover', 'section', 'text']) {
      const words = said(make([{ layout, title, text: 'x' }]).deck.slides[0]);
      expect(words).toContain('ครั้งที่\u00a01');
      expect(words.replace(/\s/g, '')).toContain(title.replace(/\s/g, ''));
    }
  });

  it('say what is missing instead of failing', () => {
    const { deck, issues } = make([{ layout: 'chart', title: 'No numbers', chart: { type: 'pie' }, text: 'words' }, { layout: 'table', title: 'No rows', table: {} }, { layout: 'cards', title: 'c', items: items(2, { icon: 'no-such-thing-zzz' }) }, {}]);
    expect(deck.slides.length).toBeGreaterThanOrEqual(3);
    expect(new Set(issues.map(i => i.code))).toEqual(new Set(['chart', 'table', 'icon', 'no-content']));
    const message = fixMessage(issues);
    expect(message).toContain('Slide 1');
    expect(message).toContain('Correct it and send the complete file again');
    expect(fixMessage([])).toBe('');
    for (const { text } of Object.values(ISSUES)) expect(text.th).toMatch(/[฀-๿]/);
  });

  it('use pictures that were read, and tell about those that were not', () => {
    const svg = '<svg viewBox="0 0 4 3"><rect/></svg>', id = 'a'.repeat(64), meta: AssetMeta = { id, kind: 'image', mime: 'image/svg+xml', name: 'x', size: 9, w: 800, h: 600 };
    const slide = { layout: 'picture', title: 'P', text: 'words', picture: { svg, describe: 'A box' } };
    const good = make([slide], {}, new Map([[pictureKey({ svg, data: '', describe: '', search: '', link: false }), meta]]));
    expect([good.issues, Object.keys(good.deck.assets)]).toEqual([[], [id]]);
    expect(all(good.deck.slides[0]).find(e => e.type === 'image')).toMatchObject({ assetId: id, alt: 'A box' });
    expect(make([slide]).issues.map(i => i.code)).toContain('picture');
  });
});

describe('things an assistant places itself', () => {
  const free = (elements: object[], more = {}) => make([{ layout: 'free', title: 'A title', elements, ...more }]);
  it('tell when words lie on each other or leave the slide', () => {
    const text = (x: number, y: number, more = {}) => ({ type: 'text', text: 'Some words here', x, y, w: 300, size: 30, ...more });
    expect(free([text(100, 200), text(500, 200), text(100, 300)]).issues).toEqual([]);
    expect(free([text(100, 200), text(150, 205)]).issues.map(i => i.code)).toEqual(['overlap']);
    expect(free([text(1200, 200, { w: 600 })]).issues.map(i => i.code)).toEqual(['overlap']);
    // One goes before the other comes.
    expect(free([text(100, 200, { out: 'fade', step: 1 }), text(100, 200, { step: 1 })]).issues).toEqual([]);
  });

  it('circle around a point and come back to where they were', () => {
    const { deck } = free([{ type: 'shape', shape: 'ellipse', x: 300, y: 380, w: 40, h: 40, orbit: [640, 400], ms: 5000 }]);
    const [move] = deck.slides[0].animations.filter(a => a.cls === 'path');
    expect(move).toMatchObject({ duration: 5000, repeat: { mode: 'until-slide-end' } });
    const nodes = move.path!.nodes, centre = { x: 640 - 320, y: 0 };
    for (const n of nodes) expect(Math.hypot(n.x - centre.x, n.y - centre.y)).toBeCloseTo(320, 0);
    expect(nodes.length).toBeGreaterThanOrEqual(4);
  });

  it('never stop the deck, whatever is written', () => {
    const odd = [{}, { type: 'text' }, { type: 'path', d: 'nonsense' }, { type: 'shape', x: 'a', y: null, w: -5, h: 1e99 }, { type: 'arrow' }, { type: 'icon', icon: 7 }, { type: 'text', text: 'x', orbit: 'y', move: {}, step: -3, ms: 'NaN', in: 'zzz', loop: 'zzz' }, { type: 'shape', fill: ['red', 'blue'], stroke: 5, rotate: 'x', opacity: 'y' }, { type: 'picture', svg: '<svg' }, { type: 'line', x1: Infinity }];
    const { deck } = free(odd);
    expect(() => validateDeck(structuredClone(deck))).not.toThrow();
    expect(() => timelineOf(deck.slides[0])).not.toThrow();
  });
});

describe('the message for an assistant', () => {
  const guide = guideText();
  it('names every layout and style, and leaves no gap', () => {
    for (const layout of LAYOUTS) expect(guide).toContain(`| \`${layout}\` |`);
    for (const { id } of STYLES) expect(guide).toContain(`- \`${id}\`:`);
    expect(guide).not.toContain('{{');
  });
  it('holds examples that work', () => {
    const [, example] = /```json\n([\s\S]*?)```/.exec(guide)!;
    const { deck, issues } = build(read(example));
    expect([deck.title, deck.slides.length, issues.map(i => i.code)]).toEqual(['Why bees matter', 2, ['picture-wanted']]);
    const elements = [...guide.matchAll(/`(\{ "type": "(?:text|shape|arrow|icon|path)".*?\})`/g)].map(m => JSON.parse(m[1]) as object);
    expect(elements).toHaveLength(5);
    // Each by itself, because the examples were not meant to stand together.
    for (const element of elements) expect(make([{ layout: 'free', elements: [element] }]).issues).toEqual([]);
  });
  it('carries what the person asked for', () => {
    const text = promptFor({ topic: 'น้ำสะอาด', audience: 'ม.5', count: 12, language: 'Thai', style: 'lagoon', pictures: 'both' });
    for (const part of ['"น้ำสะอาด"', 'ม.5', 'about 12 slides', 'Thai', '`lagoon`', '.kslide']) expect(text).toContain(part);
    expect(text.length).toBeLessThan(14_000);
    expect(promptFor({ topic: ' ', audience: '', count: 0, language: 'English', style: '', pictures: 'none' })).toContain('ask me for the topic first');
  });
});
