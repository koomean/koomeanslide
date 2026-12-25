import { readLoose } from './loose';

/* Turns what an assistant wrote into slides with known fields. Names that are only nearly right are understood as well. */

export const LAYOUTS = [
  'cover', 'agenda', 'section', 'bullets', 'text', 'cards', 'columns', 'steps', 'timeline', 'compare', 'numbers', 'chart', 'table', 'quote', 'picture', 'diagram', 'quiz', 'end', 'free',
] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Raw = Record<string, unknown>;
export interface Picture { svg: string; data: string; describe: string }
export interface Item { title: string; text: string; icon: string; value: string; when: string }
export interface Block { title: string; text: string; icon: string; items: Item[] }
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
}
export type Issue = { slide: number; code: 'no-content' | 'chart' | 'table' | 'picture' | 'picture-wanted' | 'icon' | 'split' | 'cut' | 'element' | 'overlap'; detail?: string };
export interface AiDeck { title: string; look: Raw; slides: AiSlide[]; issues: Issue[]; numbers: boolean }

const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const field = (r: Raw, ...names: string[]): unknown => { for (const n of names) if (r[n] !== undefined && r[n] !== null && r[n] !== '') return r[n]; return undefined; };

/** Any plain value as text. Lists become lines. Marks that chat answers put before a line are taken off. */
export function words(v: unknown): string {
  if (typeof v === 'string') return v.replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n').trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(x => (isRaw(x) ? words(field(x, 'text', 'title', 'name', 'value')) : words(x))).filter(Boolean).join('\n');
  return '';
}
const line = (v: unknown): string => words(v).replace(/^(#{1,6}|[-–•*·▪])\s+/, '').replace(/\s*\n\s*/g, ' ');
const say = (r: Raw, ...names: string[]): string => words(field(r, ...names));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : isRaw(v) ? Object.entries(v).map(([title, text]) => ({ title, text })) : typeof v === 'string' ? v.split(/\n+/).filter(s => s.trim()) : []);

/** "Name: what it is" given as one text, with a short name in front. */
const HEADED = /^(?:\*\*)?([^:：*\n]{2,48}?)(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(\S[\s\S]*)$/;

function readItem(v: unknown): Item {
  if (!isRaw(v)) return { title: '', text: words(v).replace(/^([-–•*·▪]|\d{1,2}[.)])\s+/, ''), icon: '', value: '', when: '' };
  const under = list(field(v, 'items', 'points', 'bullets')).map(x => (isRaw(x) ? words(field(x, 'text', 'title')) : words(x))).filter(Boolean).map(s => `• ${s.replace(/^[-–•*]\s+/, '')}`);
  return {
    title: line(field(v, 'title', 'heading', 'name', 'label', 'term', 'head')), text: [say(v, 'text', 'description', 'desc', 'body', 'detail', 'details', 'content', 'explanation'), ...under].filter(Boolean).join('\n'),
    icon: line(field(v, 'icon')), value: line(field(v, 'value', 'number', 'stat', 'figure', 'amount')), when: line(field(v, 'when', 'date', 'year', 'time', 'period')),
  };
}
const readItems = (v: unknown): Item[] => list(v).slice(0, 200).map(readItem).filter(i => i.title || i.text || i.value || i.when);
/** Texts like "Water: two litres a day" get their name as a title, when all of them are written that way. */
function headed(items: Item[]): Item[] {
  const plain = items.every(i => !i.title && !i.value && HEADED.test(i.text) && !/^https?:/i.test(i.text));
  return plain ? items.map(i => { const m = HEADED.exec(i.text)!; return { ...i, title: m[1].trim(), text: m[2].trim() }; }) : items;
}
function readBlock(v: unknown, title = ''): Block {
  if (!isRaw(v)) return { title, text: '', icon: '', items: readItems(v) };
  const items = field(v, 'items', 'points', 'bullets', 'list');
  return { title: line(field(v, 'title', 'heading', 'name', 'label')) || title, text: say(v, 'text', 'description', 'body', 'content'), icon: line(field(v, 'icon')), items: readItems(items) };
}

export function numberOf(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (isRaw(v)) return numberOf(field(v, 'value', 'y', 'amount', 'number'));
  const m = /[-−]?\d[\d,\s]*(?:\.\d+)?/.exec(words(v));
  return m ? Number(m[0].replace('−', '-').replace(/[,\s]/g, '')) : 0;
}

const CHARTS: [RegExp, ChartData['type']][] = [[/donut|doughnut|ring/, 'donut'], [/pie|circle/, 'pie'], [/area/, 'area'], [/line|trend/, 'line'], [/horizontal|^bar$|hbar/, 'bar'], [/./, 'column']];
function readChart(r: Raw): ChartData | null {
  const given = field(r, 'chart', 'graph'), c = isRaw(given) ? given : r, inner = isRaw(c.data) ? c.data : c;
  let labels = list(field(inner, 'labels', 'categories', 'x')).map(line), series: ChartData['series'] = [];
  const raw = field(inner, 'series', 'datasets');
  if (Array.isArray(raw) && raw.some(isRaw)) {
    series = raw.filter(isRaw).slice(0, 6).map((s, i) => ({ name: line(field(s, 'name', 'label', 'title')) || (raw.length > 1 ? String(i + 1) : ''), values: list(field(s, 'values', 'data', 'y')).slice(0, 60).map(numberOf) }));
  } else {
    const plain = field(inner, 'values', 'data', 'y') ?? raw ?? c.data;
    if (Array.isArray(plain)) {
      // Either plain numbers, or one object for each bar with its name inside.
      if (!labels.length) labels = plain.map(p => (isRaw(p) ? line(field(p, 'label', 'name', 'title', 'x', 'category')) : ''));
      series = [{ name: '', values: plain.slice(0, 60).map(numberOf) }];
    } else if (isRaw(plain)) { labels = Object.keys(plain); series = [{ name: '', values: Object.values(plain).slice(0, 60).map(numberOf) }]; }
  }
  const count = Math.min(60, Math.max(0, ...series.map(s => s.values.length)));
  if (!count || !series.some(s => s.values.some(v => v))) return null;
  const named = typeof given === 'string' ? given : line(field(c, 'type', 'chartType', 'kind')), mark = field(c, 'highlight');
  const highlight = typeof mark === 'number' ? mark - 1 : labels.indexOf(line(mark));
  return {
    type: CHARTS.find(([re]) => re.test((named || 'column').toLowerCase()))![1], labels: Array.from({ length: count }, (_, i) => labels[i] ?? ''),
    series: series.map(s => ({ ...s, values: Array.from({ length: count }, (_, i) => s.values[i] ?? 0) })), unit: line(field(c, 'unit', 'suffix')), highlight,
  };
}

function readTable(r: Raw): AiSlide['table'] {
  const given = field(r, 'table'), t = isRaw(given) ? given : r;
  let head = list(field(t, 'head', 'headers', 'header', 'columns')).map(c => (isRaw(c) ? line(field(c, 'title', 'name', 'label')) : line(c)));
  const raw = Array.isArray(given) ? given : list(field(t, 'rows', 'data', 'body'));
  let rows = raw.slice(0, 200).map(row => (Array.isArray(row) ? row.map(words) : isRaw(row) ? (Array.isArray(row.cells) ? row.cells.map(words) : Object.values(row).map(words)) : words(row).split('|').map(s => s.trim())));
  if (!head.length && isRaw(raw[0]) && !Array.isArray(raw[0].cells)) head = Object.keys(raw[0]);
  if (!head.length && rows.length > 1) { head = rows[0]; rows = rows.slice(1); }
  const width = Math.min(8, Math.max(head.length, ...rows.map(x => x.length)));
  if (!width || !rows.length) return null;
  const even = (x: string[]) => Array.from({ length: width }, (_, i) => x[i] ?? '');
  return { head: head.length ? even(head) : [], rows: rows.map(even) };
}

export function readPicture(v: unknown): Picture | null {
  const pack = (text: string): Picture => (/<svg[\s>]/i.test(text) ? { svg: text.slice(text.search(/<svg[\s>]/i)), data: '', describe: '' }
    : /^data:image\/[a-z+.-]+[;,]/i.test(text) ? { svg: '', data: text, describe: '' } : { svg: '', data: '', describe: /^https?:/i.test(text) ? '' : text });
  if (typeof v === 'string' && v.trim()) return pack(v.trim());
  if (!isRaw(v)) return null;
  const made = pack(say(v, 'svg', 'data', 'src', 'url', 'image') || say(v, 'describe', 'description', 'prompt', 'alt', 'caption', 'text'));
  return { ...made, describe: say(v, 'describe', 'description', 'prompt', 'alt', 'caption', 'text') || made.describe };
}

const NAMES: Record<string, Layout> = {
  title: 'cover', titleslide: 'cover', hero: 'cover', opening: 'cover', intro: 'cover', contents: 'agenda', toc: 'agenda', outline: 'agenda', overview: 'agenda', divider: 'section', chapter: 'section',
  list: 'bullets', bullet: 'bullets', points: 'bullets', content: 'bullets', titlecontent: 'bullets', summary: 'bullets', takeaways: 'bullets', keypoints: 'bullets', paragraph: 'text', body: 'text', statement: 'quote',
  grid: 'cards', card: 'cards', features: 'cards', icons: 'cards', twocolumns: 'columns', twocolumn: 'columns', threecolumns: 'columns', column: 'columns', process: 'steps', flow: 'steps', howto: 'steps', step: 'steps',
  history: 'timeline', roadmap: 'timeline', comparison: 'compare', versus: 'compare', vs: 'compare', proscons: 'compare', beforeafter: 'compare', stats: 'numbers', number: 'numbers', bignumber: 'numbers', statistics: 'numbers', metrics: 'numbers', kpi: 'numbers',
  graph: 'chart', data: 'chart', image: 'picture', photo: 'picture', imagetext: 'picture', picturetext: 'picture', cycle: 'diagram', pyramid: 'diagram', funnel: 'diagram', venn: 'diagram', matrix: 'diagram', question: 'quiz',
  thanks: 'end', thankyou: 'end', closing: 'end', conclusion: 'bullets', qa: 'end', custom: 'free', canvas: 'free', blank: 'free',
};

function layoutOf(name: string, r: Raw, items: Item[], first: boolean): Layout {
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  if ((LAYOUTS as readonly string[]).includes(key)) return key as Layout;
  if (Object.hasOwn(NAMES, key)) return NAMES[key];
  // No name to go by, so the fields tell.
  if (r.chart) return 'chart';
  if (r.table || r.rows) return 'table';
  if (r.left || r.right) return 'compare';
  if (r.columns) return 'columns';
  if (r.choices || r.options) return 'quiz';
  if (r.quote) return 'quote';
  if (items.length && items.every(i => i.when)) return 'timeline';
  if (items.length && items.every(i => i.value)) return 'numbers';
  if (items.length > 1 && items.every(i => i.title && (i.text || i.icon))) return 'cards';
  if (items.length) return 'bullets';
  if (r.elements) return 'free';
  if (r.picture || r.image) return 'picture';
  return first ? 'cover' : r.text || r.body || r.content ? 'text' : 'section';
}

function answerOf(v: unknown, items: Item[]): number {
  if (typeof v === 'number') return v - 1;
  const text = line(v), letter = /^[(]?([a-hก-ช])[).]?$/i.exec(text);
  if (/^\d+$/.test(text)) return Number(text) - 1;
  const same = items.findIndex(i => [i.text, i.title].includes(text));
  return same >= 0 || !letter ? same : 'กขคงจฉชซ'.includes(letter[1]) ? 'กขคงจฉชซ'.indexOf(letter[1]) : letter[1].toLowerCase().charCodeAt(0) - 97;
}

function readSlide(r: Raw, n: number, issues: Issue[]): AiSlide {
  const name = line(field(r, 'layout', 'type', 'template', 'kind')), plain = field(r, 'items', 'points', 'bullets', 'cards', 'steps', 'events', 'stats', 'numbers', 'choices', 'options', 'list', 'takeaways');
  const content = field(r, 'content', 'body');
  let items = readItems(plain ?? (Array.isArray(content) ? content : undefined));
  const layout = layoutOf(name, r, items, n === 1);
  if (!['bullets', 'agenda', 'quiz', 'end'].includes(layout)) items = headed(items);
  let blocks = layout === 'columns' || layout === 'compare' ? list(field(r, 'columns', 'sides')).map(v => readBlock(v)) : [];
  if (layout === 'compare' && !blocks.length) blocks = [readBlock(field(r, 'left', 'before', 'pros', 'a'), ''), readBlock(field(r, 'right', 'after', 'cons', 'b'), '')].filter(b => b.title || b.text || b.items.length);
  if ((layout === 'columns' || layout === 'compare') && !blocks.length) { blocks = items.map(i => ({ title: i.title, icon: i.icon, items: [], text: i.text })); items = []; }
  const chart = layout === 'chart' || r.chart ? readChart(r) : null, table = layout === 'table' || r.table ? readTable(r) : null;
  if (layout === 'chart' && !chart) issues.push({ slide: n, code: 'chart' });
  if (layout === 'table' && !table) issues.push({ slide: n, code: 'table' });
  const side = line(field(r, 'side', 'position', 'imagePosition')).toLowerCase(), animate = field(r, 'animate', 'animation', 'build');
  const text = say(r, 'text', 'description', 'paragraph', 'quote', 'statement', 'explain', 'explanation', 'takeaway') || (Array.isArray(content) ? '' : words(content));
  const slide: AiSlide = {
    n, layout: layout === 'chart' && !chart ? (items.length ? 'bullets' : 'text') : layout === 'table' && !table ? (items.length ? 'bullets' : 'text') : layout,
    title: say(r, 'title', 'heading', 'question', 'headline'), subtitle: say(r, 'subtitle', 'subheading', 'tagline', 'intro'), text,
    by: say(r, 'by', 'author', 'attribution', 'presenter', 'footer', 'meta', 'contact'), source: line(field(r, 'source', 'sources', 'reference', 'citation')).slice(0, 300),
    notes: say(r, 'notes', 'speakerNotes', 'speaker_notes', 'script'), items, blocks, answer: layout === 'quiz' ? answerOf(field(r, 'answer', 'correct', 'correctAnswer'), items) : -1,
    kind: line(field(r, 'kind', 'diagram', 'shape')).toLowerCase() || name.toLowerCase(), picture: readPicture(field(r, 'picture', 'image', 'illustration', 'photo', 'svg')),
    side: /full|back/.test(side) ? 'full' : /left/.test(side) ? 'left' : 'right', icon: line(field(r, 'icon')), chart, table,
    elements: list(field(r, 'elements', 'extra', 'objects')).filter(isRaw).slice(0, 400), background: field(r, 'background', 'backgroundColor', 'bg'),
    animate: animate === false || /none|off|no/i.test(line(animate)) ? 'none' : /click|step/i.test(line(animate)) ? 'click' : 'auto', transition: line(field(r, 'transition')),
  };
  if (!slide.title && !slide.text && !items.length && !blocks.length && !chart && !table && !slide.elements.length && !slide.picture) issues.push({ slide: n, code: 'no-content' });
  return slide;
}

/** Every part of an answer starts like this, so a part that broke off in the middle cannot swallow the one after it. */
const PART = /(?=\{\s*["\u201c\u201d](?:format|slides)["\u201c\u201d]\s*:)/;

/**
 * Reads an answer, or several pasted one after the other: long decks come in parts. A part that starts over with the same
 * first slide is a new version and replaces what came before. Null when there are no slides in it.
 */
export function readAnswer(text: string): AiDeck | null {
  const issues: Issue[] = [], titleOf = (r: Raw | undefined): string => (r ? say(r, 'title', 'heading', 'question', 'headline') : '');
  let head: Raw = {}, slides: Raw[] = [], cut = false;
  for (const piece of text.split(PART).slice(0, 200)) {
    const found: Raw[] = [], { values, cut: open } = readLoose(piece);
    let top: Raw = {};
    for (const v of values) {
      const inner = field(v, 'deck', 'presentation'), whole = isRaw(inner) ? { ...v, ...inner } : v, own = field(whole, 'slides', 'pages');
      if (Array.isArray(own)) { found.push(...own.filter(isRaw)); top = { ...top, ...whole }; }
      else if (v.layout || (v.title && (v.items || v.text))) found.push(v);
      else if (v.style || v.theme || v.title) top = { ...top, ...v };
    }
    if (!found.length) { head = { ...top, ...head }; continue; }
    if (slides.length && titleOf(found[0]) && titleOf(found[0]) === titleOf(slides[0])) { slides = []; head = {}; }
    // The slide that broke off comes again, whole, at the start of the next part.
    else if (cut && titleOf(slides.at(-1)) === titleOf(found[0])) slides.pop();
    slides.push(...found);
    head = { ...top, ...head };
    cut = open;
  }
  const read = slides.slice(0, 200).map((r, i) => readSlide(r, i + 1, issues)).filter(s => !issues.some(i => i.code === 'no-content' && i.slide === s.n));
  if (!read.length) return null;
  if (cut) issues.push({ slide: slides.length, code: 'cut' });
  const style = field(head, 'style', 'theme', 'look');
  return {
    title: line(field(head, 'title', 'name')) || read[0].title.replace(/\s*\n\s*/g, ' '), slides: read, issues, numbers: head.slideNumbers === true,
    look: isRaw(style) ? { ...style, colors: style.colors ?? head.colors, fonts: style.fonts ?? head.fonts } : { style, colors: head.colors, fonts: head.fonts },
  };
}
