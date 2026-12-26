import { readLoose, unescaped } from './loose';

/* Turns what an assistant wrote into slides with known fields. Names that are only nearly right are understood as well. */

export const LAYOUTS = [
  'cover', 'agenda', 'section', 'bullets', 'text', 'cards', 'columns', 'steps', 'timeline', 'compare', 'numbers', 'chart', 'table', 'quote', 'picture', 'diagram', 'quiz', 'end', 'free',
] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Raw = Record<string, unknown>;
export interface Picture {
  /** a drawing the assistant made, or a file it put into its answer */
  svg: string; data: string;
  describe: string;
  /** what to look for in the picture library */
  search: string;
  /** it gave the address of a picture on the web, which the page may not load */
  link: boolean;
}
export interface Item { title: string; text: string; icon: string; value: string; when: string; picture?: Picture | null }
export interface Block { title: string; text: string; icon: string; items: Item[] }
/** A value that is missing is NaN. */
export interface ChartData { type: 'column' | 'bar' | 'line' | 'area' | 'pie' | 'donut'; labels: string[]; series: { name: string; values: number[] }[]; unit: string; highlight: number }
export interface AiSlide {
  /** place in the answer, from 1 */
  n: number;
  layout: Layout;
  title: string; subtitle: string; text: string; by: string; source: string; notes: string;
  items: Item[]; blocks: Block[]; answer: number; kind: string;
  picture: Picture | null; side: 'left' | 'right' | 'full'; icon: string;
  chart: ChartData | null;
  table: { head: string[]; rows: string[][] } | null;
  elements: Raw[];
  /** colour or colours behind a slide that brings its own */
  background: unknown;
  animate: 'auto' | 'click' | 'none';
  transition: string;
  /** more about the way to this slide: which side it comes from, how long that takes, and after how many seconds the next one follows */
  turn: { direction: string; ms: number; advance: number };
  /** left out of the show, unless a link leads to it */
  hidden: boolean;
}
export type Issue = { slide: number; code: 'no-content' | 'chart' | 'table' | 'picture' | 'picture-wanted' | 'icon' | 'split' | 'cut' | 'element' | 'overlap' | 'chart-value' | 'left-out' | 'quiz' | 'unknown-field' | 'example' | 'photos' | 'photos-offline' | 'long'; detail?: string };
export interface AiDeck { title: string; look: Raw; slides: AiSlide[]; issues: Issue[]; numbers: boolean; /** starts again after the last slide */ loop: boolean }

export const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
type Tell = (code: Issue['code'], detail?: string) => void;
const THAI = /[\u0e00-\u0e7f]/;

/* ---------------------------------------------------------------- fields */

/** The name of a field in lower case and without spaces, "_" and "-", so speakerNotes and "speaker_notes" are the same one. */
type Bare = Lowercase<string>;
const bare = (name: string): string => name.toLowerCase().replace(/[\s_-]+/g, '');
interface Field { name: string; value: unknown; read: boolean }
/** The fields of every object that was looked into. Those with words in them that nobody read are reported in the end. */
const SEEN = new WeakMap<Raw, Map<string, Field>>();
function fieldsOf(r: Raw): Map<string, Field> {
  const known = SEEN.get(r);
  if (known) return known;
  const all = new Map(Object.entries(r).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([name, value]) => [bare(name), { name, value, read: false }]));
  SEEN.set(r, all);
  return all;
}
/** What the first of these fields that holds something has in it. `peek` only looks, so the field still counts as not read. */
function peek(r: Raw, ...names: Bare[]): unknown { const all = fieldsOf(r), name = names.find(n => all.has(n)); return name && all.get(name)!.value; }
const has = (r: Raw, ...names: Bare[]): boolean => peek(r, ...names) !== undefined;
function field(r: Raw, ...names: Bare[]): unknown {
  const all = fieldsOf(r), name = names.find(n => all.has(n));
  if (name) all.get(name)!.read = true;
  return name && all.get(name)!.value;
}

