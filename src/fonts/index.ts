import type { AssetMeta, Deck, Id } from '../model/types';
import { resetMeasurements } from '../render/text/measure';
import { coversChar, filesFor, outside } from './match';
import { CATALOG, catalogFont, fallbackFamily, safeFamily, type FontCategory } from './stack';
import { fontUses, type FontUse } from './usage';

export { fontStack } from './stack';

export interface FontInfo { family: string; category: FontCategory; thai: boolean; weights: number[]; italic: boolean }
export const FONTS: FontInfo[] = CATALOG.map(({ family, category, thai, weights, italic }) => ({ family, category, thai, weights, italic }));

/** Characters that make the browser load the Latin and Thai files of a family even before the text needs them. */
const SAMPLE = 'Ag กี่';
const LOAD_TIMEOUT = 15000;

/* ---------------------------------------------------------------- changes */

const listeners = new Set<() => void>();
let version = 0;

/** Calls back whenever more fonts can be drawn. Measured widths are already forgotten by then. */
export function onFontsChanged(cb: () => void): () => void {
  registerFonts();
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
/** Goes up with every change, for useSyncExternalStore. */
export const fontsVersion = (): number => version;

function changed(): void {
  version++;
  resetMeasurements();
  for (const cb of [...listeners]) cb();
}

/* ----------------------------------------------------------- registration */

const fontSet = (): FontFaceSet | null => {
  if (typeof FontFace === 'undefined') return null;
  if (typeof document !== 'undefined' && document.fonts) return document.fonts;
  return (globalThis as { fonts?: FontFaceSet }).fonts ?? null;
};

let faces: { face: FontFace; make(): FontFace }[] = [];
/** Declares every file of the font list. The browser downloads one only when text needs it. */
export function registerFonts(): void {
  if (faces.length) return;
  const set = fontSet();
  if (!set) return;
  faces = CATALOG.flatMap(font => font.files.map(f => {
    const make = () => new FontFace(font.family, `url("${f.url}") format("woff2")`, {
      weight: String(f.weight), style: f.italic ? 'italic' : 'normal', unicodeRange: font.ranges[f.subset], display: 'swap',
    });
    return { face: make(), make };
  }));
  for (const f of faces) set.add(f.face);
  set.addEventListener?.('loadingdone', e => { if ((e as FontFaceSetLoadEvent).fontfaces?.length) changed(); });
  globalThis.addEventListener?.('online', () => renewBroken(set));
}

/** A face that failed to download once stays broken for good, so it is declared again. The browser then asks for its file anew. */
function renewBroken(set: FontFaceSet): void {
  for (const f of faces) {
    if (f.face.status !== 'error') continue;
    set.delete(f.face);
    set.add(f.face = f.make());
  }
}

/* --------------------------------------------------------- uploaded fonts */

type Resolver = (id: Id) => Promise<Blob | undefined>;
let resolver: Resolver = async () => undefined;
const uploads = new Map<Id, Promise<boolean>>();

/** Tells this module where uploaded font files live. */
export function setFontAssetResolver(fn: Resolver): void {
  resolver = fn;
}

const uploadedFonts = (deck: Pick<Deck, 'assets'>): AssetMeta[] => Object.values(deck.assets).filter(a => a.kind === 'font' && a.family);

function loadUpload(meta: AssetMeta): Promise<boolean> {
  const known = uploads.get(meta.id);
  if (known) return known;
  const job = (async () => {
    const set = fontSet(), blob = set ? await resolver(meta.id) : undefined;
    if (!set || !blob) return false;
    const family = safeFamily(meta.family!), weight = meta.weight ?? 400, style = meta.italic ? 'italic' : 'normal';
    // Every deck and every font preview on this page shares the family names. A file with the name of one of our fonts adds what
    // ours lacks, a weight or more characters, and replaces nothing.
    const ours = catalogFont(family), taken = ours?.files.filter(f => f.weight === weight && f.italic === !!meta.italic) ?? [];
    const face = new FontFace(family, await blob.arrayBuffer(), { weight: String(weight), style, ...(taken.length && { unicodeRange: outside(taken.map(f => ours!.ranges[f.subset]!)) }) });
    await face.load();
    set.add(face);
    return true;
  })().catch(() => false);
  uploads.set(meta.id, job);
  // A file that was missing or broken may turn up later, so only a success is remembered.
  job.then(ok => { if (!ok) uploads.delete(meta.id); });
  return job;
}

/* ---------------------------------------------------------------- loading */

const settled = new Set<string>();

/** Safari may use a font for a while before it says that it has loaded, so this looks. Gives up when nobody waits any more. */
async function usable(set: FontFaceSet, font: string, text: string): Promise<void> {
  for (const end = Date.now() + LOAD_TIMEOUT; !set.check?.(font, text);) {
    if (Date.now() > end) return;
    await new Promise(r => setTimeout(r, 50));
  }
}

/** Loads every family, weight and style the deck uses, including uploaded fonts. Never rejects: a missing font falls back. */
export async function ensureFonts(deck: Deck): Promise<void> {
  registerFonts();
  const set = fontSet();
  if (!set) return;
  renewBroken(set);
  const fresh = uploadedFonts(deck).filter(m => !uploads.has(m.id));
  const uploaded = await Promise.all(uploadedFonts(deck).map(loadUpload));
  let grew = fresh.length > 0 && uploaded.some(Boolean);

  const jobs: Promise<unknown>[] = [];
  for (const use of fontUses(deck)) {
    const text = SAMPLE + [...use.chars].sort().join(''), families = [use.family, fallbackFamily(use.family)].filter(f => f !== null);
    for (const family of families) {
      const key = `${family}|${use.weight}|${use.italic}|${text}`;
      if (settled.has(key)) continue;
      const font = `${use.italic ? 'italic ' : ''}${use.weight} 32px "${family}"`;
      const loaded = set.load(font, text).then(faces => { settled.add(key); if (faces.length) grew = true; }, () => undefined);
      jobs.push(Promise.race([loaded, usable(set, font, text).then(() => { grew = true; })]));
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(jobs), new Promise(done => { timer = setTimeout(done, LOAD_TIMEOUT); })]);
  clearTimeout(timer);
  if (grew) changed();
}

/* -------------------------------------------------------------- embedding */

const dataUrls = new Map<string, Promise<string | null>>();

async function toDataUrl(blob: Blob, mime: string): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

function fetchFont(url: string): Promise<string | null> {
  let job = dataUrls.get(url);
  if (!job) {
    job = fetch(url, { signal: AbortSignal.timeout(LOAD_TIMEOUT) }).then(async r => (r.ok ? toDataUrl(await r.blob(), 'font/woff2') : null)).catch(() => null);
    dataUrls.set(url, job);
    // Being offline once must not leave the font out for the rest of the session.
    job.then(v => { if (v === null) dataUrls.delete(url); });
  }
  return job;
}

const rule = (family: string, weight: number, italic: boolean, src: string, range?: string): string =>
  `@font-face{font-family:"${family}";font-weight:${weight};font-style:${italic ? 'italic' : 'normal'};src:url(${src});${range ? `unicode-range:${range};` : ''}}`;

/** @font-face rules with data URLs, only for the files that hold characters the slides use. */
export async function embedFontCss(deck: Deck, slideIndexes?: number[]): Promise<string> {
  const jobs = new Map<string, Promise<string | null>>();
  const uploaded = uploadedFonts(deck);

  const addCatalog = (family: string, use: FontUse, chars: string[]) => {
    const font = catalogFont(family);
    if (!font || !chars.length) return;
    for (const f of filesFor(font, use.weight, use.italic, chars)) {
      if (jobs.has(f.url)) continue;
      jobs.set(f.url, fetchFont(f.url).then(src => src && rule(font.family, f.weight, f.italic, src, font.ranges[f.subset])));
    }
  };

  for (const use of fontUses(deck, slideIndexes)) {
    const chars = [...use.chars], font = catalogFont(use.family), own = uploaded.filter(a => safeFamily(a.family!) === use.family);
    for (const meta of own) {
      if (jobs.has(meta.id)) continue;
      jobs.set(meta.id, resolver(meta.id).then(async blob => blob ? rule(use.family, meta.weight ?? 400, !!meta.italic, await toDataUrl(blob, meta.mime || 'font/ttf')) : null).catch(() => null));
    }
    addCatalog(use.family, use, chars);
    const fallback = fallbackFamily(use.family);
    if (fallback) addCatalog(fallback, use, font ? chars.filter(ch => !coversChar(font, ch)) : chars);
  }
  return (await Promise.all(jobs.values())).filter(Boolean).join('\n');
}
