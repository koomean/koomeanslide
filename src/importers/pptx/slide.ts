import { makeSlide, solid, uid } from '../../model/factory';
import type { Id, Paint, Slide, SlideElement } from '../../model/types';
import { capText, LIMITS } from '../../model/validate';
import { ColorReader, readColorMap } from './color';
import { note, type Ctx, type Job } from './context';
import { fillElement, readFill } from './fill';
import { placeholderOf, slideFrame } from './place';
import { readTree, slideTitle } from './shapes';
import { plainText } from './text';
import { readTheme, type ThemeData } from './theme';
import { readTiming } from './timing';
import { readTransition } from './transition';
import { attr, bool, child, children, local, num, path } from './xml';

/** A master with its theme, shared by the slides that use it. */
export interface Master { part: string; root: Element | null; theme: ThemeData; map: Record<string, string> | null }

export function readMaster(job: Pick<Job, 'pkg'>, part: string | undefined, known: Map<string, Master>): Master {
  const key = part ?? '';
  const hit = known.get(key);
  if (hit) return hit;
  const root = part ? job.pkg.xml(part) : null;
  const theme = part ? job.pkg.relOfType(part, 'theme') : undefined;
  const made: Master = { part: key, root, theme: readTheme(theme ? job.pkg.xml(theme.target) : null), map: readColorMap(child(root, 'clrMap')) };
  known.set(key, made);
  return made;
}

export function masterOf(job: Pick<Job, 'pkg'>, slidePart: string): { layout?: string; master?: string } {
  const layout = job.pkg.relOfType(slidePart, 'slideLayout')?.target;
  return { layout, master: layout ? job.pkg.relOfType(layout, 'slideMaster')?.target : undefined };
}

/** undefined means this part leaves the background to the one it is based on. */
async function readBackground(ctx: Ctx, root: Element | null | undefined): Promise<Paint | undefined> {
  const bg = path(root, 'cSld', 'bg');
  const own = child(bg, 'bgPr'), ref = child(bg, 'bgRef');
  const tint = ctx.colors.within(ref), index = num(ref, 'idx') ?? 0;
  const el = fillElement(own) ?? (index > 1000 ? ctx.theme.backgrounds[index - 1001] : ctx.theme.fills[index - 1]);
  if (!own && !ref) return undefined;
  const paint = await readFill(ctx, el, tint);
  if (paint.type === 'image' && paint.fit === 'stretch') {
    // A crop or an overhang means the picture was made to cover the slide in its own proportions.
    const shaped = [child(el, 'srcRect'), path(el, 'stretch', 'fillRect')].some(r => ['l', 't', 'r', 'b'].some(k => num(r, k)));
    return shaped ? { ...paint, fit: 'cover' } : paint;
  }
  return paint.type === 'none' ? undefined : paint;
}

function readNotes(job: Job, part: string): string {
  const rel = job.pkg.relOfType(part, 'notesSlide');
  if (!rel || rel.external) return '';
  const shapes = children(path(job.pkg.xml(rel.target), 'cSld', 'spTree'), 'sp');
  const body = shapes.find(s => attr(placeholderOf(s), 'type') === 'body');
  const text = plainText(child(body, 'txBody'));
  job.pkg.forget(rel.target);
  return capText(text, LIMITS.notes);
}

export function* walk(elements: SlideElement[]): Generator<SlideElement> {
  for (const el of elements) { yield el; if (el.type === 'group') yield* walk(el.children); }
}

/** @param number 1-based */
export async function readSlide(job: Job, part: string, number: number, id: Id, masters: Map<string, Master>): Promise<Slide> {
  const root = job.pkg.xml(part);
  if (!root || local(root) !== 'sld') throw new Error('not a slide');
  const from = masterOf(job, part);
  const layout = from.layout ? job.pkg.xml(from.layout) : null, master = readMaster(job, from.master, masters);
  for (const shared of [from.layout, from.master]) job.pkg.again(shared);

  const layoutMap = readColorMap(path(layout, 'clrMapOvr', 'overrideClrMapping')) ?? master.map;
  const ownMap = readColorMap(path(root, 'clrMapOvr', 'overrideClrMapping')) ?? layoutMap;
  const colors = (map: Record<string, string> | null) => new ColorReader(master.theme.colors, map, job.theme.colors);
  const shared = {
    job, slide: number, theme: master.theme, budget: { left: LIMITS.elementsPerSlide }, layout: layout ?? undefined, master: master.root ?? undefined,
    textStyles: child(master.root, 'txStyles'),
  };
  const ctx: Ctx = { ...shared, part, colors: colors(ownMap), origin: 'slide', ids: new Map() };
  const layoutCtx: Ctx = { ...shared, part: from.layout ?? '', colors: colors(ownMap), origin: 'layout', ids: new Map() };
  const masterCtx: Ctx = { ...shared, part: master.part, colors: colors(ownMap), origin: 'master', ids: new Map() };

  const background = await readBackground(ctx, root) ?? await readBackground(layoutCtx, layout) ?? await readBackground(masterCtx, master.root) ?? solid('@bg');
  for (const c of [ctx, layoutCtx, masterCtx]) c.background = background;

  const elements: SlideElement[] = [];
  const frame = slideFrame(ctx), tree = (r: Element | null | undefined) => path(r, 'cSld', 'spTree');
  const showLayout = bool(root, 'showMasterSp') !== false;
  if (showLayout && bool(layout, 'showMasterSp') !== false) elements.push(...await readTree(masterCtx, tree(master.root), frame));
  if (showLayout) elements.push(...await readTree(layoutCtx, tree(layout), frame));
  elements.push(...await readTree(ctx, tree(root), frame));

  const byId = new Map<Id, SlideElement>(), keys = new Set<string>();
  for (const el of walk(elements)) {
    byId.set(el.id, el);
    if (keys.has(el.morphKey)) el.morphKey = uid();
    keys.add(el.morphKey);
  }

  let animations: Slide['animations'] = [];
  try { animations = readTiming(ctx, child(root, 'timing'), byId).slice(0, LIMITS.animationsPerSlide); } catch { note(ctx, 'animation-skipped'); }
  const slide = makeSlide({
    id, name: capText(slideTitle(tree(root)) || attr(child(root, 'cSld'), 'name') || '', LIMITS.name), background, elements, animations,
    transition: readTransition(ctx, child(root, 'transition')), notes: readNotes(job, part), hidden: bool(root, 'show') === false,
  });
  job.pkg.forget(part);
  return slide;
}
