import { memo } from 'react';
import type { SlideElement } from '../../../model/types';
import type { ShapeInfo } from '../../../render/shapes';
import { t, tl } from '../../../ui';
import { GROUP_LABELS, searchShapes } from '../shapeSearch';
import { ShapeIcon } from '../topbar/ToolButtons';
import { dropAt, useDragOut } from './dragInsert';

/** All shapes by group. With `make`, tiles can also be dragged onto the slide. */
export function ShapeGrid({ query = '', onPick, make, selected }: { query?: string; onPick(preset: string): void; make?(preset: string): SlideElement; selected?: string }) {
  const found = searchShapes(query);
  if (query.trim()) return <div className="ip-shapes">{found.map(s => <Tile key={s.id} shape={s} onPick={onPick} make={make} selected={selected === s.id} />)}</div>;
  const groups = [...new Set(found.map(s => s.group))];
  // One-shape groups sit with their neighbours instead of under a heading of their own.
  const joined = groups.filter(g => g !== 'polygon');
  return joined.map(g => (
    <section key={g} className="ip-group">
      <h3>{g === 'star' ? t('Stars and polygons', 'ดาวและรูปหลายเหลี่ยม') : tl(GROUP_LABELS[g])}</h3>
      <div className="ip-shapes">{found.filter(s => s.group === g || (g === 'star' && s.group === 'polygon')).map(s => <Tile key={s.id} shape={s} onPick={onPick} make={make} selected={selected === s.id} />)}</div>
    </section>
  ));
}

const Tile = memo(function Tile({ shape, onPick, make, selected }: { shape: ShapeInfo; onPick(preset: string): void; make?(preset: string): SlideElement; selected: boolean }) {
  const drag = useDragOut(at => { if (make) dropAt(make(shape.id), at); });
  return (
    <button type="button" className={`ip-shape${selected ? ' is-selected' : ''}`} aria-label={tl(shape.label)} title={tl(shape.label)} aria-pressed={selected || undefined}
      {...(make ? drag : {})} onClick={() => onPick(shape.id)}><ShapeIcon preset={shape.id} size={36} ratio={shape.aspect ?? 1.35} /></button>
  );
});
