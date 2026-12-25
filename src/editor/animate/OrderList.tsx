import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ArrowDown, ArrowUp, Ellipsis, ListFilter, MousePointerClick, Play } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Id } from '../../model/types';
import { ContextMenu, IconButton, Menu, Section, t } from '../../ui';
import { useEditor } from '../store';
import { pickAnims, pickFrom, removePicked } from './commands';
import { editAnimations, namesOf, timingOf, useSlide } from './facts';
import { CLASS_ICONS, classColor, effectName, seconds, sectionName } from './labels';
import { type Section as Stretch, sectionsOf } from './layout';
import { animMenu } from './menu';
import { moveInList, moveStep, NEW_CLICK } from './moves';
import { playPreview } from './preview';
import type { Slot } from './timing';
import { setAnimUi } from './ui';

const HEAD = 'step:';

/** The slide's animations in play order, grouped by what starts them. */
export function OrderList({ tall }: { tall?: boolean }) {
  const slide = useSlide(), picked = useEditor(s => s.selectedAnims), selection = useEditor(s => s.selection);
  const [only, setOnly] = useState(false), [dragging, setDragging] = useState<Id | null>(null), body = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const groups = useMemo(() => {
    if (!slide) return [];
    const { slots, tl } = timingOf(slide), byTrack = new Map<string, Slot[]>();
    for (const s of slots) { const g = byTrack.get(s.track); if (g) g.push(s); else byTrack.set(s.track, [s]); }
    return sectionsOf(tl, 0.1).map(section => ({ section, slots: byTrack.get(section.track) ?? [] })).filter(g => g.slots.length);
  }, [slide]);
  const filtering = only && selection.length > 0;
  const shown = useMemo(() => (filtering ? groups.map(g => ({ ...g, slots: g.slots.filter(s => selection.includes(s.anim.target)) })).filter(g => g.slots.length) : groups), [groups, filtering, selection]);
  const flat = useMemo(() => shown.flatMap(g => [HEAD + g.section.track, ...g.slots.map(s => s.anim.id)]), [shown]);
  const order = useMemo(() => flat.filter(id => !id.startsWith(HEAD)), [flat]);

  const lead = picked.at(-1);
  useEffect(() => { if (lead && !dragging) body.current?.querySelector(`[data-anim="${lead}"]`)?.scrollIntoView({ block: 'nearest' }); }, [lead, dragging]);
  if (!slide || !groups.length) return null;
  const names = namesOf(slide), selected = new Set(selection), clicks = groups.filter(g => g.section.kind === 'click').length;

  const drop = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const id = String(active.id), target = over && String(over.id);
    if (!target || target === id) return;
    const moved = picked.includes(id) ? picked : [id], all = [...flat, HEAD + NEW_CLICK];
    const from = all.indexOf(id), to = all.indexOf(target);
    all.splice(to, 0, ...all.splice(from, 1));
    const rest = all.filter(x => x === id || !moved.includes(x)), at = rest.indexOf(id), head = rest.slice(0, at).findLast(x => x.startsWith(HEAD));
    // Above the first heading there is nothing to join, so the animation opens the first group.
    const track = head ? head.slice(HEAD.length) : groups[0].section.track, above = rest[at - 1];
    const group = (groups.find(g => g.section.track === track)?.slots ?? []).filter(s => !moved.includes(s.anim.id));
    editAnimations(s => moveInList(s, moved, track, above && above !== head ? group.findIndex(x => x.anim.id === above) + 1 : 0));
    pickAnims([...moved]);
  };
  return (
    <Section title={t('Play order', 'ลำดับการเล่น')} actions={<span className="an-actions">
      {selection.length > 0 && <IconButton size="s" icon={ListFilter} active={only} label={t('Only the selected elements', 'เฉพาะวัตถุที่เลือก')} onClick={() => setOnly(!only)} />}
      <IconButton size="s" icon={Play} label={t('Play the slide', 'เล่นสไลด์นี้')} onClick={() => playPreview()} />
    </span>}>
      {filtering && !shown.length && <p className="an-none">{t('The selected elements have no animations yet.', 'วัตถุที่เลือกยังไม่มีแอนิเมชัน')}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={e => setDragging(String(e.active.id))} onDragCancel={() => setDragging(null)} onDragEnd={drop}
        accessibility={{ screenReaderInstructions: { draggable: t('Press Space to pick up, arrow keys to move, Space to drop, Escape to cancel.', 'กด Space เพื่อหยิบ ปุ่มลูกศรเพื่อเลื่อน Space เพื่อวาง Escape เพื่อยกเลิก') } }}>
        <SortableContext items={dragging ? [...flat, HEAD + NEW_CLICK] : flat} strategy={verticalListSortingStrategy}>
          <ContextMenu items={animMenu(picked)}>
            <div className={`an-order${tall ? ' is-tall' : ''}`} ref={body} role="listbox" aria-multiselectable aria-label={t('Play order', 'ลำดับการเล่น')}>
              {shown.map(g => (
                <div key={g.section.track} role="group" aria-label={sectionName(g.section, names)} className="an-group">
                  <GroupHead section={g.section} name={sectionName(g.section, names)} ids={g.slots.map(s => s.anim.id)} clicks={clicks} />
                  {g.slots.map(s => (
                    <OrderRow key={s.anim.id} slot={s} name={names.get(s.anim.target) ?? ''} picked={picked.includes(s.anim.id)} near={selected.has(s.anim.target)}
                      ghost={dragging !== null && dragging !== s.anim.id && picked.includes(dragging) && picked.includes(s.anim.id)}
                      count={dragging === s.anim.id && picked.includes(s.anim.id) ? picked.length : 1} order={order} />
                  ))}
                </div>
              ))}
              {dragging && <NewClick />}
            </div>
          </ContextMenu>
        </SortableContext>
      </DndContext>
    </Section>
  );
}

