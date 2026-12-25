import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { DEFAULT_THEME, makeDeck, makeSlide, solid } from '../model/factory';
import { luminance } from '../model/color';
import type { AssetMeta, Color, Deck, Id, Paint, Rect, Slide, SlideElement, TextBody, TextElement } from '../model/types';
import { capText, LIMITS, validateDeck } from '../model/validate';
import type { Mat } from '../model/transform';
import { multiply, walk } from '../model/transform';
import { TextLayout } from './pdf/layout';
import { clipped, imageElement, mergeOutlines, mergeSmall, pathElement, rulesOf } from './pdf/objects';
import { defaultCanvasMaker, encodeImage, encodePage, type AnyCanvas, type CanvasMaker } from './pdf/raster';
import { unreadable } from './pdf/thai';
import { walkPage, type Drawing, type PageArt, type Placed } from './pdf/walk';
import { defaultAddImage, ImportError, MAX_SLIDES, NoteLog, type ImportDeps, type ImportProgress, type ImportResult } from './types';

export type PdfMode = 'editable' | 'pictures';
type Pdfjs = typeof import('pdfjs-dist');

export interface PdfDeps extends ImportDeps {
  /** The pdf.js library, for places without a browser. */
  loadPdfjs?: () => Promise<Pdfjs>;
  /** Extra options for getDocument. */
  options?: Record<string, unknown>;
  createCanvas?: CanvasMaker;
}

const DECK_WIDTH = 1280;
const MAX_BYTES = 400 * 1024 * 1024;
/** Beyond these a page's line art is a picture, not something anyone edits piece by piece. */
const MAX_DRAWN = 400, MAX_NODES = 12_000;
/** Cutting paths to their clip is slow, so only the first ones on a page are cut. */
const MAX_CUTS = 60;
const PICTURE_WIDTH = 2560, MAX_SIDE = 4096;

/** Addresses of files that pdf.js asks for by name: character maps, standard fonts and picture decoders. Fetched only when a PDF needs them. */
const EXTRA_FILES = import.meta.glob<string>([
  '../../node_modules/pdfjs-dist/cmaps/*.bcmap', '../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', '../../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm',
], { query: '?url&no-inline', import: 'default', eager: true });
const FOLDERS: Record<string, string> = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' };

class ExtraFiles {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = EXTRA_FILES[`../../node_modules/pdfjs-dist/${FOLDERS[kind]}/${filename}`];
    if (!url) throw new Error(`Unknown file: ${filename}`);
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`Unable to load ${filename}`);
    return new Uint8Array(await answer.arrayBuffer());
  }
}

async function browserPdfjs(): Promise<Pdfjs> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  return pdfjs;
}

async function open(pdfjs: Pdfjs, file: Blob, deps: PdfDeps) {
  if (file.size > MAX_BYTES) throw new ImportError('too-large');
  const data = new Uint8Array(await file.arrayBuffer());
  const known = new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-');
  if (!known) throw new ImportError('not-a-pdf');
  const task = pdfjs.getDocument({
    data, fontExtraProperties: true, isEvalSupported: false, enableXfa: false, stopAtErrors: false, verbosity: 0, maxImageSize: 100_000_000,
    cMapPacked: true, useWorkerFetch: false, BinaryDataFactory: ExtraFiles, ...deps.options,
  } as Parameters<Pdfjs['getDocument']>[0]);
  try { return { task, doc: await task.promise }; } catch (error) {
    await task.destroy().catch(() => { /* already failed */ });
    if (error instanceof Error && error.name === 'PasswordException') throw new ImportError('encrypted');
    throw new ImportError('damaged', error instanceof Error ? error.message : undefined);
  }
}

/** Shared by all pages of one import. */
interface Job {
  pdfjs: Pdfjs; doc: PDFDocumentProxy; log: NoteLog; size: { w: number; h: number }; assets: Record<Id, AssetMeta>; canvas?: CanvasMaker;
  store(blob: Blob, name: string): Promise<AssetMeta | null>;
  pictures: Map<string, Promise<AssetMeta | null>>;
  visible(group: unknown): boolean;
}

/** Scales a page into the slide, centred when its shape differs from the first page's. */
function pageFrame(page: PDFPageProxy, size: { w: number; h: number }) {
  const plain = page.getViewport({ scale: 1 }), scale = Math.min(size.w / plain.width, size.h / plain.height);
  const view = page.getViewport({ scale }), dx = (size.w - view.width) / 2, dy = (size.h - view.height) / 2;
  return { scale, dx, dy, base: multiply([1, 0, 0, 1, dx, dy], view.transform as Mat) };
}

