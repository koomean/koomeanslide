import { beforeAll, describe, expect, it, vi } from 'vitest';
import icons from '../src/ai/icons.json';
import { buildAiDeck } from '../src/ai/build';
import type { IconSet } from '../src/ai/icons';
import { fixMessage, ISSUES } from '../src/ai/issues';
import { readAnswer, type AiDeck, type AiSlide } from '../src/ai/read';
import { walk } from '../src/model/transform';
import type { Slide, SlideElement } from '../src/model/types';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});

const read = (text: string): AiDeck => { const deck = readAnswer(text); if (!deck) throw new Error('no slides'); return deck; };
const deckOf = (slides: unknown, more: object = {}): string => JSON.stringify({ format: 'kslide-ai', title: 'T', slides, ...more });
/** One slide the way it is read, and what the reader has to say about it. */
const one = (slide: object): AiSlide & { said: string[] } => { const ai = read(deckOf([slide])); return { ...ai.slides[0], said: ai.issues.map(i => (i.detail ? `${i.code}: ${i.detail}` : i.code)) }; };
const make = (slides: object[]) => buildAiDeck(read(deckOf(slides)), { icons: icons as IconSet, pictures: new Map() });
const all = (slide: Slide): SlideElement[] => { const out: SlideElement[] = []; walk(slide.elements, el => { out.push(el); }); return out; };
const wordsIn = (e: SlideElement): string => ((e.type === 'text' || e.type === 'shape') && e.text ? e.text.paragraphs.map(p => p.runs.map(r => r.text).join('')).join('\n') : '');
const said = (slide: Slide): string => all(slide).map(wordsIn).filter(Boolean).join('\n').replaceAll('\v', ' ');
const saying = (slide: Slide, text: string): SlideElement => { const e = all(slide).find(el => wordsIn(el) === text); if (!e) throw new Error(`"${text}" is not on the slide`); return e; };
const titles = (ai: AiDeck): string[] => ai.slides.map(s => s.title);
const chart = (c: object, more: object = {}) => { const s = one({ layout: 'chart', title: 'C', chart: c, ...more }); return { ...s.chart!, said: s.said, values: s.chart?.series.map(x => x.values) }; };

describe('which choice of a quiz is right', () => {
  const planets = ['Earth', 'Mars', 'Jupiter', 'Venus'], ask = (more: object, items: unknown = planets) => one({ layout: 'quiz', title: 'Which planet is the largest?', items, ...more });

  it('understands the ways to name it', () => {
    for (const more of [
      { answer: 3 }, { answer: '3' }, { answer: 'C' }, { answer: 'c)' }, { answer: 'Jupiter' }, { answer: 'jupiter.' }, { answer: 'C) Jupiter' }, { answer: 'ค. Jupiter' }, { answer: 'Option 3' }, { answer: 'ข้อ ค' }, { answer: 'ตัวเลือกที่ 3' },
      { correct_answer: 'Jupiter' }, { correctAnswer: 'C' }, { answerIndex: 2 }, { correct_index: 2 },
    ]) expect({ ...more, ...ask(more) }).toMatchObject({ answer: 2, said: [] });
    expect(ask({}, planets.map(text => ({ text, correct: text === 'Jupiter' })))).toMatchObject({ answer: 2, said: [] });
    expect(ask({ answer: 'Jupiter' }, ['A) Earth', 'B) Jupiter'])).toMatchObject({ answer: 1, said: [] });
    expect(ask({ answer: 4 }, ['3', '4', '5'])).toMatchObject({ answer: 1 });
  });

  it('never takes the first choice when nothing says which one is right', () => {
    for (const more of [{}, { answer: null }, { answer: '' }, { answer: 0 }, { answer: 'Pluto' }, { answer: 9 }]) {
      const s = ask(more);
      expect(s.answer).toBe(-1);
      expect(s.said[0]).toMatch(/^quiz/);
    }
    expect(ask({}, planets.map(text => ({ text, correct: true }))).answer).toBe(-1);
    expect(fixMessage(read(deckOf([{ layout: 'quiz', title: 'Q', items: planets }])).issues)).toContain('counted from 1');
  });
});

