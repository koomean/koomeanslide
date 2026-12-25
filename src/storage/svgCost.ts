import { cssRules, plainCss } from './css';
import { rasterSize } from './raster';

/* What a picture asks of the browser when it is drawn. References multiply: six patterns that each use the next one ten
   times are a million shapes in a file of 1 KB. The unit is one plain shape, about ten millionths of a second. The weights
   below come from timing Chrome and Safari. */

/** A mask, pattern or filter is painted on a layer of its own first; so is a group that is see-through as a whole. */
const LAYER = 100, GROUP_LAYER = 40, FILTER_STEP = 15;
const MAX_COST = 400_000, MAX_LINKS = 2_000_000;
/** A drawing that really has this many parts may take its time. */
const FAIR = 4;
/** Browsers leave out what refers to itself, each in its own place, so with a circle the count is only a guess. */
const MAX_LINKS_IN_CIRCLES = 24;

/** Drawn only where something refers to them, or never. */
const ASIDE = new Set(['defs', 'symbol', 'pattern', 'mask', 'clippath', 'marker', 'filter', 'lineargradient', 'radialgradient', 'style', 'title', 'desc', 'metadata']);
/** What can be reached through url(#id) and has contents to draw. */
const PAINTED: Record<string, number> = { pattern: LAYER, mask: LAYER, filter: LAYER, clippath: 5, marker: 0 };

const nameOf = (el: Element): string => el.localName.toLowerCase();
const hrefOf = (el: Element): string => (el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '').trim();
/** A marker at the start or the end of a line is drawn once, any other one at every corner. */
interface Ref { id: string; once: boolean }
const refsIn = (plain: string): Ref[] => [...plain.matchAll(/(marker-(?:start|end)\s*:\s*)?url\(\s*"?\s*#([^)"]*)/gi)].map(m => ({ id: m[2].trim(), once: !!m[1] }));
const SEE_THROUGH = /(?:^|[;\s])(?:opacity|mix-blend-mode|isolation)\s*:/i;
const count = (text: string | null, pattern: RegExp): number => text?.match(pattern)?.length ?? 0;

/** About how many corners a line has. */
function corners(el: Element): number {
  const d = el.getAttribute('d') ?? el.getAttribute('points') ?? '', numbers = count(d, /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi);
  return 1 + Math.max(count(d, /[a-df-z]/gi), /[hv]/i.test(d) ? numbers : numbers / 2);
}

