import type { SlideElement } from '../../model/types';
import { makeGroup, makeImage } from '../../model/factory';
import { drawChart } from './chart';
import { note, type Ctx } from './context';
import { storeBlip } from './fill';
import { inherited, placeholderOf, readBox, type Frame, type Placed } from './place';
import { readTree, standIn } from './shapes';
import { readTable } from './table';
import { attr, child, descendants, path } from './xml';

/** Charts, tables, SmartArt and embedded objects. */
export async function readGraphicFrame(ctx: Ctx, el: Element, frame: Frame, name: string): Promise<SlideElement | null> {
  const box = readBox(child(el, 'xfrm'), frame)
    ?? inherited(ctx, placeholderOf(el)).map(p => readBox(path(p, 'spPr', 'xfrm'), frame)).findLast(b => b !== null) ?? null;
  const data = path(el, 'graphic', 'graphicData');
  if (!box || !data) return null;
  const kind = (attr(data, 'uri') ?? '').split('/').pop()?.toLowerCase() ?? '';

  if (kind === 'table') {
    const table = child(data, 'tbl');
    return table ? readTable(ctx, table, box) : null;
  }
  if (kind === 'chart') {
    const target = ctx.job.pkg.rel(ctx.part, attr(child(data, 'chart'), 'r:id'));
    const drawn = target && !target.external ? await drawChart(ctx, target.target, box) : null;
    if (target) ctx.job.pkg.forget(target.target);
    if (drawn) { note(ctx, 'chart-drawn', name); return drawn; }
    note(ctx, 'chart', name);
    return standIn(box, name || 'Chart');
  }
  if (kind === 'diagram') {
    const drawn = await readDiagram(ctx, data, box);
    if (drawn) return drawn;
    note(ctx, 'smartart', name);
    return standIn(box, name || 'SmartArt');
  }
  // Embedded files carry a picture of themselves.
  const picture = descendants(data, 'pic').next().value as Element | undefined;
  const stored = picture && await storeBlip(ctx, child(picture, 'blipFill'));
  const code = kind === 'ole' ? 'ole-object' : 'content-unsupported';
  note(ctx, code, name || kind);
  if (!stored) return standIn(box, name || 'Object');
  const { crop } = stored.info;
  return makeImage(stored.assetId, box.x, box.y, Math.max(1, box.w), Math.max(1, box.h), {
    rotation: box.rotation, crop: { x: crop.l, y: crop.t, w: Math.max(0.001, 1 - crop.l - crop.r), h: Math.max(0.001, 1 - crop.t - crop.b) },
  });
}

/** PowerPoint stores a drawing of every SmartArt beside its data. The data names the drawing's relationship. */
async function readDiagram(ctx: Ctx, data: Element, box: Placed): Promise<SlideElement | null> {
  const { pkg } = ctx.job;
  const model = pkg.rel(ctx.part, attr(child(data, 'relIds'), 'r:dm'));
  const root = model && !model.external ? pkg.xml(model.target) : null;
  const ext = root ? descendants(root, 'dataModelExt').next().value as Element | undefined : undefined;
  let drawing = pkg.rel(ctx.part, attr(ext, 'relId'));
  if (!drawing && model) {
    // Files without the pointer still number both parts alike.
    const number = /(?<!\d)(\d+)\.xml$/.exec(model.target)?.[1];
    drawing = [...pkg.rels(ctx.part).values()].find(r => r.type === 'diagramDrawing' && (!number || r.target.endsWith(`drawing${number}.xml`)));
  }
  const tree = drawing && !drawing.external ? child(pkg.xml(drawing.target), 'spTree') : undefined;
  if (!drawing || !tree) return null;
  const frame: Frame = { ox: 0, oy: 0, sx: ctx.job.scale, sy: ctx.job.scale };
  const kids = await readTree({ ...ctx, part: drawing.target, ids: new Map() }, tree, frame, 1);
  for (const rel of [model, drawing]) if (rel) pkg.forget(rel.target);
  return kids.length ? makeGroup(kids, box.x, box.y, Math.max(1, box.w), Math.max(1, box.h), { rotation: box.rotation }) : null;
}
