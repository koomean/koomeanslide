import { beforeAll, describe, expect, it, vi } from 'vitest';
import icons from '../src/ai/icons.json';
import { buildAiDeck } from '../src/ai/build';
import type { IconSet } from '../src/ai/icons';
import { readAnswer } from '../src/ai/read';
import { STYLES } from '../src/ai/styles';
import { walk } from '../src/model/transform';
import type { Deck, Slide } from '../src/model/types';
import { layoutText } from '../src/render/text/layout';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});

const make = (slides: object[], style = 'clean') => buildAiDeck(readAnswer(JSON.stringify({ format: 'kslide-ai', title: 'T', style, slides }))!, { icons: icons as IconSet, pictures: new Map() });

/* ---------------------------------------------------------------- measuring */

interface Box { x: number; y: number; w: number; h: number }
interface Words extends Box { t: string; size: number; line: number }

/** Where the letters of a slide really are, and the cards they may stand on. */
function measured(slide: Slide, deck: Deck): { texts: Words[]; cards: Box[] } {
  const texts: Words[] = [], cards: Box[] = [];
  walk(slide.elements, (el, _parent, m) => {
    const x = m[4] + el.x, y = m[5] + el.y;
    if (el.type === 'shape' && el.geom.kind === 'preset' && /^(rect|roundRect)$/.test(el.geom.preset) && el.w > 90 && el.w < 1200 && el.h > 36) cards.push({ x, y, w: el.w, h: el.h });
    if (el.type !== 'text') return;
    const t = el.text.paragraphs.map(p => p.runs.map(r => r.text).join('')).join('\n'), { lines, fontScale } = layoutText(el.text, el.w, el.h, deck.theme), full = lines.filter(l => l.width);
    if (!full.length) return;
    const left = Math.min(...full.map(l => l.x)), top = Math.min(...full.map(l => l.y - l.ascent)), size = Math.min(...el.text.paragraphs.flatMap(p => p.runs.map(r => r.style?.size ?? el.text.style.size))) * fontScale;
    texts.push({ t, x: x + left, y: y + top, w: Math.max(...full.map(l => l.x + l.width)) - left, h: Math.max(...full.map(l => l.y + l.descent)) - top, size, line: full[0].ascent + full[0].descent });
  });
  return { texts, cards };
}

/** What a reader would complain about. Lines have a little air above and below the letters, which may touch. */
function faults(slide: Slide, deck: Deck, least = 17): string[] {
  const { texts, cards } = measured(slide, deck), out: string[] = [], s = (a: Words) => a.t.slice(0, 24), air = (a: Words) => a.line * 0.12;
  texts.forEach((a, i) => {
    if (a.size < least - 0.05) out.push(`"${s(a)}" is set at ${a.size.toFixed(1)}`);
    if (a.x < -1 || a.y < 0 || a.x + a.w > 1281 || a.y + a.h > 700) out.push(`"${s(a)}" leaves the slide`);
    const card = cards.filter(c => a.x >= c.x - 2 && a.x < c.x + c.w && a.y + a.line / 2 >= c.y && a.y + a.line / 2 < c.y + c.h).sort((p, q) => p.w * p.h - q.w * q.h)[0];
    if (card && (a.y + air(a) < card.y || a.y + a.h - air(a) > card.y + card.h || a.x + a.w > card.x + card.w)) out.push(`"${s(a)}" leaves its card`);
    for (const b of texts.slice(i + 1)) {
      // The mark before a quote is ornament, and the right answer of a quiz lies on itself until it is shown.
      if (a.t === '“' || b.t === '“' || (a.t === b.t && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 6)) continue;
      const over = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), down = Math.min(a.y + a.h - air(a), b.y + b.h - air(b)) - Math.max(a.y + air(a), b.y + air(b));
      if (over > 1 && down > 0) out.push(`"${s(a)}" lies on "${s(b)}"`);
    }
  });
  return out;
}
const allFaults = (deck: Deck): string[] => deck.slides.flatMap((slide, i) => faults(slide, deck).map(f => `${i + 1} ${slide.name}: ${f}`));
const said = (slide: Slide, deck: Deck): string => measured(slide, deck).texts.map(t => t.t).join('\n').replaceAll('\v', ' ');

/* ---------------------------------------------------------------- the most the guide allows */