async function renderPage(job: Job, page: PDFPageProxy, skip?: Set<number>): Promise<AssetMeta | null> {
  if (!job.canvas) return null;
  const { size } = job, frame = pageFrame(page, size), k = Math.min(PICTURE_WIDTH / size.w, MAX_SIDE / Math.max(size.w, size.h));
  const w = Math.round(size.w * k), h = Math.round(size.h * k), canvas: AnyCanvas = job.canvas(w, h);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  await page.render({
    canvas: null, canvasContext: ctx, viewport: page.getViewport({ scale: frame.scale * k, offsetX: frame.dx * k, offsetY: frame.dy * k }), background: 'rgba(0,0,0,0)', annotationMode: 0,
    ...(skip ? { operationsFilter: (i: number) => !skip.has(i) } : {}),
  } as Parameters<PDFPageProxy['render']>[0]).promise;
  const meta = await job.store(await encodePage(canvas), `page-${page.pageNumber}`);
  canvas.width = canvas.height = 1;
  return meta;
}

const pictureBackground = (meta: AssetMeta): Paint => ({ type: 'image', assetId: meta.id, fit: 'stretch', opacity: 1 });

async function drawnElements(job: Job, page: number, art: PageArt): Promise<{ elements: { el: SlideElement; op: number }[]; background?: Paint }> {
  const slide: Rect = { x: 0, y: 0, ...job.size }, elements: { el: SlideElement; op: number }[] = [];
  let background: Paint | undefined, cuts = 0;
  const covers = (d: Drawing) => d.bounds.x <= 1 && d.bounds.y <= 1 && d.bounds.x + d.bounds.w >= slide.w - 1 && d.bounds.y + d.bounds.h >= slide.h - 1;
  for (const d of art.drawn) {
    if (d.kind === 'path') {
      // Whatever a page paints over all of itself first is its background.
      if (!elements.length && covers(d) && d.subpaths.length === 1 && d.subpaths[0].nodes.length <= 5 && !d.stroke && !d.blend && (d.fill.type !== 'solid' || d.fill.color.length === 7)) { background = d.fill; continue; }
      const made = pathElement(d), el = made && cuts < MAX_CUTS ? await clipped(d, made) : made;
      if (el !== made) cuts++;
      if (el) elements.push({ el, op: d.op });
      continue;
    }
    const meta = await pictureOf(job, d);
    if (!meta) { job.log.add(page, 'picture-unsupported'); continue; }
    const el = imageElement(d, meta.id, slide);
    if (el) elements.push({ el, op: d.op });
  }
  return { elements, background };
}

function pictureOf(job: Job, d: Placed): Promise<AssetMeta | null> {
  // Names of pictures are only unique within a page, unless they are shared by the document.
  const { key } = d.source, known = job.pictures.get(key);
  if (known) return known;
  const made = encodeImage(d.source, job.canvas).then(blob => (blob ? job.store(blob, `picture-${job.pictures.size}`) : null)).catch(() => null);
  job.pictures.set(key, made);
  return made;
}

interface LinkNote { subtype?: string; url?: string; unsafeUrl?: string; rect?: number[]; dest?: unknown; action?: string }

/** Links lie in their own layer. Each goes to the smallest element under it. */
async function addLinks(page: PDFPageProxy, base: Mat, elements: SlideElement[]): Promise<void> {
  for (const a of await page.getAnnotations() as LinkNote[]) {
    if (a.subtype !== 'Link' || !a.rect || !a.url || !/^(https?:|mailto:)/i.test(a.url) || a.url.length > LIMITS.url) continue;
    const [x0, y0, x1, y1] = a.rect, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const p = { x: base[0] * cx + base[2] * cy + base[4], y: base[1] * cx + base[3] * cy + base[5] };
    const under = elements.filter(e => e.type !== 'line' && p.x >= e.x && p.x <= e.x + e.w && p.y >= e.y && p.y <= e.y + e.h);
    const best = under.reduce<SlideElement | undefined>((m, e) => (!m || e.w * e.h < m.w * m.h ? e : m), undefined);
    if (best && !best.link) best.link = { type: 'url', url: a.url };
  }
}