function GroupHead({ section, name, ids, clicks }: { section: Stretch; name: string; ids: Id[]; clicks: number }) {
  const { setNodeRef, transform, transition } = useSortable({ id: HEAD + section.track, disabled: { draggable: true } });
  const move = (by: number) => editAnimations(s => moveStep(s, section.number, section.number + by));
  return (
    <div ref={setNodeRef} className="an-group-head" style={{ transform: transform ? `translateY(${transform.y}px)` : undefined, transition }}>
      {section.kind !== 'auto' && <MousePointerClick size={14} aria-hidden />}
      <strong>{name}</strong><span>{seconds(section.duration, 1)}</span>
      <Menu align="end" trigger={<IconButton size="s" icon={Ellipsis} label={t('More for {name}', 'เพิ่มเติมสำหรับ {name}', { name })} />} items={[
        { label: t('Play from here', 'เล่นจากตรงนี้'), icon: Play, onSelect: () => playPreview({ step: section.index, ms: 0 }) },
        { label: t('Select everything here', 'เลือกทั้งหมดในนี้'), onSelect: () => pickAnims(ids) },
        ...(section.kind === 'click' ? [{ type: 'separator' as const },
          { label: t('Move this click earlier', 'เลื่อนคลิกนี้ไปก่อน'), icon: ArrowUp, disabled: section.number <= 1, onSelect: () => move(-1) },
          { label: t('Move this click later', 'เลื่อนคลิกนี้ไปทีหลัง'), icon: ArrowDown, disabled: section.number >= clicks, onSelect: () => move(1) }] : []),
      ]} />
    </div>
  );
}

const OrderRow = memo(function OrderRow({ slot, name, picked, near, ghost, count, order }: {
  slot: Slot; name: string; picked: boolean; near: boolean; ghost: boolean; count: number; order: Id[];
}) {
  const { anim } = slot, Icon = CLASS_ICONS[anim.cls];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: anim.id });
  const how = slot.dep < 0 ? '' : anim.start.on === 'after' ? t('then', 'แล้ว') : t('with', 'พร้อมกัน');
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} role="option" aria-selected={picked} data-anim={anim.id} tabIndex={0}
      className={`an-order-row${picked ? ' is-picked' : ''}${near ? ' is-near' : ''}${isDragging ? ' is-dragging' : ''}${ghost ? ' is-ghost' : ''}`}
      style={{ '--c': classColor(anim.cls), transform: transform ? `translateY(${transform.y}px)` : undefined, transition } as React.CSSProperties}
      onPointerEnter={() => setAnimUi({ hover: anim.target })} onPointerLeave={() => setAnimUi({ hover: null })}
      onClick={e => pickFrom(order, anim.id, e)} onContextMenu={() => { if (!picked) pickAnims([anim.id]); }}
      onKeyDown={e => {
        listeners?.onKeyDown?.(e);
        if (isDragging || e.defaultPrevented) return;
        if (e.key === 'Enter') pickFrom(order, anim.id, e);
        else if (e.key === 'Delete' || e.key === 'Backspace') removePicked(picked ? undefined : [anim.id]);
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const next = order[order.indexOf(anim.id) + (e.key === 'ArrowDown' ? 1 : -1)];
          if (!next) return;
          e.preventDefault();
          pickAnims(e.shiftKey ? [...new Set([...useEditor.getState().selectedAnims, next])] : [next]);
          e.currentTarget.closest('.an-order')?.querySelector<HTMLElement>(`[data-anim="${next}"]`)?.focus();
        } else return;
        e.stopPropagation();
      }}>
      <span className="an-glyph"><Icon size={14} strokeWidth={2.1} aria-hidden /></span>
      <span className="an-order-text"><b>{name}</b><small>{how && <i>{how}</i>}{effectName(anim)}</small></span>
      {count > 1 ? <span className="an-count">{count}</span> : <span className="an-order-time">{seconds(anim.duration)}</span>}
    </div>
  );
});

function NewClick() {
  const { setNodeRef, isOver } = useSortable({ id: HEAD + NEW_CLICK, disabled: { draggable: true } });
  return <div ref={setNodeRef} className={`an-new-click${isOver ? ' is-over' : ''}`}><MousePointerClick size={14} aria-hidden />{t('Drop here for a new click', 'วางตรงนี้เพื่อเพิ่มคลิกใหม่')}</div>;
}
