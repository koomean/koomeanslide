import { openCss, plainCss, sheetOf } from './css';
import { AssetError } from './errors';
import { withoutPrivateData } from './metadata';
import { dataBytes, sniffRaster } from './raster';
import { tooComplex } from './svgCost';

/* SVG pictures are only used as image sources, where browsers run no scripts and load nothing external. This removes the
   active parts anyway, so a file that is saved, shared or opened on its own stays harmless. */

const BANNED = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'handler', 'listener']);
const RASTER_DATA = /^data:image\/(png|jpe?g|gif|webp|avif);/i;
const XLINK = 'http://www.w3.org/1999/xlink';

const localRef = (value: string): boolean => /^\s*(#|$)/.test(value) || RASTER_DATA.test(value.trim());

/** What stands between the brackets of url(), which may be cut off. */
const refOf = (inside: string): string => inside.trim().replace(/^['"]/, '');

/** In a sheet, a picture that would have to be changed first is not worth keeping. */
const localUrl = (address: string): boolean => localRef(address) && cleanPhoto(address) === address;

/** Looks at the addresses that browsers see, and at everything that looks like one, in case they see more. */
function unsafeCss(css: string): boolean {
  if (plainCss(css).urls.some(url => !localUrl(url))) return true;
  const text = openCss(css);
  if (/@import|expression\s*\(|javascript:|-moz-binding|image-set\s*\(|\bsrc\s*\(/i.test(text)) return true;
  return [...text.matchAll(/url\(([^)]*)/gi)].some(m => !localRef(refOf(m[1])));
}

/** Drops only the offending rules when the style sheet is plain, and all of it when it hides something behind escapes. */
function cleanSheet(css: string): string {
  const plain = css.replace(/@import[^;]*;?/gi, '').replace(/url\(([^)]*)(?:\)|$)/gi, (whole, inside: string) => (localRef(refOf(inside)) ? whole : 'none'));
  return unsafeCss(plain) ? '' : plain;
}

/** Long numbers would make this slow, and no real size needs more than a few digits. */
const MAX_LENGTH = 64, LENGTH = /^\s*\+?(\d*\.?\d+(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i;
const UNITS: Record<string, number> = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };

function length(value: string | null): number | undefined {
  const m = value === null || value.length > MAX_LENGTH ? null : LENGTH.exec(value);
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

/** A photo that was put into the drawing keeps its private data there. Returns the address without it, or nothing when the photo cannot be read. */
function cleanPhoto(value: string): string | undefined {
  if (!/^\s*data:/i.test(value)) return value;
  const bytes = dataBytes(value), mime = bytes && sniffRaster(bytes);
  if (!mime || !RASTER_DATA.test(`data:${mime};`)) return undefined;
  const clean = withoutPrivateData(bytes, mime);
  if (!clean || clean === bytes) return clean ? value : undefined;
  let text = '';
  for (let at = 0; at < clean.length; at += 0x6000) text += btoa(String.fromCharCode(...clean.subarray(at, at + 0x6000)));
  return `data:${mime};base64,${text}`;
}

function cleanElement(el: Element): boolean {
  let changed = false;
  for (const attr of [...el.attributes]) {
    const name = attr.localName.toLowerCase(), value = attr.value;
    const bad = name.startsWith('on')
      || ((name === 'href' || name === 'src') && !localRef(value))
      || (name === 'base' && attr.namespaceURI !== null)
      || (/url|\\|import|expression|javascript/i.test(value) && name !== 'href' && unsafeCss(value));
    if (bad) { el.removeAttributeNode(attr); changed = true; continue; }
    const kept = name === 'href' || name === 'src' ? cleanPhoto(value) : value;
    if (kept === value) continue;
    if (kept === undefined) el.removeAttributeNode(attr); else attr.value = kept;
    changed = true;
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
      const css = sheetOf(el), safe = unsafeCss(css) ? cleanSheet(css) : css;
      if (safe !== css || el.children.length) { el.textContent = safe; changed = true; }
    }
    if (cleanElement(el)) changed = true;
    if (cleanNode(el)) changed = true;
  }
  return changed;
}

/** Entities are short names for addresses in files from Illustrator. Long ones exist only to swell a small file. */
function checkEntities(source: string): void {
  const found = [...source.matchAll(/<!ENTITY/gi)];
  if (!found.length) return;
  const rest = source.slice(found.at(-1)!.index), open = /["']/.exec(rest), close = open ? rest.indexOf(open[0], open.index + 1) : -1;
  if (found.length > 64 || close < 0 || found.at(-1)!.index + close - found[0].index > 20_000) throw new AssetError('damaged');
}

export interface CleanSvg { text: string; w: number; h: number; changed: boolean }

/**
 * Removes scripts, event handlers, foreignObject and external references. Text that was already clean comes back
 * byte for byte, so its hash, which is its id, stays the same. Throws AssetError; too-complex is a picture that is safe
 * to read but would hold up the browser when it is drawn.
 */
export function sanitizeSvg(source: string): CleanSvg {
  checkEntities(source);
  const doc = new DOMParser().parseFromString(source.replace(/^\ufeff/, ''), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || doc.getElementsByTagName('parsererror').length) throw new AssetError('damaged');
  let changed = cleanNode(doc) || !!otherEncoding(source);
  if (tooComplex(root)) throw new AssetError('too-complex');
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

/** The text encoding that the first line names, unless it is UTF-8. Safari goes by it, so such a file is always written anew as UTF-8. */
const otherEncoding = (head: string): string | undefined => { const name = /^\ufeff?\s*<\?xml[^>]*?\sencoding\s*=\s*["']([^"']+)/.exec(head)?.[1]; return name && !/^utf-?8$/i.test(name) ? name : undefined; };

/** UTF-8 unless a byte order mark says UTF-16. Some Windows programs name UTF-16 in the first line of a file they save as UTF-8, but a line that can be read letter by letter is not UTF-16. */
export function decodeSvg(bytes: Uint8Array): string {
  const named = otherEncoding(String.fromCharCode(...bytes.subarray(0, 200)));
  const label = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : named && !/^(utf-?(16|32)|(iso-10646-)?ucs-?[24]|unicode|csunicode)/i.test(named) ? named : 'utf-8';
  try { return new TextDecoder(label).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}