const WORDS = {
  en: {
    title: 'Eight good reasons to put solar panels on ordinary family roofs before next summer',
    short: 'Six reasons to put solar on the roof',
    sub: 'What a year of measurements on forty homes in three provinces has shown us so far',
    source: 'Department of Alternative Energy, household survey 2024, chapter three',
    big: 'of Thai households say they pay more for electricity than in 2019, mostly low income families outside the cities',
    names: ['Lower monthly electricity bills', 'Cleaner air in cities', 'Power during a blackout', 'Very little regular maintenance', 'Higher resale property value', 'New skilled local jobs', 'Lessons for every school', 'Roofs that do not qualify'],
    when: ['January 1998', '2003', 'March 2010', '2015', '2022', 'December 2024'], value: ['27%', '1.2 million', '3 times', '฿4,500'],
    cells: ['Rooftop with battery', '185,000 baht', 'about seven years', 'needs a yearly check by an electrician', 'homes used all day', 'good'],
    texts: [
      'A five kilowatt roof system covers most daytime use and cuts family bills by half',
      'Every rooftop replaces power from gas and coal plants that would otherwise burn all day',
      'With a small battery the fridge, lights and router keep running when the grid fails',
      'Panels have no moving parts, so one yearly wash and inspection are normally quite enough',
      'Buyers pay more for homes with working panels because savings start on the first day',
      'Installers, electricians and inspectors find steady work in every province that builds more solar roofs',
      'Schools can teach physics with the numbers their own roof sends to a public screen',
      'Shaded roofs, old wiring and heritage rules are the three most common reasons for refusal',
    ],
  },
  th: {
    title: 'แปดเหตุผลที่บ้านธรรมดาควรติดแผงโซลาร์เซลล์บนหลังคาก่อนถึงหน้าร้อนปีหน้า',
    short: 'หกเหตุผลที่ควรติดโซลาร์บนหลังคา',
    sub: 'ผลจากการวัดจริงตลอดหนึ่งปีในบ้านสี่สิบหลังจากสามจังหวัดทั่วประเทศ',
    source: 'กรมพัฒนาพลังงานทดแทนและอนุรักษ์พลังงาน รายงานสำรวจครัวเรือน 2567 บทที่สาม',
    big: 'ของครัวเรือนไทยบอกว่าจ่ายค่าไฟแพงขึ้นกว่าปี 2562 โดยเฉพาะครอบครัวรายได้น้อยในต่างจังหวัด',
    names: ['ค่าไฟรายเดือนลดลงอย่างเห็นได้ชัด', 'อากาศในเมืองสะอาดขึ้นกว่าเดิม', 'มีไฟใช้แม้ในช่วงเวลาไฟดับ', 'ดูแลรักษาง่ายและไม่จุกจิก', 'บ้านขายต่อได้ราคาดีขึ้น', 'เกิดงานฝีมือใหม่ในท้องถิ่น', 'บทเรียนจริงสำหรับทุกโรงเรียน', 'หลังคาแบบไหนที่ติดตั้งไม่ได้'],
    when: ['มกราคม 2541', '2546', 'มีนาคม 2553', '2558', '2565', 'ธันวาคม 2567'], value: ['27%', '1.2 ล้าน', '3 เท่า', '฿4,500'],
    cells: ['หลังคาพร้อมแบตเตอรี่', '185,000 บาท', 'ราวเจ็ดปี', 'ต้องให้ช่างไฟตรวจทุกปี', 'บ้านที่ใช้ไฟทั้งวัน', 'ดี'],
    texts: [
      'ระบบขนาดห้ากิโลวัตต์ครอบคลุมการใช้ไฟกลางวันเกือบทั้งหมด และลดค่าไฟของครอบครัวได้ราวครึ่งหนึ่ง',
      'ทุกหลังคาช่วยลดไฟจากโรงไฟฟ้าก๊าซและถ่านหินที่ต้องเดินเครื่องตลอดทั้งวันทั้งคืน',
      'แบตเตอรี่ขนาดเล็กช่วยให้ตู้เย็น หลอดไฟ และเราเตอร์ทำงานต่อได้เมื่อไฟจากการไฟฟ้าดับ',
      'แผงไม่มีชิ้นส่วนเคลื่อนไหว จึงล้างปีละครั้งและตรวจระบบปีละหนก็เพียงพอแล้ว',
      'ผู้ซื้อบ้านยอมจ่ายเพิ่มสำหรับบ้านที่มีแผงใช้งานได้ เพราะเริ่มประหยัดได้ตั้งแต่วันแรก',
      'ช่างติดตั้ง ช่างไฟ และผู้ตรวจสอบมีงานสม่ำเสมอในทุกจังหวัดที่ติดตั้งแผงเพิ่มขึ้น',
      'โรงเรียนใช้ตัวเลขจากหลังคาของตัวเองสอนวิชาฟิสิกส์ให้นักเรียนเห็นภาพจริงได้ทุกวัน',
      'หลังคาที่มีร่มเงา สายไฟเก่า และกฎอนุรักษ์อาคาร คือสามเหตุผลที่พบบ่อยเมื่อถูกปฏิเสธ',
    ],
  },
};
type Lang = keyof typeof WORDS;
const ICONS = ['sun', 'leaf', 'battery', 'wrench', 'wallet', 'users', 'book-open', 'house'];
const times = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** One slide of every layout, filled up. The longer form also has a title of two lines, a subtitle and a source. */
function fullest(lang: Lang, long: boolean): object[] {
  const w = WORDS[lang], text = (i: number) => w.texts[i % 8], item = (i: number) => ({ icon: ICONS[i], title: w.names[i], text: text(i) }), bare = (i: number) => ({ title: w.names[i], text: text(i) }), points = (from: number, n: number) => times(n, k => text(from + k));
  const head = long ? { title: w.title, subtitle: w.sub, source: w.source } : { title: w.short };
  return [
    { layout: 'cover', by: `${w.names[0]}, ${w.names[1]}` }, { layout: 'section' }, { layout: 'end', by: w.names[1] },
    { layout: 'agenda', items: points(0, 8) }, { layout: 'agenda', items: times(8, bare) },
    { layout: 'bullets', text: text(7), items: times(6, item) }, { layout: 'bullets', icon: 'sun', items: points(0, 6) }, { layout: 'bullets', picture: { describe: 'x' }, items: times(6, item) },
    { layout: 'text', icon: 'sun', text: times(3, i => `${text(i)} ${text(i + 1)} ${text(i + 2)}`).join('\n') },
    ...[2, 3, 4, 5, 6].map(n => ({ layout: 'cards', items: times(n, item) })), { layout: 'cards', items: times(6, bare) },
    ...[2, 3, 4].map(n => ({ layout: 'columns', columns: times(n, i => ({ title: w.names[i], icon: ICONS[i], items: points(i, 5) })) })),
    { layout: 'columns', columns: times(3, i => ({ title: w.names[i], text: text(i + 3), items: points(i, 5) })) },
    ...[3, 4, 5, 6].map(n => ({ layout: 'steps', items: times(n, item) })),
    ...[3, 4, 5, 6].map(n => ({ layout: 'timeline', items: times(n, i => ({ ...bare(i), when: w.when[i] })) })),
    ...[4, 6].map(n => ({ layout: 'compare', text: text(3), left: { title: w.names[0], icon: 'sun', items: points(0, n) }, right: { title: w.names[1], icon: 'leaf', items: points(2, n) } })),
    ...[1, 2, 3, 4].map(n => ({ layout: 'numbers', items: times(n, i => ({ value: w.value[i], title: n === 1 ? w.big : w.names[i], text: text(i) })) })),
    { layout: 'chart', chart: { type: 'column', labels: ['2020', '2021', '2022', '2023'], values: [12, 18, 27, 40], unit: '%' }, text: text(0), items: points(1, 3) },
    { layout: 'table', table: { head: w.names.slice(0, 6), rows: times(8, () => w.cells) }, text: text(0) },
    ...['cycle', 'pyramid', 'funnel'].flatMap(kind => [3, 4, 5, 6].map(n => ({ layout: 'diagram', kind, items: times(n, item) }))),
    ...[2, 3].map(n => ({ layout: 'diagram', kind: 'venn', items: times(n, item) })), { layout: 'diagram', kind: 'matrix', items: times(4, item) },
    { layout: 'quote', text: points(0, 3).join(' '), by: w.names[5] },
    ...['left', 'right'].map(side => ({ layout: 'picture', side, picture: { describe: 'A roof' }, text: text(0), items: points(1, 4) })),
    { layout: 'quiz', items: points(0, 6), answer: 3, text: text(6) }, { layout: 'quiz', items: w.names.slice(0, 4), answer: 2, text: text(6) },
  ].map(s => ({ ...head, ...s }));
}

