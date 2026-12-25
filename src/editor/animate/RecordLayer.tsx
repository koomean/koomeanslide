import { useEffect, type PointerEvent } from 'react';
import type { Id, Pt } from '../../model/types';
import { t, useCoarse } from '../../ui';
import { useStage } from '../canvas/StageContext';
import { beginGesture, cancelGesture, endGesture, mutateSlide, select, updateGesture, useEditor, currentSlide } from '../store';
import { pickAnims } from './commands';
import { placedOf, useSlide } from './facts';
import { centreOf, polygon, shownCorners } from './overlayMath';
import { frameOf, playhead, useFrames } from './preview';
import { type Change, ensure, makeRoom, write } from './record';
import { toggleOpen } from './ui';

type Grip = 'move' | 'scale' | 'turn';

/**
 * While recording, elements are taken hold of where they are seen at the playhead, not where they rest. Dragging the box, a corner
 * or the knob above it writes keyframes at that moment as it goes.
 */
export function RecordLayer() {
  const slide = useSlide(), { scale, toSlide } = useStage(), selection = useEditor(s => s.selection), groupId = useEditor(s => s.groupId);
  useFrames();
  useEffect(() => { addEventListener('keydown', arrows, true); return () => removeEventListener('keydown', arrows, true); }, []);
  if (!slide) return null;
  const placed = placedOf(slide), group = groupId ? placed.get(groupId)?.el : undefined, list = group?.type === 'group' ? group.children : slide.elements;
  const k = 1 / scale;

  const start = (e: PointerEvent, id: Id, grip: Grip) => {
    if (e.button) return;
    e.stopPropagation();
    e.preventDefault();
    let ids = useEditor.getState().selection;
    if (e.shiftKey && grip === 'move' && !ids.includes(id)) select(ids = [...ids, id], groupId);
    else if (!ids.includes(id)) select(ids = [id], groupId);
    const free = ids.filter(x => !placed.get(x)?.el.locked), from = toSlide(e), box = shownCorners(placed, id, frameOf);
    if (!free.length || !box) return;
    const c = centreOf(box), angle = (p: Pt) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI, far = (p: Pt) => Math.hypot(p.x - c.x, p.y - c.y);
    let ready = slide, at = playhead(), going = false, turned = 0, last = angle(from);
    const anims: Id[] = [];
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      const p = toSlide(m);
      if (!going) {
        if (Math.hypot(p.x - from.x, p.y - from.y) * scale < 3) return;
        going = true;
        makeRoom(free);
        at = playhead();
        for (const x of free) { const made = ensure(ready, x, at); ready = made.slide; anims.push(made.anim); }
        beginGesture();
      }
      let change: Change;
      if (grip === 'move') {
        let dx = p.x - from.x, dy = p.y - from.y;
        if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        change = { ...(dx ? { x: dx } : {}), ...(dy ? { y: dy } : {}) };
      } else if (grip === 'scale') change = { scale: Math.max(0.02, far(p) / Math.max(1, far(from))) };
      else {
        const now = angle(p);
        turned += ((((now - last) % 360) + 540) % 360) - 180;
        last = now;
        change = { rotate: m.shiftKey ? Math.round(turned / 15) * 15 : turned };
      }
      const next = free.reduce((s, x) => write(s, x, change, at, false).slide, ready);
      updateGesture(deck => { const s = deck.slides.find(x => x.id === slide.id); if (s) s.animations = next.animations; });
    };
    const stop = (cancel: boolean) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', gone); window.removeEventListener('keydown', key, true);
      if (!going) return;
      if (cancel) { cancelGesture(); return; }
      endGesture();
      pickAnims(anims);
      for (const a of anims) toggleOpen(a, true);
    };
    const up = (m: globalThis.PointerEvent) => { if (m.pointerId === e.pointerId) stop(false); };
    const gone = () => stop(true);
    const key = (m: KeyboardEvent) => { if (m.key === 'Escape') { m.stopPropagation(); stop(true); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', gone); window.addEventListener('keydown', key, true);
  };

  const one = selection.length === 1 && placed.get(selection[0]), box = one && shownCorners(placed, selection[0], frameOf);
  return (
    <g>
      {list.map(el => { const q = shownCorners(placed, el.id, frameOf); return q && <path key={el.id} className="an-rec-area" d={polygon(q)} onPointerDown={e => start(e, el.id, 'move')} />; })}
      {selection.map(id => { const q = shownCorners(placed, id, frameOf); return q && <path key={id} className="an-rec-box" d={polygon(q)} strokeWidth={1.75 * k} />; })}
      {box && !one.el.locked && <Handles id={selection[0]} box={box} k={k} start={start} />}
    </g>
  );
}