/** Hints about looks and planning. They are no words for the slide, so nobody has to hear that they were not used. */
const HINT = /^(?:id|ref|key|tags?|lang(?:uage)?|audience|tone|mood|emphasis|priority|version|order|page|section|meta(?:data)?|footer|logo)$|layout|template|style|theme|design|visual|image|picture|photo|illustration|icon|colou?r|font|background|align|position|animat|transition|effect|duration|timing|prompt|hint|size|format|(?:type|time|minutes|seconds)$/;
/** Whether something is meant for people, unlike "left", "fadeIn" or "16:9". */
const tells = (v: unknown): boolean => (typeof v === 'string' ? !/^(?:[a-z\d#][\w#%.:-]*)?$/.test(v.trim()) : Array.isArray(v) ? v.some(tells) || v.filter(x => typeof x === 'number').length > 1 : isRaw(v) && Object.values(v).some(tells));
function unread(v: unknown, within = ''): string[] {
  if (Array.isArray(v)) return v.flatMap(x => unread(x, within));
  return [...(isRaw(v) && SEEN.get(v) || [])].flatMap(([key, f]) => (HINT.test(key) ? [] : f.read ? unread(f.value, `${f.name}.`) : tells(f.value) ? [within + f.name] : []));
}

/* ----------------------------------------------------------------- words */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…' };
const decoded = (text: string): string => text.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]{2,6}));/gi, (all, ten?: string, hex?: string, name = '') => (ten || hex ? String.fromCodePoint(ten ? Number(ten) : parseInt(hex!, 16)) : ENTITIES[name.toLowerCase()] ?? all));
/** Takes off the signs of web pages and Markdown that a slide would show as they are. Bold stays, because slides know it. */
const tidy = (text: string): string => decoded(text.replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n'))
  .replace(/^[ \t]*#{1,6}[ \t]+(?!of\b)/gm, '').replace(/`([^`\n]+)`/g, '$1').replace(/!?\[([^[\]\n]+)\]\((?:https?:|mailto:)[^\s()]*\)/g, '$1')
  .replace(/\*{3}([^*\n]+)\*{3}/g, '**$1**').replace(/(^|[^\p{L}\p{M}\p{N}*])\*(?=[^\s*])([^*\n]*[^\s*])\*(?![\p{L}\p{M}\p{N}*])/gmu, '$1$2');

/** No slide can show more words than this in one text, and measuring them would take long. */
const MAX_WORDS = 20_000;
/** Any plain value as text. Lists become lines, and of an object its name and text are taken. Drawings and files stay as they are. */
export function words(v: unknown): string {
  if (typeof v === 'string') return (/<svg[\s>]|^\s*data:/i.test(v) ? v : tidy(v).slice(0, MAX_WORDS)).trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(words).filter(Boolean).join('\n');
  return isRaw(v) ? [field(v, 'title', 'name', 'heading', 'label'), field(v, 'text', 'description', 'value')].map(words).filter(Boolean).join(': ') : '';
}
/** Several lines put into one. */
export const oneLine = (text: string): string => (text.includes('\n') ? text.split('\n').map(l => l.trim()).filter(Boolean).join(' ') : text);
const line = (v: unknown): string => oneLine(words(v).replace(/^[-–•*·▪]\s+/, ''));
const say = (r: Raw, ...names: Bare[]): string => { const v = field(r, ...names); return typeof v === 'boolean' ? '' : words(v); };
/** Everything these fields say, one below the other. */
const gather = (r: Raw, ...names: Bare[]): string => [...new Set(names.map(n => say(r, n)))].filter(Boolean).join('\n');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : isRaw(v) ? Object.entries(v).map(([title, text]) => ({ title, text })) : typeof v === 'string' ? v.split(/\n+/).filter(s => s.trim()) : []);

/* ------------------------------------------------------- points and sides */

const SHOWN: Bare[] = ['picture', 'image', 'illustration', 'photo', 'svg', 'pictures', 'images', 'photos'];
const NAMED: Bare[] = ['title', 'heading', 'name', 'label', 'term', 'head', 'header', 'event', 'question', 'topic', 'milestone', 'phase', 'stage'];
const TOLD: Bare[] = ['subtitle', 'text', 'description', 'desc', 'body', 'detail', 'details', 'content', 'explanation', 'caption', 'summary', 'info', 'answer'];
const POINTS: Bare[] = ['items', 'points', 'bullets', 'list', 'bulletpoints', 'keypoints'];

/** "Name: what it is" given as one text, with a short name in front. */
const HEADED = /^(?:\*\*)?([^:：*\n]{2,48}?)(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(\S[\s\S]*)$/;
const CURRENCY = /^[$€£¥฿₩₹]$/;
/** A figure with its unit, the way people write it: $5, 27%, 12 kg. */
const measured = (value: string, unit: string): string => (!unit || value.includes(unit) ? value : CURRENCY.test(unit) ? unit + value : `${value}${/^[%°]/.test(unit) ? '' : ' '}${unit}`);

function readItem(v: unknown): Item {
  if (!isRaw(v)) return { title: '', text: words(v).replace(/^([-–•*·▪]|\d{1,2}[.)])\s+/, ''), icon: '', value: '', when: '' };
  const under = list(field(v, ...POINTS)).map(words).filter(Boolean).map(s => `• ${s.replace(/^[-–•*]\s+/, '')}`);
  const figure = line(field(v, 'value', 'number', 'stat', 'figure', 'amount')), unit = figure && line(field(v, 'unit', 'units')), long = unit.length > 6;
  return {
    title: line(field(v, ...NAMED)), text: [long && unit, gather(v, ...TOLD), ...under].filter(Boolean).join('\n'), icon: line(field(v, 'icon')),
    value: figure && measured(line(field(v, 'prefix')) + figure + line(field(v, 'suffix')), long ? '' : unit), when: line(field(v, 'when', 'date', 'year', 'time', 'period')),
    ...(has(v, ...SHOWN) && { picture: readPicture(field(v, ...SHOWN)) }),
  };
}
const readItems = (v: unknown): Item[] => list(v).slice(0, 200).map(readItem).filter(i => i.title || i.text || i.value || i.when);
/** Texts like "Water: two litres a day" get their name as a title, when all of them are written that way. */
function headed(items: Item[]): Item[] {
  const plain = items.every(i => !i.title && !i.value && HEADED.test(i.text) && !/^https?:/i.test(i.text));
  return plain ? items.map(i => { const m = HEADED.exec(i.text)!; return { ...i, title: m[1].trim(), text: m[2].trim() }; }) : items;
}
/** Few layouts have a place for a date or a figure of its own. Everywhere else it goes in front of the words. */
function inFront(i: Item, keep?: 'when' | 'value'): Item {
  const lead = [keep === 'when' ? '' : i.when, keep === 'value' ? '' : i.value].filter(Boolean).join(' '), to = i.title || !i.text ? 'title' : 'text';
  return lead ? { ...i, when: '', value: '', ...(keep && { [keep]: i[keep] }), [to]: [lead, i[to]].filter(Boolean).join(' ') } : i;
}

function readBlock(v: unknown): Block {
  if (!isRaw(v)) return { title: '', text: '', icon: '', items: readItems(v).map(i => inFront(i)) };
  return { title: line(field(v, ...NAMED)), text: gather(v, ...TOLD), icon: line(field(v, 'icon')), items: readItems(field(v, ...POINTS)).map(i => inFront(i)) };
}
/** Fields of a slide that are the sides of a comparison. Where the name of the field says what a side is, the slide shows it. */
const SIDES: [name: Bare, en: string, th: string][] = [
  ['left', '', ''], ['middle', '', ''], ['center', '', ''], ['right', '', ''], ['before', 'Before', 'ก่อน'], ['after', 'After', 'หลัง'], ['pros', 'Pros', 'ข้อดี'], ['cons', 'Cons', 'ข้อเสีย'], ['a', '', ''], ['b', '', ''],
  ['advantages', 'Advantages', 'ข้อดี'], ['disadvantages', 'Disadvantages', 'ข้อเสีย'], ['strengths', 'Strengths', 'จุดแข็ง'], ['weaknesses', 'Weaknesses', 'จุดอ่อน'], ['opportunities', 'Opportunities', 'โอกาส'], ['threats', 'Threats', 'อุปสรรค'],
];
const sidesOf = (r: Raw): Block[] => SIDES.flatMap(([side, en, th]) => {
  const any = (...ends: string[]): unknown => field(r, ...ends.map(e => (side + e) as Bare)), b = readBlock(any('', 'items', 'points', 'column', 'content', 'text')), title = b.title || line(any('title', 'heading', 'label'));
  if (!title && !b.text && !b.items.length) return [];
  return [{ ...b, title: title || (THAI.test(b.text + b.items.map(i => i.title + i.text).join('')) ? th : en) }];
});

/* ------------------------------------------------------ charts and tables */

const CHART: Bare[] = ['chart', 'graph', 'chartdata'], TABLE: Bare[] = ['table', 'tabledata'];
/** 1,200,000 and 1 200 000 are one number, "2020 10" is not. */
const DIGITS = String.raw`\d{1,3}(?:,\d{2,3})*,\d{3}(?!\d)|\d{1,3}(?:[ \u00a0\u2009\u202f]\d{3})+(?!\d)|\d+|(?=\.\d)`;
const NUMBER = new RegExp(`([-−]?)(${DIGITS})(\\.\\d+)?`);
const SIZES: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, พัน: 1e3, หมื่น: 1e4, แสน: 1e5, ล้าน: 1e6, พันล้าน: 1e9, หมื่นล้าน: 1e10, แสนล้าน: 1e11, ล้านล้าน: 1e12 };
const AMOUNT = new RegExp(String.raw`^(?:[~≈]|about\s|ประมาณ|ราว)?\s*([-−–+]?)\s*([$€£¥฿₩₹]?)\s*([-−]?)(${DIGITS})(\.\d+)?\s*((?:ล้านล้าน|แสนล้าน|หมื่นล้าน|พันล้าน|ล้าน|แสน|หมื่น|พัน(?!ธ)|[Tt]housand|[Mm]illion|[Bb]illion|[Tt]rillion|mn|bn|tn|[kKMBT])(?![A-Za-z]))?(.*)$`);
const GAP = /^(?:[-–—.?…\s]*|n\.?\s?\/?\s?a\.?|none|null|nil|nan|unknown|no data|ไม่มี(?:ข้อมูล)?|ไม่ทราบ)$/i;
const plainNumber = (minus: boolean, digits: string, rest = ''): number => (minus ? -1 : 1) * Number((digits.replace(/\D/g, '') || '0') + rest);