describe('slides with the most the guide allows', () => {
  const kinds = (['en', 'th'] as const).flatMap(lang => [false, true].map(long => [lang, long ? 'a long title' : 'a short title', long] as const));
  it.each(kinds)('can be read: %s with %s', (lang, _name, long) => {
    const slides = fullest(lang, long), wrong = STYLES.flatMap(style => allFaults(make(slides, style.id).deck).map(f => `${style.id} ${f}`));
    expect(wrong).toEqual([]);
  });

  it.each(kinds)('lose no words: %s with %s', (lang, _name, long) => {
    for (const slide of fullest(lang, long)) {
      const { deck } = make([slide], 'sunset'), there = deck.slides.map(s => said(s, deck)).join('\n').replace(/\s+/g, ' ');
      const wanted = (v: unknown, key = ''): string[] => (typeof v === 'string' ? (/^(layout|icon|type|kind|side|unit|describe|labels)$/.test(key) ? [] : v.split('\n')) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => wanted(x, Array.isArray(v) ? key : k)) : []);
      for (const text of wanted(slide)) expect(there, JSON.stringify(slide).slice(0, 80)).toContain(text);
    }
  });
});

describe('slides that went wrong before', () => {
  const styles = STYLES.map(s => s.id), long = (n: number, from = 0) => { const w = WORDS.en.texts.join(' ').split(' '); return times(n, i => w[(from * 5 + i) % w.length]).join(' '); };
  const find = (words: Words[], t: string) => words.find(w => w.t.startsWith(t))!;
  const split = (issues: { code: string; detail?: string }[]) => issues.filter(i => i.code === 'split').map(i => i.detail);

  it.each(styles)('a timeline of six years has every text at its own dot, in %s', style => {
    const years = [['1969', 'ARPANET', 'Two computers send the first letters to each other'], ['1983', 'TCP/IP', 'One language for every network in the world'], ['1991', 'The Web', 'Pages and links open the network to everybody'], ['1998', 'Google', 'Search makes a chaotic web usable for ordinary people'], ['2007', 'iPhone', 'The whole internet moves into the pocket'], ['2022', 'ChatGPT', 'Talking to machines becomes an everyday habit']];
    const { deck, issues } = make([{ layout: 'timeline', title: 'Six moments', items: years.map(([when, title, text]) => ({ when, title, text })) }], style), { texts } = measured(deck.slides[0], deck), dots: number[] = [];
    walk(deck.slides[0].elements, (el, _parent, m) => { if (el.type === 'shape' && el.geom.kind === 'preset' && el.geom.preset === 'ellipse' && el.w > 15 && el.w < 30 && m[5] + el.y > 200) dots.push(m[4] + el.x); });
    expect(allFaults(deck)).toEqual([]);
    expect(issues).toEqual([]);
    expect(dots).toHaveLength(6);
    years.forEach(([when, title], i) => { for (const t of [when, title]) expect(Math.abs(find(texts, t).x - dots[i]), t).toBeLessThan(16); });
  });

  it.each(styles)('six cards keep their words inside, in %s', style => {
    for (const lang of ['en', 'th'] as const) for (const more of [{}, { subtitle: 'What owners say', source: 'Owner survey 2024' }]) {
      const w = WORDS[lang], { deck } = make([{ layout: 'cards', title: w.short, ...more, items: times(6, i => ({ icon: ICONS[i], title: w.names[i], text: w.texts[i] })) }], style);
      expect(allFaults(deck)).toEqual([]);
      expect(deck.slides.length).toBeLessThan(3);
      expect(deck.slides.map(s => measured(s, deck).cards.length).reduce((a, b) => a + b)).toBe(6);
    }
  });

  it('a quote shows its title, its subtitle and its source, but no title that only repeats the name', () => {
    const quote = { layout: 'quote', title: 'Why we do this', subtitle: 'A reminder', text: 'Every drop counts.', by: 'UN Water', source: 'World Water Report 2023' }, { deck } = make([quote]), { texts } = measured(deck.slides[0], deck);
    const [head, words, by, source] = ['Why we do this', 'Every drop counts.', 'UN Water', 'Source: World Water Report 2023'].map(t => find(texts, t));
    expect(head.t).toContain('A reminder');
    expect(head.y).toBeLessThan(words.y);
    expect(head.size).toBeLessThan(words.size);
    expect(by.y).toBeLessThan(source.y);
    const named = make([{ layout: 'quote', title: 'UN Water', text: 'Every drop counts.' }]).deck;
    expect(said(named.slides[0], named).match(/UN Water/g)).toHaveLength(1);
  });

  it.each(['cover', 'section', 'end'])('the source is there on the layout %s', layout => {
    for (const style of styles) {
      const { deck } = make([{ layout, title: 'พลังงานแสงอาทิตย์', subtitle: 'คู่มือสำหรับทุกบ้าน', source: 'ข้อมูลภายใน 2567' }], style);
      expect(said(deck.slides[0], deck)).toContain('ที่มา: ข้อมูลภายใน 2567');
      expect(allFaults(deck)).toEqual([]);
    }
  });

  it('the panel beside a large picture shows all that was written', () => {
    const { deck } = make([{ layout: 'picture', side: 'left', title: 'A reef', subtitle: 'At low tide', text: 'Coral is alive.', items: ['It grows', 'It breathes'], source: 'Own photo', picture: { describe: 'A reef' } }]);
    for (const t of ['A reef', 'At low tide', 'Coral is alive.', 'It grows', 'It breathes', 'Source: Own photo']) expect(said(deck.slides[0], deck)).toContain(t);
  });

  it.each(['en', 'th'] as const)('one large number stands clear of a long name and the text under it: %s', lang => {
    for (const style of styles) {
      const { deck } = make([{ layout: 'numbers', title: WORDS[lang].short, items: [{ value: '68%', title: WORDS[lang].big, text: WORDS[lang].texts[0] }] }], style), { texts } = measured(deck.slides[0], deck);
      const [value, name, text] = ['68%', WORDS[lang].big, WORDS[lang].texts[0]].map(t => find(texts, t));
      expect(deck.slides).toHaveLength(1);
      expect(allFaults(deck)).toEqual([]);
      expect(value.y).toBeLessThan(name.y);
      expect(name.y + name.h).toBeLessThanOrEqual(text.y + 1);
      expect(value.size).toBeGreaterThan(80);
    }
  });

  it('a comparison with more than fits goes on on the next slide, and its verdict comes last', () => {
    const side = (from: number) => ({ title: `Side ${from}`, items: times(8, i => long(18, from + i)) }), { deck, issues } = make([{ layout: 'compare', title: 'Which one', left: side(1), right: side(2), text: 'Take the first' }]);
    expect(split(issues)).toEqual(['2']);
    expect(deck.slides.map(s => said(s, deck).includes('Take the first'))).toEqual([false, true]);
    expect(deck.slides.map(s => ['Side 1', 'Side 2'].every(t => said(s, deck).includes(t)))).toEqual([true, true]);
    expect(allFaults(deck)).toEqual([]);
  });

  it('columns with more than fits are divided', () => {
    const { deck, issues } = make([{ layout: 'columns', title: 'Three', columns: times(3, i => ({ title: `Column ${i + 1}`, text: long(20, i), items: times(6, k => long(18, i + k)) })) }]);
    expect(split(issues)).toEqual([String(deck.slides.length)]);
    expect(deck.slides.length).toBeGreaterThan(1);
    expect(deck.slides.every(s => said(s, deck).includes('Column 3'))).toBe(true);
    expect(allFaults(deck)).toEqual([]);
  });

  it('what an end slide cannot hold comes before it', () => {
    const { deck, issues } = make([{ layout: 'cover', title: 'A' }, { layout: 'end', title: 'Thank you', subtitle: 'Take this home', text: long(20), by: 'me@example.com', items: times(6, i => long(18, i)) }]);
    expect(split(issues)).toEqual(['2']);
    expect(deck.slides.map(s => said(s, deck).includes('me@example.com'))).toEqual([false, false, true]);
    expect(said(deck.slides[1], deck)).toContain(long(18, 5));
    expect(allFaults(deck)).toEqual([]);
    expect(make([{ layout: 'end', title: 'Thank you', items: ['Ask us', 'Write to us'] }]).deck.slides).toHaveLength(1);
  });

  it('steps go on counting on the next slide, whose title says so only once', () => {
    const { deck } = make([{ layout: 'steps', title: 'Ten steps', items: times(10, i => ({ title: `Name ${i + 1}`, text: long(50, i) })) }]), names = deck.slides.map(s => measured(s, deck).texts.map(t => t.t));
    expect(names.flat().filter(t => /^\d+$/.test(t)).map(Number).sort((a, b) => a - b)).toEqual(times(10, i => i + 1));
    expect(names.length).toBeGreaterThan(2);
    expect(names.slice(1).every(n => n.includes('Ten steps (continued)'))).toBe(true);
    expect(allFaults(deck)).toEqual([]);
  });

  it('short slides stay whole', () => {
    const { deck, issues } = make([
      { layout: 'cards', title: 'Cards', items: times(6, i => ({ title: `Card ${i}`, text: 'A few words' })) }, { layout: 'compare', title: 'Which', left: { title: 'Old', items: ['slow', 'loud'] }, right: { title: 'New', items: ['fast', 'quiet'] }, text: 'The new one' },
      { layout: 'columns', title: 'Four', columns: times(4, i => ({ title: `Column ${i}`, items: ['One', 'Two', 'Three'] })) }, { layout: 'table', title: 'Table', table: { head: ['A', 'B'], rows: times(7, i => [`${i}`, 'x']) } },
    ]);
    expect(deck.slides).toHaveLength(4);
    expect(issues).toEqual([]);
  });
});