describe('answers that go on in another block', () => {
  const fence = '```', slide = (i: number) => `{ "layout": "bullets", "title": "Slide ${i}", "items": ["Point ${i}a", "Point ${i}b"] }`;
  const start = `Here it is.\n${fence}json\n{ "format": "kslide-ai", "title": "Deck", "slides": [\n{ "layout": "cover", "title": "Deck" },\n${slide(1)},\n`, five = ['Deck', 'Slide 1', 'Slide 2', 'Slide 3'];

  it('puts the parts together, whatever the second one begins with', () => {
    for (const [before, after] of [['', ''], ['[\n', '\n]'], ['{ "slides": [', '] }'], ['{ "title": "Deck", "slides": [', '] }'], ['', '\n] }']]) {
      const ai = read(`${start}${slide(2)},\n${fence}\n\nHere is the rest.\n\n${fence}json\n${before}${slide(3)}${after}\n${fence}`);
      expect(titles(ai)).toEqual(five);
      expect(ai.issues).toEqual([]);
    }
  });

  it('goes on inside a slide that broke off, and keeps the marks of the block out of the words', () => {
    const [first, second] = slide(2).split(' "Point 2b"'), rest = `, ${slide(3)} ] }\n${fence}`;
    for (const text of [`${start}${first}\n${fence}\n${fence}json\n "Point 2b"${second}${rest}`, `${start}${first} "Point\n${fence}\n${fence}json\n2b"${second}${rest}`]) {
      const ai = read(text);
      expect(titles(ai)).toEqual(five);
      expect(ai.slides[2].items.map(i => i.text.replace(/\s+/, ' '))).toEqual(['Point 2a', 'Point 2b']);
      expect(JSON.stringify(ai)).not.toContain('`');
    }
  });

  it('takes the slide that broke off from the second part, where it comes again', () => {
    const ai = read(`${start}{ "layout": "bullets", "title": "Slide 2", "items": ["Poi\n${fence}\n${fence}json\n{ "slides": [ ${slide(2)}, ${slide(3)} ] }\n${fence}`);
    expect(titles(ai)).toEqual(five);
    expect(ai.slides[2].items).toHaveLength(2);
  });
});

