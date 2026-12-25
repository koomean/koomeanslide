import { closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, EyeOff, Plus, Star } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Id } from '../../../model/types';
import { ContextMenu, IconButton, Popover, t, type MenuItem } from '../../../ui';
import { addSlide } from '../../actions';
import { select, useEditor } from '../../store';
import { dropOrder } from '../slideOrder';
import { LayoutPicker } from './LayoutPicker';
import { deletePicked, duplicatePicked, pickedSlides, pickSlide, setOrder, useRail } from './railState';
import { slideItems } from './slideMenu';
import { SlideThumb } from './SlideThumb';
import './rail.css';

/** The deck as a list of live slides: a column beside the canvas, or a strip above the tools on phones. */
export function SlideRail({ thumbW, across = false }: { thumbW: number; across?: boolean }) {
  const ids = useEditor(useShallow(s => s.deck?.slides.map(x => x.id) ?? []));
  const [dragged, setDragged] = useState<Id | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold separates dragging from scrolling. A longer one opens the menu.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );
  const drop = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    if (over) setOrder(dropOrder(ids, pickedSlides(), String(active.id), String(over.id)));
  };
  const step = (by: number, extend: boolean) => {
    const next = ids[Math.min(ids.length - 1, Math.max(0, ids.indexOf(useEditor.getState().slideId) + by))];
    if (!next) return;
    pickSlide(next, extend ? 'range' : 'plain');
    list.current?.querySelector<HTMLElement>(`[data-slide-id="${next}"]`)?.focus({ preventScroll: true });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (dragged) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === (across ? 'ArrowRight' : 'ArrowDown')) step(1, e.shiftKey);
    else if (e.key === (across ? 'ArrowLeft' : 'ArrowUp')) step(-1, e.shiftKey);
    else if (e.key === 'Home') step(-ids.length, e.shiftKey);
    else if (e.key === 'End') step(ids.length, e.shiftKey);
    else if (e.key === 'Delete' || e.key === 'Backspace') deletePicked();
    else if (mod && e.key.toLowerCase() === 'd') duplicatePicked();
    else if (mod && e.key.toLowerCase() === 'a') useRail.setState({ picked: ids });
    else if (e.key === 'Enter') addSlide(undefined, pickedSlides().at(-1));
    else return;
    // The canvas has its own meaning for these keys.
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div className={`ed-rail${across ? ' is-across' : ''}`}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={e => { select([], null); setDragged(String(e.active.id)); }} onDragCancel={() => setDragged(null)} onDragEnd={drop}
        accessibility={{ screenReaderInstructions: { draggable: t('Press Space to pick up the slide, arrow keys to move it, and Space again to drop it.', 'กด Space เพื่อหยิบสไลด์ ใช้ปุ่มลูกศรเพื่อย้าย แล้วกด Space อีกครั้งเพื่อวาง') } }}>
        <SortableContext items={ids} strategy={across ? horizontalListSortingStrategy : verticalListSortingStrategy}>
          <ContextMenu items={menu} onOpen={() => { setDragged(null); setMenu(slideItems()); }}>
            <div ref={list} className="ed-rail-list" role="listbox" aria-label={t('Slides', 'สไลด์')} aria-multiselectable aria-orientation={across ? 'horizontal' : 'vertical'} onKeyDown={onKeyDown}
              onContextMenuCapture={e => {
                const id = (e.target as Element).closest<HTMLElement>('[data-slide-id]')?.dataset.slideId;
                if (id && !pickedSlides().includes(id)) pickSlide(id);
              }}>
              {ids.map((id, i) => <RailItem key={id} id={id} index={i} thumbW={thumbW} faded={dragged !== null && pickedSlides().includes(dragged) && pickedSlides().includes(id)} />)}
              {across && <button type="button" className="ed-rail-add" style={{ width: thumbW * 0.6 }} aria-label={t('New slide', 'สไลด์ใหม่')} onClick={() => { addSlide(undefined, ids.at(-1)); }}><Plus size={20} /></button>}
            </div>
          </ContextMenu>
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {dragged && <div className="ed-rail-ghost"><SlideThumb id={dragged} index={ids.indexOf(dragged)} width={thumbW} />{pickedSlides().includes(dragged) && pickedSlides().length > 1 && <b>{pickedSlides().length}</b>}</div>}
        </DragOverlay>
      </DndContext>
      {!across && <AddSlide />}
    </div>
  );
}

function AddSlide() {
  const [open, setOpen] = useState(false);
  return (
    <div className="ed-rail-foot">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-m" aria-label={t('New slide', 'สไลด์ใหม่')} onClick={() => { addSlide(undefined, pickedSlides().at(-1)); }}><Plus size={16} aria-hidden /><span>{t('New slide', 'สไลด์ใหม่')}</span></button>
      <Popover open={open} onOpenChange={setOpen} side="right" align="end" className="ed-layouts-pop"
        trigger={<IconButton icon={ChevronDown} label={t('Choose a layout', 'เลือกเค้าโครง')} side="right" />}>
        <LayoutPicker onPick={slide => { addSlide(slide, pickedSlides().at(-1)); setOpen(false); }} />
      </Popover>
    </div>
  );
}

const RailItem = memo(function RailItem({ id, index, thumbW, faded }: { id: Id; index: number; thumbW: number; faded: boolean }) {
  const open = useEditor(s => s.slideId === id), picked = useRail(s => s.picked.includes(id));
  const [moving, hidden, transition] = useEditor(useShallow(s => {
    const slide = s.deck?.slides[index]?.id === id ? s.deck.slides[index] : s.deck?.slides.find(x => x.id === id);
    return [!!slide?.animations.length, !!slide?.hidden, !!slide && slide.transition.type !== 'none'] as const;
  }));
  const { setNodeRef, attributes, listeners, transform, transition: glide } = useSortable({ id });
  const node = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (open) node.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [open, index]);
  const marks = [moving && t('has animations', 'มีแอนิเมชัน'), transition && t('has a transition', 'มีการเปลี่ยนสไลด์'), hidden && t('hidden when presenting', 'ซ่อนตอนนำเสนอ')].filter(Boolean).join(', ');
  return (
    <div ref={n => { setNodeRef(n); node.current = n; }} {...attributes} {...listeners} role="option" aria-selected={open || picked} tabIndex={open ? 0 : -1} data-slide-id={id}
      aria-label={`${t('Slide {n}', 'สไลด์ {n}', { n: index + 1 })}${marks ? `, ${marks}` : ''}`}
      className={`ed-rail-item${open ? ' is-open' : ''}${picked ? ' is-picked' : ''}${hidden ? ' is-hidden' : ''}${faded ? ' is-moving' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition: glide }}
      onClick={e => { pickSlide(id, e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'plain'); e.currentTarget.focus({ preventScroll: true }); }}>
      <span className="ed-rail-num" aria-hidden>
        {index + 1}
        {(moving || transition) && <Star size={11} fill={moving ? 'currentColor' : 'none'} strokeWidth={2} />}
      </span>
      <SlideThumb id={id} index={index} width={thumbW} />
      {hidden && <span className="ed-rail-hidden" aria-hidden><EyeOff size={14} /></span>}
    </div>
  );
});
