import { AssetError } from './errors';

/* SVG pictures are only used as image sources, where browsers run no scripts and load nothing external. This removes the
   active parts anyway, so a file that is saved, shared or opened on its own stays harmless. */

const BANNED = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'handler', 'listener']);
const RASTER_DATA = /^data:image\/(png|jpe?g|gif|webp|avif);/i;
const XLINK = 'http://www.w3.org/1999/xlink';

const localRef = (value: string): boolean => /^\s*(#|$)/.test(value) || RASTER_DATA.test(value.trim());

/** CSS allows \75rl( for url(, so escapes are resolved before looking. */
const unescapeCss = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\([0-9a-f]{1,6})\s?|\\([\s\S])/gi,
  (_, hex: string | undefined, char: string | undefined) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char ?? ''));

function unsafeCss(css: string): boolean {
  const text = unescapeCss(css);
  if (/@import|expression\s*\(|javascript:|-moz-binding|image-set\s*\(|\bsrc\s*\(/i.test(text)) return true;
  return [...text.matchAll(/url\(\s*(['"]?)([^)]*)/gi)].some(m => !localRef(m[2]));
}

/** Drops only the offending rules when the style sheet is plain, and all of it when it hides something behind escapes. */
function cleanSheet(css: string): string {
  const plain = css.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*(['"]?)([^)]*)\)/gi, (whole, _quote, ref: string) => (localRef(ref) ? whole : 'none'));
  return unsafeCss(plain) ? '' : plain;
}

const LENGTH = /^\s*\+?(\d*\.?\d+(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i;
const UNITS: Record<string, number> = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };

function length(value: string | null): number | undefined {
  const m = value === null ? null : LENGTH.exec(value);
  const px = m ? parseFloat(m[1]) * UNITS[(m[2] ?? 'px').toLowerCase()] : 0;
  return px > 0 && px < 1e6 ? px : undefined;
}

function measure(root: Element): { w: number; h: number } {
  const w = length(root.getAttribute('width')), h = length(root.getAttribute('height'));
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const ratio = box.length === 4 && box[2] > 0 && box[3] > 0 ? box[2] / box[3] : undefined;
  if (w && h) return { w, h };
  if (w) return { w, h: ratio ? w / ratio : w };
  if (h) return { w: ratio ? h * ratio : h, h };
  return ratio ? { w: Math.min(box[2], 1e5), h: Math.min(box[2], 1e5) / ratio } : { w: 300, h: 150 };
}

function cleanElement(el: Element): boolean {
  let changed = false;
  for (const attr of [...el.attributes]) {
    const name = attr.localName.toLowerCase(), value = attr.value;
    const bad = name.startsWith('on')
      || ((name === 'href' || name === 'src') && !localRef(value))
      || (name === 'base' && attr.namespaceURI !== null)
      || (/url|\\|import|expression|javascript/i.test(value) && name !== 'href' && unsafeCss(value));
    if (bad) { el.removeAttributeNode(attr); changed = true; }
  }
  return changed;
}

function cleanNode(node: Element | Document): boolean {
  let changed = false;
  for (const child of [...node.childNodes]) {
    // 7 is a processing instruction such as xml-stylesheet, 1 an element.
    if (child.nodeType === 7) { child.remove(); changed = true; continue; }
    if (child.nodeType !== 1) continue;
    const el = child as Element, name = el.localName.toLowerCase();
    // animate and set could otherwise point a link or image somewhere else later
    if (BANNED.has(name) || /href|^on/i.test(el.getAttribute('attributeName') ?? '')) { el.remove(); changed = true; continue; }
    if (name === 'style') {
      const css = el.textContent ?? '';
      if (unsafeCss(css)) { el.textContent = cleanSheet(css); changed = true; }
    }
    if (cleanElement(el)) changed = true;
    if (cleanNode(el)) changed = true;
  }
  return changed;
}

export interface CleanSvg { text: string; w: number; h: number; changed: boolean }

/**
 * Removes scripts, event handlers, foreignObject and external references. Text that was already clean comes back
 * byte for byte, so its hash, which is its id, stays the same.
 */
export function sanitizeSvg(source: string): CleanSvg {
  if ((source.match(/<!ENTITY/gi)?.length ?? 0) > 64) throw new AssetError('damaged');
  const doc = new DOMParser().parseFromString(source.replace(/^\ufeff/, ''), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || doc.getElementsByTagName('parsererror').length) throw new AssetError('damaged');
  let changed = cleanNode(doc);
  const { w, h } = measure(root);
  // Without a size of its own, some browsers draw nothing when the picture goes onto a canvas for export.
  if (length(root.getAttribute('width')) === undefined || length(root.getAttribute('height')) === undefined) {
    if (!root.getAttribute('viewBox') && (root.hasAttribute('width') || root.hasAttribute('height'))) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
    root.setAttribute('width', String(w));
    root.setAttribute('height', String(h));
    changed = true;
  }
  if (!changed) return { text: source, w, h, changed };
  if (root.outerHTML.includes('xlink:') && !root.hasAttribute('xmlns:xlink')) root.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:xlink', XLINK);
  return { text: new XMLSerializer().serializeToString(root), w, h, changed };
}

/** UTF-8 unless a byte order mark says UTF-16. */
export function decodeSvg(bytes: Uint8Array): string {
  const label = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(label).decode(bytes);
}