describe('values of a chart', () => {
  it('leaves a gap where a value is missing', () => {
    const labels = ['2021', '2022', '2023', '2024'];
    for (const gap of [null, 'N/A', '-', '', 'ไม่มีข้อมูล']) expect(chart({ labels, values: [40, gap, 52, 61] })).toMatchObject({ values: [[40, NaN, 52, 61]], said: [] });
    expect(chart({ labels, series: [{ name: 'A', values: [1, 2, 3, 4] }, { name: 'B', values: [5] }] }).values).toEqual([[1, 2, 3, 4], [5, NaN, NaN, NaN]]);

    for (const type of ['column', 'bar', 'line', 'area', 'pie', 'donut']) {
      const { deck } = make([{ layout: 'chart', title: 'C', chart: { type, labels, values: [40, null, 52, 61], highlight: 2 } }]);
      expect(JSON.stringify(deck.slides[0])).not.toMatch(/NaN|Infinity/);
      // Only the scale beside an area begins with a 0.
      expect(said(deck.slides[0]).split('\n').filter(t => /^0\b/.test(t))).toHaveLength(type === 'area' ? 1 : 0);
    }
  });

  it('breaks the line off at a gap and still marks a point that stands alone', () => {
    const runs = (values: unknown[]): number[][] => all(make([{ layout: 'chart', title: 'C', chart: { type: 'line', labels: ['a', 'b', 'c', 'd', 'e'], values } }]).deck.slides[0])
      .flatMap(e => (e.type === 'shape' && e.geom.kind === 'path' && e.geom.subpaths.every(p => !p.closed) ? [e.geom.subpaths.map(p => p.nodes.length)] : []));
    expect(runs([1, 2, 3, 4, 5])).toEqual([[5]]);
    expect(runs([1, 2, null, 4, 5])).toEqual([[2, 2]]);
    expect(runs([1, 2, null, 4, null])).toEqual([[2]]);
    expect(runs([1, null, 3, null, 5])).toEqual([]);
    expect(said(make([{ layout: 'chart', title: 'C', chart: { type: 'line', labels: ['a', 'b', 'c'], values: [100, null, 250] } }]).deck.slides[0])).toMatch(/100[^]*250/);
  });

  it('reads lists within a list as series or as rows, never as one long number', () => {
    const labels = ['Q1', 'Q2', 'Q3'];
    expect(chart({ labels, series: ['North', 'South'], values: [[12, 18, 27], [10, 15, 21]] })).toMatchObject({ labels, series: [{ name: 'North', values: [12, 18, 27] }, { name: 'South', values: [10, 15, 21] }] });
    expect(chart({ data: [['2020', 10], ['2021', 20]] })).toMatchObject({ labels: ['2020', '2021'], values: [[10, 20]] });
    expect(chart({ data: [['Year', 'Tea', 'Coffee'], ['2020', 10, 5], ['2021', 20, 6]] })).toMatchObject({ labels: ['2020', '2021'], series: [{ name: 'Tea', values: [10, 20] }, { name: 'Coffee', values: [5, 6] }] });
    expect(chart({ data: { Tea: 10, Coffee: 20 } })).toMatchObject({ labels: ['Tea', 'Coffee'], values: [[10, 20]] });
    expect(chart({ labels: ['a', 'b'], values: ['1 200 000', '2020 10'] })).toMatchObject({ values: [[1200000, NaN]], said: ['chart-value: 2020 10'] });
  });

  it('counts the words for size, and takes over the unit', () => {
    const labels = ['a', 'b', 'c'];
    expect(chart({ labels, values: ['$1.2M', '$800K', '$2.5B'] })).toMatchObject({ values: [[1.2e6, 8e5, 2.5e9]], unit: '$', said: [] });
    expect(chart({ labels, values: ['2.5 ล้าน', '800,000', '3 แสน'] })).toMatchObject({ values: [[2.5e6, 8e5, 3e5]], said: [] });
    expect(chart({ labels, values: ['2.5 ล้านบาท', '1.8 ล้านบาท', '4 ล้านบาท'] })).toMatchObject({ values: [[2.5, 1.8, 4]], unit: 'ล้านบาท' });
    expect(chart({ labels, values: ['45%', '30%', '12.5%'] })).toMatchObject({ values: [[45, 30, 12.5]], unit: '%', said: [] });
    expect(chart({ labels, values: ['(5)', '−3', '+4'] }).values).toEqual([[-5, -3, 4]]);
    expect(chart({ labels, values: [1, 2, 3], unit: 'kg' })).toMatchObject({ values: [[1, 2, 3]], unit: 'kg' });
  });

  it('says which values it could not use', () => {
    expect(chart({ labels: ['a', 'b', 'c'], values: [5, '10-15', '1/2'] })).toMatchObject({ values: [[5, NaN, NaN]], said: ['chart-value: 10-15, 1/2'] });
    expect(chart({ labels: ['a', 'b'], values: ['5 kg', '3 km'] }).said).toEqual(['chart-value: kg, km']);
    expect(one({ layout: 'chart', title: 'C', chart: { labels: ['a'], values: ['10-15'] } }).said).toEqual(['chart']);
  });

  it('highlights only what is there', () => {
    const c = { type: 'donut', labels: ['A', 'B', 'C'], values: [10, 20, 30] };
    for (const [highlight, at] of [[2, 1], ['B', 1], [5, -1], [0, -1], ['Z', -1], [undefined, -1]] as const) expect(chart({ ...c, highlight }).highlight).toBe(at);
    expect(chart({ values: [1, 2], highlight: '' }).highlight).toBe(-1);
    expect(chart({ ...c, values: [10, null, 30], highlight: 2 }).highlight).toBe(-1);
    expect(said(make([{ layout: 'chart', title: 'C', chart: { ...c, highlight: 5 } }]).deck.slides[0])).toContain('50%');
  });
});

