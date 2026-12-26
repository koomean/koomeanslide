import { cssRules, openCss, plainCss, sheetOf, type PlainCss } from './css';
import { dataBytes, rasterSize } from './raster';

/* What a picture asks of the browser when it is drawn. References multiply: six patterns that each use the next one ten
   times are a million shapes in a file of 1 KB. The unit is one plain shape, about ten millionths of a second. The weights
   below come from timing Chrome and Safari. */

/** A mask, pattern or filter is painted on a layer of its own first; so is a group that is see-through as a whole. */
const LAYER = 100, GROUP_LAYER = 40, FILTER_STEP = 15;
/** Dashes that cost as much as one shape, and the most a browser draws along one line. */
const DASHES = 150, MAX_DASHES = 40_000_000;
const MAX_COST = 400_000, MAX_LINKS = 2_000_000;
/** A drawing that really has this many parts may take its time. */
const FAIR = 4;
/** Browsers leave out what refers to itself, each in its own place, so with a circle the count is only a guess. One guess for a whole group is not good enough. */
const MAX_LINKS_IN_CIRCLES = 24;

/** Drawn only where something refers to them, or never. */
const ASIDE = new Set(['defs', 'symbol', 'pattern', 'mask', 'clippath', 'marker', 'filter', 'lineargradient', 'radialgradient', 'style', 'title', 'desc', 'metadata']);
/** What can be reached through url(#id) and has contents to draw. */
const PAINTED: Record<string, number> = { pattern: LAYER, mask: LAYER, filter: LAYER, clippath: 5, marker: 0 };

const nameOf = (el: Element): string => el.localName.toLowerCase();
/** An address as browsers read it, without what they drop from it. */
const tidy = (address: string): string => address.replace(/[\t\n\r]+/g, '').replace(/^[\0- ]+/, '').replace(/([^\0- ])[\0- ]+$/, '$1');
/** The new and the old spelling. Which one counts depends on the browser. */
const hrefsOf = (el: Element): string[] => [el.getAttribute('href'), el.getAttributeNS('http://www.w3.org/1999/xlink', 'href')].flatMap(h => (h ? [tidy(h)] : []));
const words = (text: string | null): string[] => (text ?? '').split(/[ \t\n\r\f]+/).filter(Boolean);
/** A marker at the start or the end of a line is drawn once, any other one at every corner. */
interface Ref { id: string; once: boolean }
const refsIn = (text: string, urls: string[]): Ref[] => [...text.matchAll(/(marker-(?:start|end)\s*:\s*)?url\((\d+)\)/gi)]
  .flatMap(m => { const url = tidy(urls[+m[2]]); return url.startsWith('#') ? [{ id: url.slice(1), once: !!m[1] }] : []; });
const SEE_THROUGH = /(?:^|[;\s])(?:opacity|mix-blend-mode|isolation)\s*:/i;
const count = (text: string | null, pattern: RegExp): number => text?.match(pattern)?.length ?? 0;

/** About how many corners a line has. */
const corners = (el: Element): number => cornersOf(el.getAttribute('d') ?? el.getAttribute('points') ?? '');
function cornersOf(d: string): number {
  const numbers = count(d, /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi);
  return 1 + Math.max(count(d, /[a-df-z]/gi), /[hv]/i.test(d) ? numbers : numbers / 2);
}