export function numberOf(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (isRaw(v)) return numberOf(field(v, 'value', 'y', 'amount', 'number'));
  const m = Array.isArray(v) ? null : NUMBER.exec(words(v).slice(0, 80));
  return m ? plainNumber(!!m[1], m[2], m[3]) : 0;
}

/** A value of a chart: its number, how many times larger the word behind it makes it, its unit, and all that stands behind it. */
interface Amount { n: number; times: number; unit: string; tail: string; odd: string }
function amountOf(v: unknown): Amount {
  const none = { n: NaN, times: 1, unit: '', tail: '', odd: '' };
  if (typeof v === 'number') return { ...none, n: Number.isFinite(v) ? v : NaN };
  if (isRaw(v)) return amountOf(field(v, 'value', 'y', 'amount', 'number'));
  // Bookkeepers write a loss in brackets.
  const text = line(v).replaceAll('**', '').slice(0, 80), m = AMOUNT.exec(text.replace(/^\(([^()]*\d[^()]*)\)$/, '-$1')), after = m ? m[7].replace(/\([^()]*\)\s*$/, '').trim() : '';
  if (!m || /\d/.test(after)) return { ...none, odd: GAP.test(text) ? '' : text };
  const size = m[6] ?? '';
  return { n: plainNumber(/[-−–]/.test(m[1] + m[3]), m[4], m[5]), times: SIZES[size.toLowerCase()] ?? 1, unit: m[2] || after, tail: size + (size && /^\s/.test(m[7]) ? ' ' : '') + after, odd: '' };
}

