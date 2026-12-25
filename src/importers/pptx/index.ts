import { defaultSettings, makeDeck, makeSlide, uid } from '../../model/factory';
import type { AssetMeta, Id, Slide } from '../../model/types';
import { capText, LIMITS, validateDeck } from '../../model/validate';
import { defaultAddImage, endsImport, ImportError, MAX_SLIDES, NoteLog, stepper, type ImportDeps, type ImportProgress, type ImportResult } from '../types';
import type { Job } from './context';
import { Package } from './package';
import { masterOf, readMaster, readSlide, type Master } from './slide';
import { readListStyle } from './textStyle';
import { deckTheme } from './theme';
import { attr, bool, child, children, local, num, textOf } from './xml';

const DECK_WIDTH = 1280;
const PRESENTATION = 'ppt/presentation.xml';

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp',
  dib: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', avif: 'image/avif', heic: 'image/heic',
};

/** Stores each picture part once and remembers the ones that cannot be shown. */
function pictureStore(pkg: Package, log: NoteLog, assets: Record<Id, AssetMeta>, addImage: NonNullable<ImportDeps['addImage']>): Job['picture'] {
  const known = new Map<string, Promise<AssetMeta | null>>(), complex = new Set<string>();
  const store = async (part: string): Promise<AssetMeta | null> => {
    const name = part.slice(part.lastIndexOf('/') + 1), mime = MIME[name.split('.').pop()?.toLowerCase() ?? ''];
    const bytes = mime ? pkg.bytes(part) : undefined;
    if (!bytes?.length || Object.keys(assets).length >= LIMITS.assets) return null;
    try {
      const meta = await addImage(new Blob([bytes.slice()], { type: mime }), name);
      assets[meta.id] = meta;
      return meta;
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'too-complex') complex.add(part);
      return null;
    }
  };
  return async (part, slide) => {
    let job = known.get(part);
    if (!job) known.set(part, job = store(part));
    const meta = await job;
    if (!meta) log.add(slide, complex.has(part) ? 'picture-complex' : pkg.has(part) ? 'picture-unsupported' : 'picture-missing', part.split('.').pop()?.toUpperCase());
    return meta;
  };
}

function titleOf(file: Blob, pkg: Package): string {
  const name = 'name' in file && typeof file.name === 'string' ? file.name.replace(/\.[^.]{1,5}$/, '').trim() : '';
  const stored = textOf(child(pkg.xml('docProps/core.xml'), 'title')).trim();
  return capText(name || (/^(?:PowerPoint Presentation|งานนำเสนอ PowerPoint)$/i.test(stored) ? '' : stored), LIMITS.title);
}

/** Reads a PowerPoint file into an editable deck. Throws ImportError when the file as a whole cannot be read. */
export async function importPptx(file: Blob, onProgress?: ImportProgress, deps: ImportDeps = {}): Promise<ImportResult> {
  onProgress?.(0);
  const step = stepper(deps.signal), pkg = await Package.open(file, step);
  const main = pkg.relOfType('', 'officeDocument')?.target ?? PRESENTATION;
  const root = pkg.xml(main);
  if (!root) throw new ImportError(pkg.has(main) ? 'damaged' : 'not-a-pptx');
  if (local(root) !== 'presentation') throw new ImportError('not-a-pptx');

  const log = new NoteLog();
  // Each slide has a part of its own. One that is listed again is not read again.
  const listed = [...new Set(children(child(root, 'sldIdLst'), 'sldId').map(s => pkg.rel(main, attr(s, 'r:id'))).filter(r => r?.type === 'slide' && !r.external).map(r => r!.target))];
  const parts = listed.slice(0, MAX_SLIDES);
  if (!parts.length) throw new ImportError('empty');
  if (listed.length > parts.length) log.add(0, 'slides-limit', String(listed.length));
  if (child(root, 'embeddedFontLst')) log.add(0, 'embedded-font');

  const sldSz = child(root, 'sldSz'), cx = Math.max(1, num(sldSz, 'cx') ?? 12_192_000), cy = Math.max(1, num(sldSz, 'cy') ?? 6_858_000);
  const scale = DECK_WIDTH / cx, size = { w: DECK_WIDTH, h: Math.min(20_000, Math.max(16, Math.round(cy * scale * 100) / 100)) };

  const masters = new Map<string, Master>(), first = readMaster({ pkg }, masterOf({ pkg }, parts[0]).master, masters);
  const theme = deckTheme(first.theme, first.map ?? { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' });
  const assets: Record<Id, AssetMeta> = {}, morphKeys = new Map<string, Id>();
  const styles = pkg.relOfType(main, 'tableStyles'), props = pkg.relOfType(main, 'presProps');
  const job: Job = {
    pkg, log, scale, size, theme, assets, picture: pictureStore(pkg, log, assets, deps.addImage ?? defaultAddImage),
    slideIds: new Map(parts.map(p => [p, uid()])), defaults: readListStyle(child(root, 'defaultTextStyle')),
    tableStyles: new Map(children(styles ? pkg.xml(styles.target) : null, 'tblStyle').map(s => [attr(s, 'styleId') ?? '', s])),
    morphKey: raw => { let id = morphKeys.get(raw); if (!id) morphKeys.set(raw, id = uid()); return id; }, step,
  };

  const slides: Slide[] = [];
  for (const [i, part] of parts.entries()) {
    const id = job.slideIds.get(part)!;
    try {
      slides.push(await readSlide(job, part, i + 1, id, masters));
    } catch (error) {
      if (endsImport(error)) throw error;
      pkg.forget(part);
      // An empty slide keeps its place, so numbers and links still fit the original.
      log.add(i + 1, 'slide-skipped', error instanceof Error ? error.message : undefined);
      slides.push(makeSlide({ id }));
    }
    onProgress?.((i + 1) / parts.length);
    // Lets the page redraw its progress bar between slides.
    await new Promise(resolve => { setTimeout(resolve); });
    deps.signal?.throwIfAborted();
  }

  const loop = bool(child(props ? pkg.xml(props.target) : null, 'showPr'), 'loop') === true;
  const deck = makeDeck({ title: titleOf(file, pkg), size, theme, slides, assets, settings: { ...defaultSettings(), loop } });
  return { deck: validateDeck(deck), notes: log.notes };
}