async function editableSlide(job: Job, page: PDFPageProxy): Promise<Slide> {
  const number = page.pageNumber, { base } = pageFrame(page, job.size);
  // Only pictures of the whole document keep their names from page to page.
  for (const key of job.pictures.keys()) if (!key.startsWith('g_')) job.pictures.delete(key);
  const art = await walkPage(page, job.pdfjs.OPS, base, job.visible);
  const letters = art.chunks.map(c => c.text).join('');
  if (letters && unreadable(letters) > 0.25) {
    const picture = await renderPage(job, page);
    if (picture) { job.log.add(number, 'page-as-picture'); return makeSlide({ background: pictureBackground(picture) }); }
  }
  const layout = new TextLayout((from, to) => job.log.add(number, 'font-replaced', `${from} → ${to}`));
  if (art.drawn.length < MAX_DRAWN * 20) art.drawn = mergeSmall(mergeOutlines(art.drawn));
  const texts = layout.build(art.chunks, rulesOf(art.drawn));
  const nodes = art.drawn.reduce((n, d) => n + (d.kind === 'path' ? d.subpaths.reduce((m, s) => m + s.nodes.length, 0) : 1), 0);

  let background: Paint | undefined, elements: { el: SlideElement; op: number }[] = [];
  const heavy = art.complex > 0 || art.drawn.length > MAX_DRAWN || nodes > MAX_NODES;
  const picture = heavy ? await renderPage(job, page, art.textOps) : null;
  if (picture) { background = pictureBackground(picture); job.log.add(number, 'vector-background'); } else {
    const drawn = await drawnElements(job, number, heavy ? { ...art, drawn: art.drawn.slice(0, MAX_DRAWN) } : art);
    ({ background, elements } = drawn);
    if (heavy) job.log.add(number, 'shape-simplified');
  }
  const all = [...elements, ...texts].sort((a, b) => a.op - b.op).map(e => e.el);
  if (all.length > LIMITS.elementsPerSlide) { job.log.add(number, 'elements-limit'); all.length = LIMITS.elementsPerSlide; }
  centreLone(all, job.size.w);
  await addLinks(page, base, all).catch(() => { /* links are a bonus */ });
  return makeSlide({ name: nameOf(all), background: background ?? solid('#ffffff'), elements: all });
}

/** A line in the middle of the page stays in the middle when its font changes width. */
function centreLone(elements: SlideElement[], width: number): void {
  for (const el of elements) {
    if (el.type !== 'text' || el.rotation || el.text.paragraphs.length !== 1 || el.text.wrap) continue;
    if (Math.abs(el.x + el.w / 2 - width / 2) < 3 && el.text.paragraphs[0].bullet.type === 'none') el.text.paragraphs[0].align = 'center';
  }
}

function nameOf(elements: SlideElement[]): string {
  const texts = elements.filter((e): e is TextElement => e.type === 'text');
  const largest = texts.reduce<TextElement | undefined>((m, e) => (!m || e.text.style.size > m.text.style.size * 1.05 ? e : m), undefined);
  return capText(largest?.text.paragraphs.map(p => p.runs.map(r => r.text).join('')).join(' ') ?? '', 80);
}

/** The colour and font most of the text uses become the theme's, so the whole deck can be restyled at once. */
function settleTheme(deck: Deck): void {
  const colors = new Map<Color, number>(), fonts = new Map<string, number>(), bodies: TextBody[] = [];
  const add = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) ?? 0) + n);
  for (const s of deck.slides) {
    walk(s.elements, el => {
      if (el.type !== 'text') return;
      bodies.push(el.text);
      const n = el.text.paragraphs.reduce((m, p) => m + p.runs.reduce((k, r) => k + r.text.length, 0), 0);
      add(colors, el.text.style.color, n);
      add(fonts, el.text.style.font, n);
    });
  }
  const top = (map: Map<string, number>) => [...map].reduce<[string, number] | undefined>((a, b) => (!a || b[1] > a[1] ? b : a), undefined)?.[0];
  const font = top(fonts), color = top(colors), grounds = new Set(deck.slides.map(s => (s.background.type === 'solid' ? s.background.color : '')));
  const bg = grounds.size === 1 ? [...grounds][0] : '#ffffff';
  deck.theme = structuredClone(DEFAULT_THEME);
  deck.theme.name = 'PDF';
  if (font) deck.theme.fonts = { heading: font, body: font };
  deck.theme.colors.bg = /^#[0-9a-f]{6}$/i.test(bg) ? bg : '#ffffff';
  const usable = color && /^#[0-9a-f]{6}$/i.test(color) && Math.abs(luminance(color) - luminance(deck.theme.colors.bg)) > 0.3;
  deck.theme.colors.text = usable ? color : luminance(deck.theme.colors.bg) > 0.4 ? '#000000' : '#ffffff';
  for (const s of deck.slides) if (s.background.type === 'solid' && s.background.color === deck.theme.colors.bg) s.background = solid('@bg');
  for (const b of bodies) {
    for (const style of [b.style, ...b.paragraphs.flatMap(p => p.runs.flatMap(r => r.style ?? []))]) {
      if (style.font === font) style.font = '@body';
      if (style.color === deck.theme.colors.text) style.color = '@text';
    }
  }
}

