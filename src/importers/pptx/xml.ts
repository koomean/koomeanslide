/* Small readers over DOMParser. They match local names, so the prefix a program picked does not matter. */

const NO_DTD = /<!(?:DOCTYPE|ENTITY)/i;

/** Parses one part of the package. Returns null when it is not well-formed. Declarations are refused: they are the way in for entity bombs. */
export function parseXml(text: string): Element | null {
  const source = text.replace(/^\uFEFF/, '');
  if (NO_DTD.test(source.slice(0, 4096))) return null;
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  const root = doc.documentElement;
  if (!root || local(root) === 'parsererror' || doc.getElementsByTagName('parsererror').length) return null;
  return root;
}

export const local = (el: Element): string => {
  const name = el.localName || el.nodeName;
  const at = name.indexOf(':');
  return at < 0 ? name : name.slice(at + 1);
};

/**
 * Child elements. mc:AlternateContent is replaced by the branch we can read, so callers never meet it.
 */
export function children(el: Element | null | undefined, name?: string): Element[] {
  if (!el) return [];
  const out: Element[] = [];
  for (const c of el.children) {
    if (local(c) === 'AlternateContent') {
      for (const inner of alternate(c)) if (!name || local(inner) === name) out.push(inner);
    } else if (!name || local(c) === name) out.push(c);
  }
  return out;
}

/** Newer content we do not draw ourselves; its fallback holds a picture of it. */
const NEEDS_FALLBACK = new Set(['contentPart', 'model3d']);
const NEW_FRAMES = /(?:chartex|slidezoom|sectionzoom|summaryzoom|model3d|webextension)/i;

function alternate(ac: Element): Element[] {
  const branches = [...ac.children];
  const choice = branches.find(b => local(b) === 'Choice');
  const fallback = branches.find(b => local(b) === 'Fallback');
  const inner = choice ? [...choice.children] : [];
  const unreadable = inner.some(c => {
    if (NEEDS_FALLBACK.has(local(c))) return true;
    if (local(c) === 'graphicFrame') return NEW_FRAMES.test(attr(path(c, 'graphic', 'graphicData'), 'uri') ?? '');
    return local(c) === 'sp' && has(c, 'oMathPara', 'oMath');
  });
  if ((unreadable || !inner.length) && fallback?.children.length) return [...fallback.children];
  return inner.length ? inner : fallback ? [...fallback.children] : [];
}

/** True when the element holds any of the named elements at any depth. */
export function has(el: Element | null | undefined, ...names: string[]): boolean {
  return !!el && descendants(el, ...names).next().done === false;
}

export function* descendants(el: Element, ...names: string[]): Generator<Element> {
  for (const c of el.children) {
    if (names.includes(local(c))) yield c;
    yield* descendants(c, ...names);
  }
}

export const child = (el: Element | null | undefined, name: string): Element | undefined => children(el, name)[0];

/** Follows child names down the tree. */
export function path(el: Element | null | undefined, ...names: string[]): Element | undefined {
  let at: Element | undefined = el ?? undefined;
  for (const n of names) {
    if (!at) return undefined;
    at = child(at, n);
  }
  return at;
}

/** Attribute by exact name, then by local name with any prefix. */
export function attr(el: Element | null | undefined, name: string): string | undefined {
  if (!el) return undefined;
  const direct = el.getAttribute(name);
  if (direct !== null && direct !== undefined) return direct;
  const plain = name.slice(name.indexOf(':') + 1);
  if (plain === name) return undefined;
  for (const a of el.attributes) if (a.name.endsWith(`:${plain}`)) return a.value;
  return undefined;
}

/** Finite number, or undefined. Percentages in the strict variant ('50%') become thousandths, as in the usual one. */
export function num(el: Element | null | undefined, name: string): number | undefined {
  const raw = attr(el, name)?.trim();
  if (!raw) return undefined;
  const value = raw.endsWith('%') ? parseFloat(raw) * 1000 : Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function bool(el: Element | null | undefined, name: string): boolean | undefined {
  const raw = attr(el, name);
  if (raw === undefined) return undefined;
  return raw === '1' || raw === 'true' || raw === 'on';
}

export const textOf = (el: Element | null | undefined): string => el?.textContent ?? '';