/** Pixels of a picture inside the picture, from the first part of its data. */
function pixelsOf(href: string): number {
  const at = /^data:[^,]{0,100};base64,/i.exec(href)?.[0].length;
  if (!at) return 0;
  const head = href.slice(at, at + 120_000).replace(/\s+/g, '');
  try {
    const size = rasterSize(Uint8Array.from(atob(head.slice(0, head.length & ~3)), c => c.charCodeAt(0)));
    return size ? size.w * size.h : 0;
  } catch { return 0; }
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
  const ids = new Map<string, Element>(), tags = new Map<string, Element[]>(), classes = new Map<string, Element[]>();
  const add = (map: Map<string, Element[]>, key: string, el: Element) => { const list = map.get(key); if (list) list.push(el); else map.set(key, [el]); };
  for (const el of all) {
    const id = el.getAttribute('id');
    if (id && !ids.has(id)) ids.set(id, el);
    add(tags, nameOf(el), el);
    for (const name of new Set((el.getAttribute('class') ?? '').split(/\s+/))) if (name) add(classes, name, el);
  }
  const find = (id: string): Element | undefined => {
    const direct = ids.get(id);
    if (direct || !id.includes('%')) return direct;
    try { return ids.get(decodeURIComponent(id)); } catch { return undefined; }
  };

  const links = new Map<Element, { target: Element; once: boolean }[]>(), layered = new Set<Element>();
  let linked = 0, extra = 0, circle = false;
  const link = (from: Element, { id, once }: Ref) => {
    const target = find(id);
    if (!target || !Object.hasOwn(PAINTED, nameOf(target))) return;
    if (++linked > MAX_LINKS) throw new RangeError('links');
    const list = links.get(from), ref = { target, once };
    if (list) list.push(ref); else links.set(from, [ref]);
  };

  /** The elements a selector may match, by its last part, which is also how browsers look them up. */
  const reach = (selector: string): Element[] => {
    const last = selector.trim().split(/[\s>+~]+/).at(-1)!, m = /^([\w-]+|\*)?((?:[.#][\w\u0080-\ufffc-]+)*)(?::[\w-]+)*$/.exec(last);
    if (!m) return all;
    const [, tag, rest] = m, id = /#([^.#]+)/.exec(rest)?.[1], name = /\.([^.#]+)/.exec(rest)?.[1];
    if (id) { const el = ids.get(id); return el ? [el] : []; }
    return name ? classes.get(name) ?? [] : tag && tag !== '*' ? tags.get(tag.toLowerCase()) ?? [] : all;
  };

  for (const el of all) {
    const name = nameOf(el);
    for (const { localName, value } of el.attributes) {
      if (localName === 'opacity' || (localName === 'style' && SEE_THROUGH.test(value))) layered.add(el);
      if (!/url|\\/i.test(value) || value.startsWith('data:')) continue;
      const plain = plainCss(value), found = refsIn(localName === 'style' ? plain : `${localName}:${plain}`);
      // An animation changes the element around it or the one it names, and a variable reaches everything inside.
      const from = /^(animate|set)/.test(name) ? find(hrefOf(el).slice(1)) ?? el.parentElement ?? el : el;
      for (const ref of found) if (plain.includes('--')) for (const e of all) link(e, ref); else link(from, ref);
    }
    if (name === 'image' || name === 'feimage') extra += pixelsOf(hrefOf(el)) / 1000;
    if (name !== 'style') continue;
    for (const { selectors, body } of cssRules(plainCss(el.textContent ?? ''))) {
      const found = refsIn(body), layer = SEE_THROUGH.test(body);
      for (const selector of selectors) {
        const reached = reach(selector);
        extra += (reached.length * (1 + count(selector, /\S[\s>+~]+(?=\S)/g) + 10 * count(selector, /:/g))) / 300;
        if (extra > MAX_COST && extra > all.length * FAIR) return extra;
        for (const ref of found) for (const e of reached) link(e, ref);
        if (layer) for (const e of reached) layered.add(e);
      }
    }
  }

  const known = new Map<Element, number>(), running = new Set<Element>();
  const cost = (el: Element): number => {
    const done = known.get(el);
    if (done !== undefined) return done;
    if (running.has(el)) { circle = true; return 0; }
    running.add(el);
    const name = nameOf(el), href = hrefOf(el), inside = [...el.children].filter(c => !ASIDE.has(nameOf(c)));
    let n = 1;
    if (name.startsWith('fe')) n = name === 'feturbulence' ? FILTER_STEP * (1 + Math.max(0, Number(el.getAttribute('numOctaves')) || 1)) : FILTER_STEP;
    // Laying out one long text takes time that grows with the square of its length.
    if (name === 'text') n += (el.textContent ?? '').length ** 2 / 10_000;
    if (layered.has(el) && (inside.length > 1 || name === 'use')) n += GROUP_LAYER;
    for (const child of inside) n += cost(child);
    if (href.startsWith('#') && !/gradient$|^(animate|set|mpath|a$|textpath)/.test(name)) { const target = find(href.slice(1)); if (target) { linked++; n += cost(target); } }
    for (const { target, once } of links.get(el) ?? []) {
      const kind = nameOf(target);
      n += PAINTED[kind] + cost(target) * (kind === 'marker' && !once ? corners(el) : 1);
    }
    running.delete(el);
    known.set(el, n);
    return n;
  };
  const total = cost(root) + extra;
  return circle && linked > MAX_LINKS_IN_CIRCLES ? Infinity : total;
}