/** Whatever uses the arrow keys itself: fields, lists, sliders, menus and the time line. */
const OWN_ARROWS = 'input, textarea, select, [contenteditable="true"], [role=slider], [role=radio], [role=radiogroup], [role=tab], [role=option], [role=listbox], [role=separator], [role=menu], [role=dialog], [data-radix-popper-content-wrapper], .an-board';
/** Arrow keys on the canvas move what is seen at the playhead, as one step to undo while they are held. */
function arrows(e: KeyboardEvent): void {
  const by = e.shiftKey ? 10 : 1, change = ({ ArrowLeft: { x: -by }, ArrowRight: { x: by }, ArrowUp: { y: -by }, ArrowDown: { y: by } } as Record<string, Change>)[e.key];
  const on = e.target as Element | null, slide = currentSlide();
  if (!change || !slide || e.metaKey || e.ctrlKey || e.altKey || on?.closest?.(OWN_ARROWS)) return;
  const placed = placedOf(slide), ids = useEditor.getState().selection.filter(id => placed.has(id) && !placed.get(id)!.el.locked);
  if (!ids.length) return;
  e.preventDefault(); e.stopPropagation();
  makeRoom(ids);
  const at = playhead(), next = ids.reduce((s, id) => write(s, id, change, at, false).slide, slide);
  mutateSlide(s => { s.animations = next.animations; }, { key: 'anim-record-nudge' });
}

function Handles({ id, box, k, start }: { id: Id; box: [Pt, Pt, Pt, Pt]; k: number; start(e: PointerEvent, id: Id, grip: Grip): void }) {
  const touch = (useCoarse() ? 22 : 13) * k, c = centreOf(box), top = { x: (box[0].x + box[1].x) / 2, y: (box[0].y + box[1].y) / 2 }, d = Math.hypot(top.x - c.x, top.y - c.y) || 1, reach = (d + 26 * k) / d;
  const knob = { x: c.x + (top.x - c.x) * reach, y: c.y + (top.y - c.y) * reach };
  return (
    <>
      <path className="an-rec-box" d={`M${top.x} ${top.y}L${knob.x} ${knob.y}`} strokeWidth={1.5 * k} />
      <g className="an-grip" onPointerDown={e => start(e, id, 'turn')} style={{ cursor: 'grab' }}><title>{t('Turn', 'หมุน')}</title><circle className="an-touch" cx={knob.x} cy={knob.y} r={touch} /><circle cx={knob.x} cy={knob.y} r={6 * k} strokeWidth={2 * k} /></g>
      {box.map((p, i) => (
        <g key={i} className="an-grip" onPointerDown={e => start(e, id, 'scale')} style={{ cursor: (p.x - c.x) * (p.y - c.y) > 0 ? 'nwse-resize' : 'nesw-resize' }}>
          <title>{t('Change size', 'ปรับขนาด')}</title><circle className="an-touch" cx={p.x} cy={p.y} r={touch} /><rect x={p.x - 5 * k} y={p.y - 5 * k} width={10 * k} height={10 * k} rx={2 * k} strokeWidth={2 * k} />
        </g>
      ))}
    </>
  );
}