describe('drawing a chart', () => {
  const draw = (c: object, more: object = {}): Slide => make([{ layout: 'chart', title: 'C', chart: c, ...more }]).deck.slides[0];
  const apart = (a: SlideElement, b: SlideElement): boolean => a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1;

  it('keeps the numbers of negative bars off the names', () => {
    const column = draw({ type: 'column', labels: ['2020', '2021', '2022', '2023'], values: [-12, 5, -30, 18], unit: '%' }), bar = draw({ type: 'bar', labels: ['Bangkok branch', 'Chiang Mai branch', 'Phuket branch'], values: [-12, 5, -30] });
    expect(apart(saying(column, '-30%'), saying(column, '2022'))).toBe(true);
    expect(apart(saying(bar, '-30'), saying(bar, 'Phuket branch'))).toBe(true);
    expect(said(draw({ type: 'bar', labels: ['a', 'b'], values: ['-$5', '$8'] }))).toContain('-$5');
  });

  it('draws an axis when the numbers do not fit above the columns', () => {
    const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], values = labels.map((_, i) => 1250000 + i * 100000);
    const many = said(draw({ labels, values, unit: 'baht', highlight: 12 }, { text: 'Sales grow all year because of gifts.' })), few = said(draw({ labels: labels.slice(0, 3), values: [1, 2, 3] }));
    expect(many).toContain('2,000,000');
    expect(many).not.toContain('1,250,000');
    expect(many).toContain('Dec');
    expect(few.split('\n')).toEqual(expect.arrayContaining(['1', '2', '3']));
    expect(few.split('\n')).not.toContain('0');
  });

  it('continues a long legend on the next line', () => {
    const names = ['North America', 'Europe', 'Asia Pacific', 'Latin America', 'Middle East and Africa'], slide = draw({ type: 'line', labels: ['1', '2'], series: names.map((name, i) => ({ name, values: [i, i + 1] })) }, { text: 'Asia grows.' });
    const words = saying(slide, 'Asia grows.'), key = names.map(n => saying(slide, n));
    expect(Math.max(...key.map(e => e.x + e.w))).toBeLessThanOrEqual(words.x);
    expect(new Set(key.map(e => e.y)).size).toBe(2);
  });
});

describe('more than fits on one slide', () => {
  it('divides a wide table, and every part begins with the first column', () => {
    const head = ['Plan', ...Array.from({ length: 12 }, (_, i) => `M${i + 1}`)], { deck, issues } = make([{ layout: 'table', title: 'Year', table: { head, rows: [head.map((_, i) => (i ? `v${i}` : 'Sales'))] } }]);
    expect(deck.slides).toHaveLength(2);
    for (const s of deck.slides) expect(said(s)).toMatch(/Plan[^]*Sales/);
    for (const name of head) expect(deck.slides.filter(s => said(s).split('\n').includes(name)).length).toBe(name === 'Plan' ? 2 : 1);
    expect(issues.map(i => i.code)).toEqual(['split']);
  });

  it('gives each year of a pie and each handful of lines a chart of its own', () => {
    const labels = ['A', 'B'], pie = make([{ layout: 'chart', title: 'Share', chart: { type: 'pie', labels, series: [{ name: '2023', values: [1, 2] }, { name: '2024', values: [3, 4] }] } }]).deck.slides;
    expect(pie.map(s => said(s).includes('2023'))).toEqual([true, false]);
    expect(said(pie[1])).toContain('2024');
    const lines = make([{ layout: 'chart', title: 'Many', chart: { type: 'line', labels, series: Array.from({ length: 8 }, (_, i) => ({ name: `Series ${i + 1}`, values: [i, i + 1] })) } }]).deck.slides;
    expect(lines).toHaveLength(2);
    for (let i = 1; i <= 8; i++) expect(lines.filter(s => said(s).includes(`Series ${i}`))).toHaveLength(1);
  });

  it('keeps a name without a value, and tells what it had to leave out', () => {
    expect(chart({ labels: ['Jan', 'Feb', 'Mar', 'Apr'], values: [1, 2, 3] })).toMatchObject({ labels: ['Jan', 'Feb', 'Mar', 'Apr'], values: [[1, 2, 3, NaN]] });
    expect(chart({ labels: ['a', 'b'], series: Array.from({ length: 26 }, (_, i) => ({ name: `S${i + 1}`, values: [1, 2] })) }).said).toEqual(['left-out: S25, S26']);
  });
});