const CHARTS: [RegExp, ChartData['type']][] = [[/donut|doughnut|ring/, 'donut'], [/pie|circle/, 'pie'], [/area/, 'area'], [/line|trend/, 'line'], [/horizontal|^bar$|hbar/, 'bar'], [/./, 'column']];
/** More than these are neither drawn nor divided. No chart that people can read comes near. */
const MOST_VALUES = 60, MOST_SERIES = 24, MOST_COLUMNS = 40;
interface Series { name: string; values: unknown[] }

/** Values as lists within a list: a series each, or a row for each label with its name in front, as in a spreadsheet. */
function fromGrid(grid: unknown[][], labels: string[], names: string[]): { labels: string[]; series: Series[] } {
  const top = grid.length > 1 && grid[0].length > 1 && grid[0].slice(1).every(x => amountOf(x).odd) ? grid[0].slice(1).map(line) : null, rows = top ? grid.slice(1) : grid;
  const front = rows.every(row => typeof row[0] === 'string' && row.slice(1).some(x => typeof x === 'number')), wide = Math.max(...rows.slice(0, 200).map(row => row.length)) - 1, name = (i: number, n: number, from = names) => from[i] || (n > 1 ? String(i + 1) : '');
  if (!front && (labels.length || names.length === rows.length)) return { labels, series: rows.map((values, i) => ({ name: name(i, rows.length), values })) };
  if (front && labels.length > 1 && wide === labels.length) return { labels, series: rows.map(row => ({ name: line(row[0]), values: row.slice(1) })) };
  return { labels: rows.map(row => line(row[0])), series: Array.from({ length: Math.min(wide, 200) }, (_, k) => ({ name: name(k, wide, top ?? names), values: rows.map(row => row[k + 1]) })) };
}

export function readChart(r: Raw, tell: Tell): ChartData | null {
  const given = field(r, ...CHART), c = isRaw(given) ? given : r, data = field(c, 'data'), inner = isRaw(data) ? data : c, raw = field(inner, 'series', 'datasets');
  let labels = list(field(inner, 'labels', 'categories', 'x')).map(line), series: Series[] = [];
  if (Array.isArray(raw) && raw.some(isRaw)) {
    series = raw.filter(isRaw).map((s, i) => ({ name: line(field(s, 'name', 'label', 'title')) || (raw.length > 1 ? String(i + 1) : ''), values: list(field(s, 'values', 'data', 'y')) }));
  } else {
    const found = field(inner, 'values', 'data', 'y') ?? raw ?? data, plain = isRaw(found) ? Object.entries(found).map(([k, v]) => [k, ...(Array.isArray(v) ? v : [v])]) : found;
    if (Array.isArray(plain) && plain.some(Array.isArray)) ({ labels, series } = fromGrid(plain.filter(Array.isArray), isRaw(found) && !Object.values(found).some(Array.isArray) ? [] : labels, Array.isArray(raw) ? raw.map(line) : []));
    else if (Array.isArray(plain)) series = [{ name: '', values: plain }];
  }
  // Each value may bring its own name along.
  if (!labels.length && series.length) labels = series[0].values.map(p => (isRaw(p) ? line(field(p, 'label', 'name', 'title', 'x', 'category')) : ''));
  const shown = series.slice(0, MOST_SERIES), long = Math.max(0, ...shown.map(s => s.values.length)), count = Math.min(MOST_VALUES, Math.max(long, labels.length));
  const amounts = shown.map(s => s.values.slice(0, MOST_VALUES).map(amountOf)), all = amounts.flat(), sure = all.filter(a => !Number.isNaN(a.n));
  if (!sure.some(a => a.n)) return null;
  const left = [...series.slice(MOST_SERIES).map(s => s.name), ...(long > MOST_VALUES ? labels.slice(MOST_VALUES) : [])];
  if (left.length) tell('left-out', left.slice(0, 6).join(', '));

  const units = [...new Set(sure.map(a => a.unit).filter(Boolean))], unit = line(field(c, 'unit', 'units', 'suffix', 'ylabel', 'yaxis', 'yaxislabel', 'yaxistitle')), [{ tail }] = sure, odd = all.map(a => a.odd).filter(Boolean);
  if (odd.length || units.length > 1) tell('chart-value', (odd.length ? odd : units).slice(0, 4).join(', '));
  // Numbers of one size, such as 2.5 ล้าน and 3 ล้าน, stay as they were written. Others are written out, or their marks would lie.
  const same = !!tail && !CURRENCY.test(units[0] ?? '') && sure.every(a => a.tail === tail) && (!unit || unit.includes(tail) || tail.includes(unit));
  const named = typeof given === 'string' ? given : line(field(c, 'type', 'charttype', 'kind') ?? field(r, 'charttype')), mark = field(c, 'highlight'), at = typeof mark === 'number' && mark >= 1 && mark <= count ? Math.round(mark) - 1 : mark === undefined ? -1 : labels.indexOf(line(mark));
  return {
    type: CHARTS.find(([re]) => re.test((named || 'column').toLowerCase()))![1], labels: Array.from({ length: count }, (_, i) => labels[i] ?? ''),
    series: shown.map((s, k) => ({ name: s.name, values: Array.from({ length: count }, (_, i) => { const a = amounts[k][i]; return !a ? NaN : same || a.times === 1 ? a.n : Number((a.n * a.times).toPrecision(12)); }) })),
    unit: same ? (unit.length > tail.length ? unit : tail) : unit || (units[0] ?? ''), highlight: amounts.some(s => Number.isFinite(s[at]?.n)) ? at : -1,
  };
}