async function titleOf(file: Blob, doc: PDFDocumentProxy): Promise<string> {
  const name = 'name' in file && typeof file.name === 'string' ? file.name.replace(/\.[^.]{1,5}$/, '').trim() : '';
  if (name) return capText(name, LIMITS.title);
  const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: unknown } | undefined;
  return typeof info?.Title === 'string' ? capText(info.Title, LIMITS.title) : '';
}

/**
 * Reads a PDF. 'editable' rebuilds text, pictures and shapes; 'pictures' makes one picture of each page.
 * Throws ImportError when the file as a whole cannot be read.
 */
export async function importPdf(file: Blob, mode: PdfMode, onProgress?: ImportProgress, deps: PdfDeps = {}): Promise<ImportResult> {
  onProgress?.(0);
  const pdfjs = await (deps.loadPdfjs ?? browserPdfjs)();
  const { task, doc } = await open(pdfjs, file, deps);
  const stop = () => { void task.destroy().catch(() => undefined); };
  if (deps.signal?.aborted) stop(); else deps.signal?.addEventListener('abort', stop);
  try {
    const log = new NoteLog(), assets: Record<Id, AssetMeta> = {}, addImage = deps.addImage ?? defaultAddImage;
    if (!doc.numPages) throw new ImportError('empty');
    const count = Math.min(doc.numPages, MAX_SLIDES);
    if (doc.numPages > count) log.add(0, 'slides-limit', String(doc.numPages));
    const first = (await doc.getPage(1).catch(() => { throw new ImportError('damaged'); })).getViewport({ scale: 1 });
    const size = { w: DECK_WIDTH, h: Math.min(20_000, Math.max(16, Math.round((first.height / first.width) * DECK_WIDTH * 100) / 100)) };
    const layers = await doc.getOptionalContentConfig().catch(() => null);
    const job: Job = {
      pdfjs, doc, log, size, assets, canvas: deps.createCanvas ?? defaultCanvasMaker(), pictures: new Map(),
      visible: group => { try { return layers?.isVisible(group as never) ?? true; } catch { return true; } },
      store: async (blob, name) => {
        if (Object.keys(assets).length >= LIMITS.assets) return null;
        try { const meta = await addImage(blob, name); assets[meta.id] = meta; return meta; } catch { return null; }
      },
    };

    const slides: Slide[] = [];
    for (let n = 1; n <= count; n++) {
      try {
        const page = await doc.getPage(n);
        if (mode === 'editable') slides.push(await editableSlide(job, page));
        else {
          const picture = await renderPage(job, page);
          if (!picture) throw new Error('canvas');
          slides.push(makeSlide({ background: pictureBackground(picture) }));
        }
        page.cleanup();
      } catch (error) {
        deps.signal?.throwIfAborted();
        log.add(n, 'slide-skipped', error instanceof Error ? error.message : undefined);
        slides.push(makeSlide({ background: solid('#ffffff') }));
      }
      onProgress?.(n / count);
      // Lets the page redraw its progress bar.
      await new Promise(resolve => { setTimeout(resolve); });
      deps.signal?.throwIfAborted();
    }
    const deck = makeDeck({ title: await titleOf(file, doc), size, slides, assets });
    settleTheme(deck);
    return { deck: validateDeck(deck), notes: log.notes };
  } finally { deps.signal?.removeEventListener('abort', stop); await task.destroy().catch(() => { /* nothing left to free */ }); }
}