describe('rows of a table written as objects', () => {
  const rows = [{ Name: 'Tea', Price: 10, Note: 'hot' }, { Name: 'Water', Note: 'free' }, { Note: 'cold', Name: 'Juice', Price: 25 }], right = [['Tea', '10', 'hot'], ['Water', '', 'free'], ['Juice', '25', 'cold']];

  it('puts every value under its own name', () => {
    expect(one({ layout: 'table', title: 'T', table: { rows } }).table).toEqual({ head: ['Name', 'Price', 'Note'], rows: right });
    expect(one({ layout: 'table', title: 'T', table: { head: ['note', 'NAME', 'price'], rows } }).table).toEqual({ head: ['note', 'NAME', 'price'], rows: right.map(([name, price, note]) => [note, name, price]) });
    expect(one({ layout: 'table', title: 'T', table: { head: ['Name', 'Price'], rows } }).table).toEqual({ head: ['Name', 'Price', 'Note'], rows: right });
  });
});

describe('fields under other names', () => {
  const texts = (s: AiSlide): string => JSON.stringify([s.subtitle, s.text, s.items, s.blocks]);

  it('reads names without regard to capitals, "_" and "-"', () => {
    for (const name of ['bullet_points', 'bulletPoints', 'key-points', 'KeyPoints', 'Items']) expect(one({ layout: 'bullets', title: 'T', [name]: ['one', 'two'] })).toMatchObject({ items: [{ text: 'one' }, { text: 'two' }], said: [] });
    expect(one({ layout: 'bullets', title: 'T', items: ['a'], speakerNotes: 'Say hello.' })).toMatchObject({ notes: 'Say hello.', said: [] });
  });

  it('finds the two sides of a slide', () => {
    const sides = [{ title: 'Bees', items: [{ text: 'honey' }] }, { title: 'Wasps', items: [{ text: 'insects' }] }];
    const left = { title: 'Bees', items: ['honey'] }, right = { title: 'Wasps', items: ['insects'] };
    for (const layout of ['two-column', 'compare']) expect(one({ layout, title: 'T', left, right })).toMatchObject({ blocks: sides, said: [] });
    expect(one({ layout: 'comparison', title: 'T', left_title: 'Bees', left_items: ['honey'], right_title: 'Wasps', right_items: ['insects'] })).toMatchObject({ blocks: sides, said: [] });
    expect(one({ layout: 'compare', title: 'T', pros: ['cheap'], cons: ['weak'] }).blocks.map(b => b.title)).toEqual(['Pros', 'Cons']);
    expect(one({ layout: 'compare', title: 'T', pros: ['ราคาถูก'], cons: ['ช้า'] }).blocks.map(b => b.title)).toEqual(['ข้อดี', 'ข้อเสีย']);
    expect(one({ layout: 'swot', title: 'T', strengths: ['good coffee'], weaknesses: ['small'], opportunities: ['tourists'], threats: ['rent'] })).toMatchObject({ layout: 'diagram', kind: 'swot', items: [{ title: 'Strengths', text: '• good coffee' }, {}, {}, { title: 'Threats' }], said: [] });
  });

  it('unpacks what lies in one field', () => {
    expect(one({ layout: 'bullets', title: 'T', content: { bullets: ['one', 'two'] } })).toMatchObject({ items: [{ text: 'one' }, { text: 'two' }], said: [] });
    expect(one({ layout: 'text', title: 'T', content: { text: 'A paragraph' } })).toMatchObject({ text: 'A paragraph', said: [] });
  });

  it('keeps dates, events and units with their items', () => {
    expect(one({ layout: 'timeline', title: 'T', milestones: [{ year: 1990, event: 'Company founded' }] })).toMatchObject({ items: [{ when: '1990', title: 'Company founded' }], said: [] });
    expect(one({ layout: 'numbers', title: 'T', items: [{ value: 27, unit: '%', title: 'Share' }, { value: 5, unit: '$', title: 'Price' }, { value: 5.4, unit: 'million baht', title: 'Revenue' }] }).items).toMatchObject([{ value: '27%' }, { value: '$5' }, { value: '5.4', text: 'million baht' }]);
    expect(one({ layout: 'agenda', title: 'T', items: [{ time: '09:00', title: 'Start' }] }).items[0].title).toBe('09:00 Start');
  });

  it('keeps every text, and the words of others apart from a quotation', () => {
    const s = one({ layout: 'bullets', title: 'T', items: ['x'], text: 'main', description: 'more', takeaway: 'so', conclusion: 'then', callout: 'look' });
    for (const word of ['main', 'more', 'so', 'then', 'look']) expect(texts(s)).toContain(word);
    expect(one({ layout: 'cards', title: 'T', items: [{ title: 'Card', subtitle: 'sub', text: 'text', caption: 'cap' }] }).items[0].text).toBe('sub\ntext\ncap');
    expect(one({ layout: 'quote', quote: 'The real quotation', text: 'My explanation', by: 'A. Einstein' })).toMatchObject({ text: 'The real quotation', by: 'A. Einstein', items: [{ text: 'My explanation' }], said: [] });
  });

  it('names what it could not place, once for each slide, but no hints about looks', () => {
    const s = one({ layout: 'bullets', title: 'T', items: [{ text: 'a', moral: 'Always be kind' }, { text: 'b', moral: 'Never be late' }], homework: 'Read page 5' });
    expect(s.said).toEqual(['unknown-field: items.moral, homework']);
    expect(one({ layout: 'bullets', title: 'T', items: ['a'], id: 'slide 1', slide_number: 3, duration: '2 minutes', layout_hint: 'two rows', imagePrompt: 'a red fox', theme: 'dark blue', visual_notes: 'keep it calm' }).said).toEqual([]);
    expect(fixMessage([{ slide: 2, code: 'unknown-field', detail: 'homework' }])).toContain('Slide 2 ("homework")');
  });
});