function readTable(r: Raw, tell: Tell): AiSlide['table'] {
  const given = field(r, ...TABLE), t = isRaw(given) ? given : r;
  let head = list(field(t, 'head', 'headers', 'header', 'columns')).map(c => (isRaw(c) ? line(field(c, 'title', 'name', 'label')) : line(c)));
  const raw = (Array.isArray(given) ? given : list(field(t, 'rows', 'data', 'body'))).slice(0, 200), byName = raw.filter(isRaw).filter(row => !Array.isArray(row.cells)), names = new Map<string, string>();
  // Rows written as objects go by the names of their fields, because one may leave out what is empty or mix the order.
  for (const row of byName) for (const name of Object.keys(row)) if (!names.has(bare(name))) names.set(bare(name), name);
  const own = new Set(head.map(bare)), rest = [...names.keys()].filter(k => !own.has(k)), order = head.map(h => (names.has(bare(h)) ? bare(h) : rest.shift() ?? ''));
  if (byName.length) { order.push(...rest); head = order.map((k, i) => head[i] ?? names.get(k)!); }
  let rows = raw.map(row => (Array.isArray(row) ? row.map(words) : !isRaw(row) ? words(row).split('|').map(s => s.trim()) : Array.isArray(row.cells) ? row.cells.map(words) : order.map(k => words(field(row, k as Bare)))));
  if (!head.length && rows.length > 1) { head = rows[0]; rows = rows.slice(1); }
  const all = Math.max(head.length, ...rows.map(x => x.length)), width = Math.min(MOST_COLUMNS, all);
  if (!width || !rows.length) return null;
  if (all > width) tell('left-out', head.slice(width).slice(0, 6).join(', '));
  const even = (x: string[]) => Array.from({ length: width }, (_, i) => x[i] ?? '');
  return { head: head.length ? even(head) : [], rows: rows.map(even) };
}

const TELLS: Bare[] = ['describe', 'description', 'prompt', 'alt', 'caption', 'text'];
export function readPicture(v: unknown): Picture | null {
  if (Array.isArray(v)) return v.map(readPicture).find(Boolean) ?? null;
  const r: Raw = isRaw(v) ? v : { data: v }, given = say(r, 'svg', 'data', 'src', 'url', 'image', 'picture', 'href', 'link'), at = given.search(/<svg[\s>]/i);
  const drawn = at >= 0, file = !drawn && /^data:image\/[a-z+.-]+[;,]/i.test(given), link = !drawn && !file && /^(?:https?:|www\.|\/\/)/i.test(given);
  const search = line(field(r, 'search', 'query', 'keywords', 'keyword', 'searchterms', 'searchquery', 'find')).slice(0, 200), describe = say(r, ...TELLS) || (drawn || file || link ? '' : given) || search;
  return drawn || file || link || describe ? { svg: drawn ? given.slice(at) : '', data: file ? given : '', describe: describe.slice(0, 400), search, link } : null;
}
/** What a group holds. Whoever looks into groups asks here, so nothing in them is seen by one and missed by another. */
export const partsOf = (e: Raw): Raw[] => [e.elements, e.children].flat().filter(isRaw).slice(0, 400);
/** Groups within groups go this deep. */
export const DEEPEST = 6;
/** Everything an assistant placed itself, the parts of groups included. */
export const allElements = (elements: Raw[], depth = 0): Raw[] => elements.flatMap(e => [e, ...(depth < DEEPEST ? allElements(partsOf(e), depth + 1) : [])]);
/** The picture of something an assistant placed itself. */
export function pictureIn(e: Raw): Picture | null {
  if (!has(e, 'svg', 'data', 'picture', 'src', 'search') && !/^(?:picture|image|photo|svg)$/i.test(words(e.type))) return null;
  const inner = field(e, 'picture');
  return readPicture(isRaw(inner) ? inner : e);
}

const NAMES: Record<string, Layout> = {
  title: 'cover', titleslide: 'cover', hero: 'cover', opening: 'cover', intro: 'cover', contents: 'agenda', toc: 'agenda', outline: 'agenda', overview: 'agenda', divider: 'section', chapter: 'section',
  list: 'bullets', bullet: 'bullets', points: 'bullets', content: 'bullets', titlecontent: 'bullets', summary: 'bullets', takeaways: 'bullets', keypoints: 'bullets', paragraph: 'text', body: 'text', statement: 'quote',
  grid: 'cards', card: 'cards', features: 'cards', icons: 'cards', twocolumns: 'columns', twocolumn: 'columns', threecolumns: 'columns', column: 'columns', process: 'steps', flow: 'steps', howto: 'steps', step: 'steps',
  history: 'timeline', roadmap: 'timeline', comparison: 'compare', versus: 'compare', vs: 'compare', proscons: 'compare', beforeafter: 'compare', swot: 'diagram', stats: 'numbers', number: 'numbers', bignumber: 'numbers', statistics: 'numbers', metrics: 'numbers', kpi: 'numbers',
  graph: 'chart', data: 'chart', image: 'picture', photo: 'picture', imagetext: 'picture', picturetext: 'picture', cycle: 'diagram', pyramid: 'diagram', funnel: 'diagram', venn: 'diagram', matrix: 'diagram', question: 'quiz',
  thanks: 'end', thankyou: 'end', closing: 'end', conclusion: 'bullets', qa: 'end', custom: 'free', canvas: 'free', blank: 'free',
};