const NUMBER = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
const largestIn = (text: string): number => { let most = 0; for (const [n] of text.matchAll(NUMBER)) most = Math.max(most, Number(n)); return most; };
const SHAPED = ['d', 'points', 'x', 'y', 'width', 'height', 'r', 'rx', 'ry', 'cx', 'cy', 'x1', 'y1', 'x2', 'y2'];
const SHAPED_IN_CSS = /(?:^|[;{\s])(?:width|height|r|rx|ry|cx|cy|x|y|d)\s*:([^;}]*)/gi;
/** The largest number in what describes a shape. No part of a line is longer than twice that. */
const farthest = (el: Element, size: number): number => Math.max(...SHAPED.map(name => { const v = el.getAttribute(name); return v === null ? 0 : v.includes('%') ? Math.max(size, largestIn(v)) : largestIn(v); }));
/** How long one round of a dash pattern is; the shortest one when there are several. Undefined for a solid line. */
function dashIn(patterns: string[]): number | undefined {
  const rounds = patterns.flatMap(p => (p.includes('(') ? [0.01] : [[...p.matchAll(NUMBER)].reduce((sum, [n]) => sum + Number(n), 0)])).filter(n => n > 0);
  return rounds.length ? Math.min(...rounds) : undefined;
}
const dashesOf = (css: string): string[] => [...css.matchAll(/stroke-dasharray\s*:\s*([^;}]*)/gi)].map(m => m[1]);

const VALUES = ['to', 'from', 'by', 'values'];