describe('a slide outside the whole set', () => {
  const deck = deckOf([{ layout: 'cover', title: 'Deck' }, { layout: 'bullets', title: 'One', items: ['a'] }]), example = '```json\n{ "layout": "quote", "text": "Your quote here", "by": "Name" }\n```';

  it('counts as an example, before the set and after it', () => {
    for (const text of [`${deck}\nTo add another slide, paste this:\n${example}`, `Each slide looks like this:\n${example}\n${deck}`]) {
      const ai = read(text);
      expect(titles(ai)).toEqual(['Deck', 'One']);
      expect(ai.issues).toMatchObject([{ slide: 0, code: 'example' }]);
      expect(fixMessage(ai.issues)).toBe('');
    }
  });

  it('is a slide where there is no set', () => {
    expect(read(example).slides).toHaveLength(1);
    expect(titles(read('{"layout":"cover","title":"A"}\n{"layout":"text","title":"B","text":"b"}'))).toEqual(['A', 'B']);
  });
});

describe('signs of web pages and Markdown', () => {
  it('shows the words without them', () => {
    const text = (t: string): string => one({ layout: 'text', title: 'T', text: t }).text;
    for (const [from, to] of [
      ['R&amp;D', 'R&D'], ['It&#39;s cheap', "It's cheap"], ['5 &gt; 3', '5 > 3'], ['*A short story*', 'A short story'], ['the *Apis mellifera* bee', 'the Apis mellifera bee'], ['`npm run build`', 'npm run build'],
      ['[Link text](https://example.com/a)', 'Link text'], ['***very bold***', '**very bold**'], ['## Text', 'Text'], ['a<br>b', 'a\nb'],
    ]) expect(text(from)).toBe(to);
    for (const same of ['**bold** stays', '2*3*4 = 24', '2 * 3 * 4', '# of visitors', 'AT&T', 'C# and #1', 'a_b_c', '[1] and (2)']) expect(text(same)).toBe(same);
    const ai = read(JSON.stringify({ title: '**My deck**', slides: [{ layout: 'cover', title: '# My deck' }] }));
    expect([ai.title, ai.slides[0].title]).toEqual(['My deck', 'My deck']);
  });
});