function layoutOf(name: string, r: Raw, items: Item[], first: boolean): Layout {
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  if ((LAYOUTS as readonly string[]).includes(key)) return key as Layout;
  if (Object.hasOwn(NAMES, key)) return NAMES[key];
  // No name to go by, so the fields tell.
  if (has(r, ...CHART)) return 'chart';
  if (has(r, ...TABLE, 'rows')) return 'table';
  if (has(r, 'left', 'right') || SIDES.filter(([side]) => side.length > 1 && has(r, side)).length > 1) return 'compare';
  if (has(r, 'columns')) return 'columns';
  if (has(r, 'choices', 'options')) return 'quiz';
  if (has(r, 'quote')) return 'quote';
  if (items.length && items.every(i => i.when)) return 'timeline';
  if (items.length && items.every(i => i.value)) return 'numbers';
  if (items.length > 1 && items.every(i => i.title && (i.text || i.icon))) return 'cards';
  if (items.length) return 'bullets';
  if (has(r, 'elements')) return 'free';
  if (has(r, 'picture', 'image')) return 'picture';
  return first ? 'cover' : has(r, 'text', 'body', 'content') ? 'text' : 'section';
}

const LETTERS = ['abcdefgh', 'กขคงจฉชซ'];
/** A choice named by its letter or number: "C", "(ค)", "3.", "C) Jupiter", "Option 3", "ข้อ ค". */
const CHOICE = /^(?:(?:option|choice|answer|no\.?|ข้อ(?:ที่)?|ตัวเลือก(?:ที่)?)\s*)?[(]?([a-hกขคงจฉชซ]|\d{1,2})(?:$|[.):]+(?:\s|$))/;
const LABEL = /^[(]?(?:[a-hกขคงจฉชซ]|\d{1,2})(?:[.:]\s|\)\s*)\s*/;
/** Which choice is right, counted from 0, or -1 when that is not clear. */
function answerOf(r: Raw, choices: unknown, items: Item[]): number {
  const inside = (i: number): number => (Number.isInteger(i) && i >= 0 && i < items.length ? i : -1), key = (i: Item): string => `${i.title}\n${i.text}`;
  const right = list(choices).filter(isRaw).filter(v => field(v, 'correct', 'iscorrect', 'right', 'answer') === true).map(v => key(inFront(readItem(v))));
  const index = field(r, 'answerindex', 'correctindex', 'correctanswerindex', 'correctoptionindex'), given = field(r, 'answer', 'correct', 'correctanswer', 'correctoption', 'correctchoice', 'solution');
  // Programmers count from 0, and then they call it an index.
  if (typeof index === 'number') return inside(index);
  if (given === undefined) return right.length === 1 ? items.findIndex(i => key(i) === right[0]) : -1;
  if (typeof given === 'number' && inside(given - 1) >= 0) return given - 1;
  const plain = (text: string): string => text.slice(0, 300).replaceAll('**', '').toLowerCase().replace(/[.!]?\s*$/, ''), said = plain(line(given));
  const same = (of: (text: string) => string): number => (of(said) ? items.findIndex(i => [i.text, i.title].some(t => of(plain(t)) === of(said))) : -1);
  const whole = same(t => t), bareText = whole < 0 ? same(t => t.replace(LABEL, '')) : whole, [, mark = ''] = CHOICE.exec(said) ?? [];
  if (bareText >= 0 || !mark || typeof given === 'number') return bareText;
  return inside(/\d/.test(mark) ? Number(mark) - 1 : Math.max(...LETTERS.map(l => l.indexOf(mark))));
}

const SLIDE_LISTS: Bare[] = [...POINTS, 'cards', 'steps', 'events', 'stats', 'numbers', 'choices', 'options', 'takeaways', 'keytakeaways', 'milestones', 'phases', 'stages', 'statistics', 'metrics', 'features', 'facts', 'topics', 'agenda', 'timeline'];
const SLIDE_TEXTS: Bare[] = ['text', 'description', 'paragraph', 'paragraphs', 'statement', 'explain', 'explanation', 'takeaway', 'conclusion', 'callout', 'keymessage', 'message', 'summary', 'verdict', 'insight', 'caption'];
/** Some answers pack what a slide holds into one field, as in "content": { "text": …, "items": … }. */
const PACKS: Bare[] = ['content', 'body', 'diagram', 'quiz', 'comparison', 'compare'];
function unpacked(r: Raw): Raw {
  for (const pack of PACKS.map(p => fieldsOf(r).get(p))) {
    if (!pack || !isRaw(pack.value)) continue;
    const { [pack.name]: _, ...rest } = r;
    r = { ...Object.fromEntries(Object.entries(pack.value).map(([k, v]) => [Object.hasOwn(rest, k) ? `${pack.name}.${k}` : k, v])), ...rest };
  }
  return r;
}

/** The change to this slide: a name, or an object with its settings. */
function turned(r: Raw): Pick<AiSlide, 'transition' | 'turn'> {
  const v = field(r, 'transition'), own = isRaw(v) ? v : {}, advance = field(r, 'advance', 'autoadvance');
  return { transition: line(isRaw(v) ? field(own, 'type', 'name', 'effect') : v), turn: { direction: line(field(own, 'direction', 'from')).toLowerCase(), ms: numberOf(field(own, 'ms', 'duration')), advance: advance === undefined ? NaN : numberOf(advance) } };
}