const COSTLY = /(?:blur|drop-shadow)\s*\(/gi;
const GAP = '[ \\t\\n\\r\\f]*', NAME = '--[\\w\\u0080-\\u{10ffff}-]*';
/** Functions that only say what they say. Any other one, such as var() or attr(), puts in what stands somewhere else. */
const PLAIN = new Set(('url src rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark calc min max clamp round mod rem sin cos tan asin acos atan atan2 pow sqrt hypot log exp abs sign '
  + 'blur drop-shadow brightness contrast grayscale hue-rotate invert opacity saturate sepia translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy matrix matrix3d perspective '
  + 'cubic-bezier steps linear linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient circle ellipse inset polygon path rect xywh shape ray local format').split(' '));
const CALLS = new RegExp(`(?<![\\w\\u0080-\\u{10ffff}-])([\\w\\u0080-\\u{10ffff}-]+)${GAP}\\(`, 'gu'), VARIABLE = new RegExp(`\\bvar${GAP}\\(${GAP}(${NAME})${GAP}[,)]`, 'giu'), DECLARED = new RegExp(`^${GAP}(${NAME})${GAP}:`, 'u');
const putIn = (css: string): number => { let n = 0; for (const [, name] of css.matchAll(CALLS)) if (!PLAIN.has(name.toLowerCase())) n++; return n; };
/** The properties that may ask for many layers at once. */
const LAYERS = new RegExp(`(?:filter|mask(?:-[a-z]+){0,4}|\\ball)${GAP}:`, 'iu'), HEIR = new RegExp(`(?:filter|mask(?:-[a-z]+){0,4}|\\ball)${GAP}:${GAP}inherit`, 'iu');
/** More than this many blurs, filters or masks out of variables on one element are no drawing any more. */
const MOST_PUT_IN = 60;
/**
 * What the variables of a drawing hold. Variables made of variables grow with every level: ten that each hold the next one
 * twice are a thousand, and two that take turns do so along the elements inside each other. Hardly any drawing does that, so
 * it is only told whether this one might.
 */
interface Variables { /** blurs in them */ held: number; refs: Ref[]; /** the most others that one is made of */ parts: number; made: Set<string>; from: Set<string>; unclear: boolean }
function readVariables(css: string, urls: string[], all: Variables): void {
  const open: string[] = [];
  let from = 0;
  if (/@property|@function|\battr\s*\(|\\/i.test(css)) { all.unclear = true; return; }
  for (const { index: at, 0: mark } of [...css.matchAll(/[;{}()[\]]/g), Object.assign([';'], { index: css.length })]) {
    if (mark === '(' || mark === '[') { open.push(mark === '(' ? ')' : ']'); continue; }
    if (mark === ')' || mark === ']') { if (open.at(-1) === mark) open.pop(); continue; }
    // Where a semicolon or a brace stands inside brackets it is hard to tell what belongs to which variable.
    if (open.length) { if (at < css.length) { all.unclear = true; return; } }
    const part = css.slice(from, at);
    from = at + 1;
    if (!part.trimStart().startsWith('--')) continue;
    const name = DECLARED.exec(part)?.[1], value = part.slice(part.indexOf(':') + 1), uses = putIn(value), names = [...value.matchAll(VARIABLE)];
    if (mark === '{' || !name || names.length !== uses) { all.unclear = true; return; }
    all.held += count(value, COSTLY);
    all.refs.push(...refsIn(value, urls));
    if (!uses) continue;
    all.parts = Math.max(all.parts, uses);
    all.made.add(name);
    for (const [, other] of names) all.from.add(other);
  }
}

/** What a step of a filter costs. Two kinds look at all the pixels around each one, which Safari does one by one. `zoom` is how many pixels a unit gets at most, and `later` holds what animations set. */
function filterStep(el: Element, zoom: number, later: string[]): number {
  const largest = (name: string) => [el.getAttribute(name) ?? '', ...later].reduce((most, text) => Math.max(most, largestIn(text)), 0);
  switch (nameOf(el)) {
    case 'feturbulence': return FILTER_STEP * (1 + Math.max(1, largest('numOctaves')));
    case 'feconvolvematrix': return FILTER_STEP + (largest('order') > 5 ? largest('order') ** 2 * 55 : 0);
    case 'femorphology': {
      const px = largest('radius') * (el.parentElement?.getAttribute('primitiveUnits') === 'objectBoundingBox' ? Math.max(1000, zoom) : zoom);
      return FILTER_STEP + (px > 40 ? px * 1200 : px > 10 ? px * 300 : 0);
    }
    default: return FILTER_STEP;
  }
}

/** Pixels of a picture inside the picture. One that does not say how large it is counts as endless. */
function pixelsOf(href: string): number {
  const bytes = /^data:/i.test(href) ? dataBytes(href) : undefined, size = bytes && rasterSize(bytes);
  return !bytes ? 0 : size ? size.w * size.h : Infinity;
}

/** True when drawing the picture would take far longer than its size suggests. */
export function tooComplex(root: Element): boolean {
  try {
    const all = [root, ...root.querySelectorAll('*')], cost = drawingCost(root, all);
    return cost > MAX_COST && cost > all.length * FAIR;
  } catch (e) {
    if (e instanceof RangeError) return true;   // references nested deeper than this script can follow
    throw e;
  }
}

function drawingCost(root: Element, all: Element[]): number {
  const ids = new Map<string, Element[]>(), tags = new Map<string, Element[]>(), classes = new Map<string, Element[]>();
  const add = (map: Map<string, Element[]>, key: string, el: Element) => { const list = map.get(key); if (list) list.push(el); else map.set(key, [el]); };
  for (const el of all) {
    const id = el.getAttribute('id');
    if (id) add(ids, id, el);
    add(tags, nameOf(el), el);
    for (const name of new Set(words(el.getAttribute('class')))) add(classes, name, el);
  }
  /** What an address leads to: the first element with the id, as it is written or with its percent signs read. */
  const find = (id: string): Element[] => {
    const plain = id.replace(/(?:%[0-9a-f]{2})+/gi, run => new TextDecoder().decode(Uint8Array.from(run.slice(1).split('%'), hex => parseInt(hex, 16))));
    return [...new Set([id, plain])].flatMap(name => ids.get(name)?.[0] ?? []);
  };

  /** An animation changes the element it names, or the one around it. */
  const animated = (el: Element): Element[] => { const named = hrefsOf(el).flatMap(h => find(h.slice(1))); return named.length ? named : [el.parentElement ?? el]; };
  for (const el of all) {
    if (!/^(animate|set)/.test(nameOf(el)) || !/class/i.test(el.getAttribute('attributeName') ?? '')) continue;
    for (const name of new Set(['to', 'from', 'by', 'values'].flatMap(a => words((el.getAttribute(a) ?? '').replaceAll(';', ' '))))) for (const e of animated(el)) add(classes, name, e);
  }

  // An outline can also come from a style or an animation. The longest one then counts for every line.
  let longest = 0, stretched = 0;
  const outline = (css: string) => {
    for (const m of css.matchAll(/path\s*\(([^)]*)/gi)) longest = Math.max(longest, cornersOf(m[1]));
    for (const m of css.matchAll(SHAPED_IN_CSS)) stretched = Math.max(stretched, 1000, largestIn(m[1]));
  };
  // The width of the drawing in its own units, which decides how large a part of it looks.
  const viewOf = (el: Element): number[] => { const [, , w, h] = (el.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number); return w > 0 && h > 0 && w + h < Infinity ? [Math.max(w, h)] : []; };
  const views = all.filter(el => /^(svg|symbol|marker|pattern|view)$/.test(nameOf(el))).flatMap(viewOf);
  const drawn = Math.min(1e5, Math.max(largestIn(root.getAttribute('width') ?? ''), largestIn(root.getAttribute('height') ?? '')) || 300), wide = Math.max(drawn, ...views);
  // How much a unit is enlarged at most, when the picture is shown a thousand pixels wide.
  const enlargedBy = (text: string): number => {
    let by = 1;
    for (const [, kind, values] of text.matchAll(/(scale(?:3d|x|y)?|matrix(?:3d)?|zoom)\s*[(:]([^);]*)/gi)) {
      // What a function or a variable gives is not known here.
      if (values.includes('(')) return Infinity;
      // The numbers after these only move things.
      const parts = /^matrix/i.test(kind) ? values.split(/[\s,]+/).filter(Boolean).slice(0, /3d$/i.test(kind) ? 11 : 4).join(' ') : values;
      by *= Math.max(1, largestIn(parts));
    }
    return by;
  };
  // A style sheet or an animation may reach every element.
  let anywhere = 1, enlarged = 1;
  for (const el of tags.get('style') ?? []) anywhere *= enlargedBy(openCss(sheetOf(el)));
  for (const el of tags.get('animatetransform') ?? []) if (el.getAttribute('type') === 'scale') anywhere *= Math.max(1, ...VALUES.map(a => largestIn(el.getAttribute(a) ?? '')));
  const within = new Map<Element, number>();
  for (const el of all) {
    const by = ['transform', 'patternTransform'].reduce((n, a) => n * enlargedBy(el.getAttribute(a) ?? ''), enlargedBy(openCss(el.getAttribute('style') ?? ''))) * anywhere * (within.get(el.parentElement ?? el) ?? 1);
    within.set(el, by);
    enlarged = Math.max(enlarged, by);
  }
  // A copy inside a copy is enlarged by both.
  if (enlarged > 1) enlarged **= 1 + ['use', 'feimage', 'pattern', 'marker', 'mask'].reduce((n, name) => n + (tags.get(name)?.length ?? 0), 0);
  const zoom = Math.max(1, (1000 / Math.min(viewOf(root)[0] ?? drawn, ...views)) * Math.min(1e4, enlarged));
  for (const el of all) {
    const name = nameOf(el);
    if (/^(animate|set)/.test(name) && SHAPED.includes(el.getAttribute('attributeName') ?? '')) for (const a of VALUES) stretched = Math.max(stretched, largestIn(el.getAttribute(a) ?? ''));
    if (/^(animate|set)/.test(name) && /^(d|points)$/i.test(el.getAttribute('attributeName') ?? '')) for (const a of ['to', 'from', 'by', 'values']) longest = Math.max(longest, cornersOf(el.getAttribute(a) ?? ''));
    outline(openCss(name === 'style' ? sheetOf(el) : el.getAttribute('style') ?? ''));
  }
  const points = (el: Element): number => (/^(path|poly|line|rect|circle|ellipse)/.test(nameOf(el)) ? Math.max(corners(el), longest) : 1);

  const links = new Map<Element, { target: Element; once: boolean }[]>(), layered = new Set<Element>();
  const dashes = new Map<Element, number>(), dashed = (el: Element, patterns: string[]) => { const n = dashIn(patterns); if (n !== undefined) dashes.set(el, Math.min(n, dashes.get(el) ?? Infinity)); };
  /** What variables hold counts wherever a filter or a mask is made of them. */
  const usesVariable = new Map<Element, number>(), varies = (el: Element, n: number) => { if (n) usesVariable.set(el, (usesVariable.get(el) ?? 0) + n); };
  const fromVariable = (css: string): number => { const at = css.search(LAYERS); return at < 0 ? 0 : putIn(css.slice(at)); };
  /** Parts that take the filter of what they are in, and give it on, repeat it at every level. No drawing program writes that. */
  const passedOn = (css: string): boolean => /inherit/i.test(css) && (HEIR.test(css) || (LAYERS.test(css) && putIn(css) > 0));
  const variables: Variables = { held: 0, refs: [], parts: 1, made: new Set(), from: new Set(), unclear: false };
  const functions = new Map<Element, number>(), blurred = (el: Element, n: number) => { if (n) functions.set(el, (functions.get(el) ?? 0) + n); };
  let linked = 0, extra = 0, circle = false;
  const link = (from: Element, { id, once }: Ref) => {
    for (const target of find(id)) {
      if (!Object.hasOwn(PAINTED, nameOf(target))) continue;
      if (++linked > MAX_LINKS) throw new RangeError('links');
      const list = links.get(from), ref = { target, once };
      if (list) list.push(ref); else links.set(from, [ref]);
    }
  };

  /** The elements a selector may match, by its last part, which is also how browsers look them up. */
  const reach = (selector: string): Element[] => {
    const last = selector.split(/[ \t\n>+~]+/).filter(Boolean).at(-1) ?? '', m = /^([\w-]+|\*)?((?:[.#][\w\u0080-\ufffc-]+)*)(?::[\w-]+)*$/.exec(last);
    if (!m) return all;
    const [, tag, rest] = m, id = /#([^.#]+)/.exec(rest)?.[1], name = /\.([^.#]+)/.exec(rest)?.[1];
    if (id) return ids.get(id) ?? [];
    // The steps of an animation, which any element may use.
    if (!name && /^(from|to)$/i.test(tag ?? '')) return all;
    return name ? classes.get(name) ?? [] : tag && tag !== '*' ? tags.get(tag.toLowerCase()) ?? [] : all;
  };

  for (const el of all) {
    const name = nameOf(el);
    for (const { localName, value } of el.attributes) {
      if (localName === 'opacity' || (localName === 'style' && SEE_THROUGH.test(value))) layered.add(el);
      if (localName === 'stroke-dasharray') dashed(el, [value]);
      if (!/url|\\|blur|shadow|--|dash|inherit/i.test(value) || value.startsWith('data:')) continue;
      const { text, urls } = plainCss(value), found = refsIn(localName === 'style' ? text : `${localName}:${text}`, urls);
      if (localName === 'style' && SEE_THROUGH.test(text)) layered.add(el);
      // A variable reaches everything inside.
      const moves = /^(animate|set)/.test(name), on = moves ? animated(el) : [el];
      const css = localName === 'style' ? text : `${localName}:${text}`;
      for (const e of on) { blurred(e, count(text, COSTLY)); varies(e, moves ? putIn(text) : fromVariable(css)); }
      if (passedOn(moves ? `filter:${text}` : css)) return Infinity;
      if (localName === 'style') readVariables(text, urls, variables);
      if (localName === 'style') dashed(el, dashesOf(text));
      const from = text.includes('--') ? all : on;
      for (const ref of found) for (const e of from) link(e, ref);
    }
    if (/^(animate|set)/.test(name) && /dasharray/i.test(el.getAttribute('attributeName') ?? '')) for (const e of animated(el)) dashed(e, ['to', 'from', 'by', ...(el.getAttribute('values') ?? '').split(';')].map((a, i) => (i < 3 ? el.getAttribute(a) ?? '' : a)));
    if (name === 'image' || name === 'feimage') for (const href of hrefsOf(el)) extra += pixelsOf(href) / 1000;
    if (name !== 'style') continue;
    const { text, urls }: PlainCss = plainCss(sheetOf(el));
    readVariables(text, urls, variables);
    for (const { selectors, body } of cssRules(text) ?? [{ selectors: ['*'], body: text }]) {
      const found = refsIn(body, urls), layer = SEE_THROUGH.test(body), soft = count(body, COSTLY), patterns = dashesOf(body), uses = fromVariable(body);
      if (passedOn(body)) return Infinity;
      for (const selector of selectors) {
        const reached = reach(selector);
        extra += (reached.length * (1 + count(selector, /\S[\s>+~]+(?=\S)/g) + 10 * count(selector, /:/g))) / 300;
        if (extra > MAX_COST && extra > all.length * FAIR) return extra;
        for (const ref of found) for (const e of reached) link(e, ref);
        if (patterns.length) for (const e of reached) dashed(e, patterns);
        if (uses) for (const e of reached) varies(e, uses);
        if (soft) for (const e of reached) blurred(e, soft);
        if (/[~]|:has|:nth|:is|:where|:not/i.test(selector)) extra += (reached.length * all.length) / 5_000;
        if (layer) for (const e of reached) layered.add(e);
      }
    }
  }

  const { held, refs, parts, made, from, unclear } = variables, grows = unclear || [...made].some(name => from.has(name));
  for (const [el, uses] of usesVariable) {
    if (grows || (held + refs.length) * parts * uses > MOST_PUT_IN) return Infinity;
    blurred(el, held * parts * uses);
    for (let i = 0; i < parts * uses; i++) for (const ref of refs) link(el, ref);
  }
  // What is set on a copy reaches the shapes it copies, so the shortest pattern found on one counts for every shape.
  const copied = Math.min(Infinity, ...[...dashes].flatMap(([el, n]) => (nameOf(el) === 'use' || el.querySelector('use') ? [n] : [])));
  const dashCost = (el: Element): number => {
    let round = copied;
    for (let e: Element | null = el; e; e = e.parentElement) round = Math.min(round, dashes.get(e) ?? Infinity);
    const name = nameOf(el), letters = name === 'text' ? (el.textContent ?? '').length : 0;
    // Parts of a text may bring a pattern of their own.
    if (letters) for (const part of el.querySelectorAll('*')) round = Math.min(round, dashes.get(part) ?? Infinity);
    if (round === Infinity || (!letters && !/^(path|poly|line|rect|circle|ellipse)/.test(name))) return 0;
    const whole = Number(el.getAttribute('pathLength')), reach = Math.max(farthest(el, wide), stretched, longest > 0 ? wide : 0), length = letters ? letters * 4 * wide : whole > 0 ? whole : 2 * Math.max(4, points(el)) * reach;
    return Math.min(MAX_DASHES * Math.max(1, letters), length / round) / DASHES;
  };

  const later = new Map<Element, string[]>();
  for (const el of all) {
    if (!/^(animate|set)/.test(nameOf(el))) continue;
    const values = VALUES.map(a => el.getAttribute(a) ?? '').join(' ');
    for (const e of animated(el)) if (nameOf(e).startsWith('fe')) { const list = later.get(e); if (list) list.push(values); else later.set(e, [values]); }
  }

  /** What is painted with a pattern of its surroundings. A link inside a text is a part of the text. */
  const paints = (el: Element): boolean => /^(path|poly|line$|rect|circle|ellipse|(?:text|tspan|textpath)$)/.test(nameOf(el)) || (nameOf(el) === 'a' && el.closest('text') !== null);
  /** Patterns and markers of a group are painted by every shape in it, a marker mostly at every corner. */
  interface Gift { target: Element; corner: boolean }
  const NONE: Gift[] = [], handed = new Map<Element, Gift[]>(), sums = new Map<Gift[], [number, number]>(), givers = [...links].filter(([, refs]) => refs.some(r => /pattern|marker/.test(nameOf(r.target))));
  const giftsOf = (el: Element): Gift[] => {
    const parent = el.parentElement, done = parent ? handed.get(parent) : NONE;
    if (!parent || done) return done ?? NONE;
    const above = giftsOf(parent), own = (links.get(parent) ?? []).flatMap(({ target, once }) => (/pattern|marker/.test(nameOf(target)) ? [{ target, corner: nameOf(target) === 'marker' && !once }] : [])), all = own.length ? [...above, ...own] : above;
    handed.set(parent, all);
    return all;
  };
  /** What the surroundings add to one shape, and what they add at every corner of it. */
  const given = (el: Element): [once: number, corner: number] => {
    const gifts = givers.length ? giftsOf(el) : NONE, done = sums.get(gifts);
    if (done) return done;
    let once = 0, corner = 0, whole = true;
    for (const { target, corner: each } of gifts) {
      // What stands inside the pattern itself cannot be painted with it, which says nothing about the other shapes.
      if (target.contains(el)) { whole = false; continue; }
      const n = PAINTED[nameOf(target)] + cost(target);
      if (each) corner += n; else once += n;
    }
    if (whole) sums.set(gifts, [once, corner]);
    return [once, corner];
  };
  /** How many shapes and corners are in an element, with those it copies. */
  const sizes = new Map<Element, [number, number]>(), counting = new Set<Element>();
  const sizeOf = (el: Element): [number, number] => {
    const done = sizes.get(el);
    if (done || counting.has(el)) return done ?? [0, 0];
    counting.add(el);
    const sum: [number, number] = paints(el) ? [1, points(el)] : [0, 0];
    for (const part of [...el.children, ...(nameOf(el) === 'use' ? hrefsOf(el).flatMap(h => (h.startsWith('#') ? find(h.slice(1)) : [])) : [])]) { const [a, b] = sizeOf(part); sum[0] += a; sum[1] += b; }
    counting.delete(el);
    sizes.set(el, sum);
    return sum;
  };

  const known = new Map<Element, number>(), running = new Set<Element>();
  const cost = (el: Element): number => {
    const done = known.get(el);
    if (done !== undefined) return done;
    if (running.has(el)) { circle = true; return 0; }
    running.add(el);
    const name = nameOf(el), inside = [...el.children].filter(c => !ASIDE.has(nameOf(c)));
    let n = 1 + points(el) / 20 + (dashes.size ? dashCost(el) : 0) + (functions.get(el) ?? 0) * LAYER;
    if (name.startsWith('fe')) n = filterStep(el, zoom, later.get(el) ?? []);
    // Laying out one long text takes time that grows with the square of its length.
    if (name === 'text') n += (el.textContent ?? '').length ** 2 / 10_000;
    if (layered.has(el) && (inside.length > 1 || name === 'use')) n += GROUP_LAYER;
    for (const child of inside) n += cost(child);
    if (!/gradient$|^(animate|set|mpath|a$|textpath)/.test(name)) {
      for (const target of new Set(hrefsOf(el).flatMap(href => (href.startsWith('#') ? find(href.slice(1)) : [])))) { linked++; n += cost(target); }
    }
    // A copy brings its own surroundings, so its shapes are painted with what is set around the copy, or on it.
    if (givers.length && (name === 'use' || paints(el))) {
      const [once, corner] = given(el), [shapes, all] = name === 'use' ? sizeOf(el) : [1, points(el)];
      n += once * shapes + corner * all;
      if (name === 'use') for (const { target, once: single } of links.get(el) ?? []) if (/pattern|marker/.test(nameOf(target))) n += (PAINTED[nameOf(target)] + cost(target)) * (nameOf(target) === 'marker' && !single ? all : shapes);
    }
    for (const { target, once } of links.get(el) ?? []) {
      const kind = nameOf(target);
      n += PAINTED[kind] + cost(target) * (kind === 'marker' && !once ? points(el) : 1);
    }
    running.delete(el);
    known.set(el, n);
    return n;
  };
  const total = cost(root) + extra;
  return circle && (linked > MAX_LINKS_IN_CIRCLES || givers.some(([el]) => sizeOf(el)[0] > MAX_LINKS_IN_CIRCLES)) ? Infinity : total;
}