describe('slides wrapped in something else', () => {
  const cover = { layout: 'cover', title: 'Wrapped' }, second = { layout: 'bullets', title: 'Second', items: ['He said "hi"', 'b'] }, slides = [cover, second];

  it('finds them in every wrapping', () => {
    const inner = deckOf(slides);
    for (const text of [
      JSON.stringify(inner), JSON.stringify({ response: inner }), JSON.stringify(JSON.stringify(inner)), inner.replaceAll('"', '&quot;').replaceAll('\\&quot;', '\\\\&quot;').replaceAll('\\\\&quot;', "'"),
      deckOf({ slide1: cover, slide2: second }), deckOf(slides.map(slide => ({ slide }))), deckOf([slides]), JSON.stringify({ presentation: { title: 'T', slides } }), JSON.stringify({ data: { deck: { pages: slides } } }),
    ]) expect(titles(read(text))).toEqual(['Wrapped', 'Second']);
    expect(read(JSON.stringify(inner)).slides[1].items[0].text).toBe('He said "hi"');
  });

  it('makes a divider of each section with a name', () => {
    const ai = read(JSON.stringify({ title: 'T', sections: [{ title: 'Part 1', slides }, { title: 'Part 2', slides: [{ layout: 'text', title: 'Third', text: 'x' }] }] }));
    expect(ai.slides.map(s => [s.layout, s.title])).toEqual([['cover', 'Wrapped'], ['bullets', 'Second'], ['section', 'Part 2'], ['text', 'Third']]);
  });
});

describe('the reader as a whole', () => {
  it('has words in both languages for every remark', () => {
    for (const { text } of Object.values(ISSUES)) { expect(text.en).toMatch(/^[A-Z]/); expect(text.th).toMatch(/[\u0e00-\u0e7f]/); }
  });

  it('stays quick with long repeated texts', () => {
    const start = performance.now();
    for (const part of ['*a ', '***a', '`', '[a](', '\n#', '&#', '\n```', '```{', '```{ "a": 1, ', '1 000 ', '1,', '\\"', '&quot;', 'ข้อ ', 'a: ']) {
      const long = part.repeat(20_000);
      readAnswer(part.repeat(60_000));
      readAnswer(deckOf([{ layout: 'text', title: long, text: long }, { layout: 'quiz', title: 'Q', items: [long, 'b'], answer: long }, { layout: 'chart', title: 'C', chart: { labels: [long], values: [long, 3] } }]));
    }
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