function readSlide(given: Raw, n: number, issues: Issue[]): AiSlide {
  const r = unpacked(given), tell: Tell = (code, detail) => { issues.push({ slide: n, code, ...(detail && { detail }) }); };
  const name = line(field(r, 'layout', 'type', 'template', 'kind')), lists = has(r, ...SLIDE_LISTS), spread = !lists && Array.isArray(peek(r, 'content', 'body')), listed = spread ? field(r, 'content', 'body') : field(r, ...SLIDE_LISTS);
  let items = readItems(listed);
  const layout = layoutOf(name, r, items, n === 1);
  if (!['bullets', 'agenda', 'quiz', 'end'].includes(layout)) items = headed(items);
  items = items.map(i => (layout === 'timeline' ? inFront(i, i.when ? 'when' : 'value') : layout === 'numbers' ? inFront(i, i.value ? 'value' : 'when') : layout === 'steps' && !i.icon && i.when.length < 4 ? i : inFront(i)));
  const sides = layout === 'columns' || layout === 'compare';
  let blocks = sides ? list(field(r, 'columns', 'sides', 'blocks')).map(readBlock) : [];
  if (sides && !blocks.length) blocks = sidesOf(r);
  if (sides && !blocks.length) { blocks = items.map(i => ({ title: i.title, icon: i.icon, items: [], text: i.text })); items = []; }
  if (layout === 'diagram' && !items.length) items = sidesOf(r).map(b => ({ title: b.title, icon: b.icon, value: '', when: '', text: [b.text, ...b.items.map(i => `• ${[i.title, i.text].filter(Boolean).join(': ')}`)].filter(Boolean).join('\n') }));
  const chart = layout === 'chart' || has(r, ...CHART) ? readChart(r, tell) : null, table = layout === 'table' || has(r, ...TABLE) ? readTable(r, tell) : null;
  if (!chart && (layout === 'chart' || has(r, ...CHART))) tell('chart');
  if (!table && (layout === 'table' || has(r, ...TABLE))) tell('table');
  const asked = layout === 'quiz' && items.length > 0, answer = asked ? answerOf(r, listed, items) : -1;
  if (asked && answer < 0) tell('quiz', line(peek(r, 'answer', 'correct', 'correctanswer')));
  const side = line(field(r, 'side', 'position', 'imageposition')).toLowerCase(), animate = field(r, 'animate', 'animation', 'build');
  // Beside a quotation, any other text is what somebody else says about it.
  const quoted = layout === 'quote' ? say(r, 'quote') : '', quotation = peek(r, 'quote'), told = gather(r, ...SLIDE_TEXTS, ...(quoted ? [] : ['quote'] as const), ...(spread ? [] : ['content', 'body'] as const), ...(asked ? [] : ['answer'] as const));
  if (quoted && told) items.push({ title: '', text: told, icon: '', value: '', when: '' });
  const caption = [peek(r, ...CHART), peek(r, ...TABLE)].map(x => (isRaw(x) ? say(x, 'title', 'caption') : '')).find(Boolean) ?? '', title = say(r, 'title', 'heading', 'question', 'headline', 'header') || caption;
  const signed = ['cover', 'section', 'end', 'quote'].includes(layout);
  const slide: AiSlide = {
    n, layout: (layout === 'chart' && !chart) || (layout === 'table' && !table) ? (items.length ? 'bullets' : 'text') : layout,
    title, subtitle: [gather(r, 'subtitle', 'subheading', 'tagline', 'intro'), caption !== title && caption].filter(Boolean).join('\n'), text: quoted || told,
    by: signed ? [gather(r, 'by', 'author', 'attribution', 'presenter', 'speaker', 'role', 'date', 'contact', 'email', 'phone', 'website', 'footer', 'meta'), isRaw(quotation) && say(quotation, 'by', 'author', 'attribution')].filter(Boolean).join('\n') : '',
    source: line(field(r, 'source', 'sources', 'reference', 'citation')).slice(0, 300), notes: gather(r, 'notes', 'speakernotes', 'script', 'note', 'speakernote', 'narration'), items, blocks, answer,
    kind: line(field(r, 'kind', 'diagram', 'shape', 'diagramtype')).toLowerCase() || (layout === 'diagram' && line(field(r, 'type')).toLowerCase()) || name.toLowerCase(), picture: readPicture(field(r, ...SHOWN)),
    side: /full|back/.test(side) ? 'full' : /left/.test(side) ? 'left' : 'right', icon: line(field(r, 'icon')), chart, table,
    elements: list(field(r, 'elements', 'extra', 'objects')).filter(isRaw).slice(0, 400), background: field(r, 'background', 'backgroundcolor', 'bg'),
    animate: animate === false || /none|off|no/i.test(line(animate)) ? 'none' : /click|step/i.test(line(animate)) ? 'click' : 'auto', ...turned(r), hidden: field(r, 'hidden') === true,
  };
  const lost = [...new Set(unread(r))];
  if (lost.length) tell('unknown-field', lost.slice(0, 6).join(', '));
  if (!slide.title && !slide.text && !items.length && !blocks.length && !chart && !table && !slide.elements.length && !slide.picture) tell('no-content');
  return slide;
}

/**
 * Every part of an answer starts like this, so a part that broke off in the middle cannot swallow the one after it. A block of
 * code that begins with a whole slide, or with other fields before "slides", is a part as well.
 */
const PART = /(?=\{\s*["\u201c\u201d](?:format|slides)["\u201c\u201d]\s*:)|(?=```[\w-]*\s*(?:\[\s*)?\{\s*(?:["\u201c\u201d]layout["\u201c\u201d]|[^{}[\]]*["\u201c\u201d]slides["\u201c\u201d])\s*:)/;

/** The object with the slides in it. Assistants like to put it into others: { "presentation": { "slides": … } }. */
function deckIn(v: Raw, depth = 0): { deck: Raw; slides: unknown } | undefined {
  const slides = peek(v, 'slides', 'pages') ?? (has(v, 'layout') ? undefined : peek(v, 'sections'));
  if (typeof slides === 'object') return { deck: v, slides };
  return depth > 2 || has(v, 'layout') ? undefined : Object.values(v).filter(isRaw).map(x => deckIn(x, depth + 1)).find(Boolean);
}
/** The slides in a list, which may be divided into sections, go by names, or lie in an object each. */
function slidesIn(v: unknown): Raw[] {
  const all = Array.isArray(v) ? v.flat() : isRaw(v) ? (has(v, 'layout', 'title') ? [v] : Object.values(v)) : [];
  return all.filter(isRaw).flatMap(r => {
    const one = fieldsOf(r).get('slide'), own = peek(r, 'slides', 'pages');
    if (one && isRaw(one.value)) { const { [one.name]: _, ...rest } = r; return [{ ...rest, ...one.value }]; }
    if (typeof own !== 'object') return [r];
    const slides = slidesIn(own), title = say(r, 'title', 'name', 'heading', 'section');
    return title && slides.length && !['cover', 'section'].includes(line(slides[0].layout)) ? [{ layout: 'section', title, subtitle: field(r, 'subtitle', 'description') }, ...slides] : slides;
  });
}
const isSlide = (v: Raw): boolean => has(v, 'layout') || (has(v, 'title', 'heading') && has(v, ...SLIDE_LISTS, ...SLIDE_TEXTS, 'content', 'body', 'chart', 'table', 'columns', 'left', 'quote', 'elements', 'picture'));

/** Adds the fields of one object to another. A copy for every object would take time that grows with the square of their number. */
const merge = (to: Raw, from: Raw): void => { for (const [key, value] of Object.entries(from)) if (key !== '__proto__') to[key] = value; };

function readParts(text: string): AiDeck | null {
  const issues: Issue[] = [], titleOf = (r: Raw | undefined): string => (r ? words(peek(r, 'title', 'heading', 'question', 'headline')) : '');
  let head: Raw = {}, slides: Raw[] = [], cut = false, whole = false;
  const example = (r: Raw): void => { issues.push({ slide: 0, code: 'example', ...(titleOf(r) && { detail: titleOf(r) }) }); };
  for (const piece of text.split(PART).slice(0, 200)) {
    const listed: Raw[] = [], single: Raw[] = [], { values, cut: open } = readLoose(piece);
    const top: Raw = {};
    for (const v of values) {
      const found = isSlide(v) && !has(v, 'slides', 'pages') ? undefined : deckIn(v);
      if (found) { listed.push(...slidesIn(found.slides)); merge(top, v); merge(top, found.deck); }
      else if (isSlide(v)) single.push(v);
      else if (has(v, 'style', 'theme', 'title')) merge(top, v);
    }
    // Beside a whole list of slides, a slide that stands alone is an example of how to write one. Several together go on with the list.
    if ((listed.length || whole) && single.length === 1) example(single.pop()!);
    if (listed.length && slides.length === 1 && !cut && !whole) example(slides.pop()!);
    const found = [...listed, ...single];
    if (!found.length) { head = { ...top, ...head }; continue; }
    if (slides.length && (listed.length || found.length > 1) && titleOf(found[0]) && titleOf(found[0]) === titleOf(slides[0])) { slides = []; head = {}; }
    // The slide that broke off comes again, whole, at the start of the next part.
    else if (cut && titleOf(slides.at(-1)) === titleOf(found[0])) slides.pop();
    slides.push(...found);
    head = { ...top, ...head };
    cut = open;
    whole ||= listed.length > 0 && !open;
  }
  const read = slides.slice(0, 200).map((r, i) => readSlide(r, i + 1, issues)).filter(s => !issues.some(i => i.code === 'no-content' && i.slide === s.n));
  if (!read.length) return null;
  if (cut) issues.push({ slide: slides.length, code: 'cut' });
  const style = field(head, 'style', 'theme', 'look'), colors = field(head, 'colors'), fonts = field(head, 'fonts');
  return {
    title: (line(field(head, 'title', 'name')) || read[0].title).replaceAll('**', ''), slides: read, issues, numbers: field(head, 'slidenumbers') === true, loop: field(head, 'loop') === true,
    look: isRaw(style) ? { ...style, colors: style.colors ?? colors, fonts: style.fonts ?? fonts } : { style, colors, fonts },
  };
}

/**
 * Reads an answer, or several pasted one after the other: long decks come in parts. A part that starts over with the same
 * first slide is a new version and replaces what came before. Null when there are no slides in it.
 */
export function readAnswer(text: string): AiDeck | null {
  // The file may come as a text inside something else, with a stroke before each quotation mark or &quot; in its place.
  for (let i = 0; i < 4; i++) {
    const deck = readParts(text), inner = text.includes('\\"') ? unescaped(text) : decoded(text);
    if (deck || inner === text) return deck;
    text = inner;
  }
  return null;
}
