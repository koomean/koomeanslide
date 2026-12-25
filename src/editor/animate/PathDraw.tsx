import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { createEffect } from '../../engine';
import { freehandToNodes } from '../../geometry/edit';
import { toPathData } from '../../render/pathdata';
import type { PathNode, Pt } from '../../model/types';
import { Button, t, useCoarse } from '../../ui';
import { useStage } from '../canvas/StageContext';
import { currentSlide, setTool, type Tool, useEditor } from '../store';
import { addAnims, autoPlay, pickAnims, tune } from './commands';
import { placedOf, useSlide } from './facts';
import { steady } from './overlayMath';
import { anchorNodes, neatNodes, nextStart, pullHandle, restCentre, shiftNodes } from './paths';

type MotionTool = Extract<Tool, { id: 'motion' }>;
const BIG = 100_000;

/** Draws a motion path for an element: point by point, or in one stroke. The path begins where the element is by then. */
export function PathDraw({ tool }: { tool: MotionTool }) {
  const slide = useSlide(), { scale, toSlide } = useStage(), k = 1 / scale;
  const at = slide && placedOf(slide).get(tool.elementId), centre = at ? restCentre({ el: at.el, parentMatrix: at.matrix }) : { x: 0, y: 0 };
  const begin = slide ? nextStart(slide.animations, tool.elementId, tool.replaceAnimId) : { x: 0, y: 0 }, anchor = { x: centre.x + begin.x, y: centre.y + begin.y };
  const [nodes, setNodes] = useState<PathNode[]>([]), [tip, setTip] = useState<Pt | null>(null), [stroke, setStroke] = useState<Pt[] | null>(null);
  const press = useRef<{ id: number; index: number; points: Pt[] } | null>(null), tap = useRef({ at: 0, x: 0, y: 0 });
  const all: PathNode[] = [anchor, ...nodes], latest = useRef({ all, nodes });
  const ended = useRef(false);
  useEffect(() => { latest.current = { all, nodes }; });

  const finish = (made: PathNode[], closed = false) => {
    const { selection } = useEditor.getState();
    ended.current = true;
    setTool({ id: 'select' });
    if (made.length < 2 || !at) return;
    // Paths are kept as offsets from the element's own place, so the same drawing works for every selected element.
    const offsets = neatNodes(shiftNodes(made, -centre.x, -centre.y));
    if (tool.replaceAnimId) {
      const id = tool.replaceAnimId;
      tune([id], a => ({ ...a, path: { nodes: offsets, closed, orient: a.path?.orient ?? false } }));
      pickAnims([id]); autoPlay([id]);
      return;
    }
    const targets = selection.includes(tool.elementId) ? selection : [tool.elementId], now = currentSlide();
    addAnims(targets.map(id => {
      const from = now ? nextStart(now.animations, id) : begin;
      return { ...createEffect('path', '', id), duration: closed ? 2400 : 1600, path: { nodes: neatNodes(shiftNodes(offsets, from.x - begin.x, from.y - begin.y)), closed, orient: false } };
    }));
  };

  const cancel = () => { ended.current = true; setTool({ id: 'select' }); };
  const done = useRef(finish);
  useEffect(() => { done.current = finish; });
  // Going back to the arrow some other way, such as Done in the phone's bar, keeps what is drawn. Only Cancel and Escape drop it.
  useEffect(() => useEditor.subscribe((s, before) => {
    if (s.tool !== before.tool && s.tool.id === 'select' && s.slideId === before.slideId && s.deck === before.deck && !ended.current) { ended.current = true; done.current(latest.current.all); }
  }), []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'Escape') cancel();
      else if (e.key === 'Enter') finish(latest.current.all);
      else if (e.key === 'Backspace' || e.key === 'Delete' || (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey))) setNodes(n => n.slice(0, -1));
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  if (!slide || !at) return null;

  const pen = tool.mode === 'pen', last = all[all.length - 1];
  const place = (e: { clientX: number; clientY: number; shiftKey: boolean }): Pt => { const p = toSlide(e); return e.shiftKey ? steady(last, p) : p; };
  const nearStart = (p: Pt) => nodes.length > 1 && Math.hypot(p.x - anchor.x, p.y - anchor.y) < 14 * k;
  const down = (e: PointerEvent) => {
    if (e.button || press.current) return;
    e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = place(e);
    if (!pen) { press.current = { id: e.pointerId, index: 0, points: [p] }; setStroke([p]); return; }
    if (nearStart(p)) { finish(all, true); return; }
    const now = performance.now(), again = now - tap.current.at < 380 && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 12;
    tap.current = { at: now, x: e.clientX, y: e.clientY };
    if (again && nodes.length) { finish(all); return; }
    setNodes([...nodes, p]); setTip(null);
    press.current = { id: e.pointerId, index: all.length, points: [p] };
  };
  const move = (e: PointerEvent) => {
    const now = press.current;
    if (!now) { if (pen && e.pointerType !== 'touch') setTip(place(e)); return; }
    if (e.pointerId !== now.id) return;
    if (pen) {
      const p = toSlide(e), from = now.points[0];
      if (Math.hypot(p.x - from.x, p.y - from.y) > 5 * k) setNodes(pullHandle([anchor, ...nodes], now.index, e.shiftKey ? steady(from, p) : p).slice(1));
      return;
    }
    for (const c of e.nativeEvent.getCoalescedEvents?.() ?? []) now.points.push(toSlide(c));
    now.points.push(toSlide(e));
    setStroke([...now.points]);
  };
  const up = (e: PointerEvent) => {
    const now = press.current;
    if (!now || e.pointerId !== now.id) return;
    press.current = null;
    if (pen) return;
    setStroke(null);
    const { points } = now, end = points[points.length - 1];
    if (points.length < 3 || Math.max(...points.map(p => Math.hypot(p.x - points[0].x, p.y - points[0].y))) < 8 * k) return;
    const line = anchorNodes(freehandToNodes(points, 3 * k), anchor, Math.max(at.el.w, at.el.h, 60 * k) * 0.75);
    const round = Math.hypot(end.x - anchor.x, end.y - anchor.y) < 18 * k && line.length > 2;
    finish(round ? line.slice(0, -1).map((n, i) => (i ? n : { ...n, hin: line[line.length - 1].hin })) : line, round);
  };
  const shown = tip && pen ? [...all, tip] : all;
  return (
    <g>
      <rect className="an-sheet" x={-BIG} y={-BIG} width={2 * BIG} height={2 * BIG} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; setStroke(null); }} onPointerLeave={() => setTip(null)} />
      {pen && shown.length > 1 && <path className="an-path is-drawing" d={toPathData([{ closed: false, nodes: shown }])} strokeWidth={2.25 * k} />}
      {pen && nodes.map((n, i) => (
        <g key={i} className="an-node">
          {n.hout && n.hin && <path className="an-arm" d={`M${n.hin.x} ${n.hin.y}L${n.hout.x} ${n.hout.y}`} strokeWidth={1.2 * k} />}
          <rect x={n.x - 4 * k} y={n.y - 4 * k} width={8 * k} height={8 * k} strokeWidth={1.75 * k} />
        </g>
      ))}
      {stroke && <path className="an-path is-drawing" d={`M${stroke.map(p => `${p.x} ${p.y}`).join('L')}`} strokeWidth={2.25 * k} />}
      <circle className={`an-start${tip && nearStart(tip) ? ' is-near' : ''}`} cx={anchor.x} cy={anchor.y} r={(tip && nearStart(tip) ? 9 : 6) * k} strokeWidth={2 * k} />
      <Tip pen={pen} ready={nodes.length > 0} onDone={() => finish(all)} onCancel={cancel} />
    </g>
  );
}

/** What to do next, and buttons for people without a keyboard. */
function Tip({ pen, ready, onDone, onCancel }: { pen: boolean; ready: boolean; onDone(): void; onCancel(): void }) {
  const touch = useCoarse();
  return createPortal(
    <div className="an-tip ui-motion" role="status">
      <span>{pen ? touch ? t('Tap to add points, drag to bend. Tap the start to close the path.', 'แตะเพื่อเพิ่มจุด ลากเพื่อดัดโค้ง แตะจุดเริ่มเพื่อปิดเส้น')
        : t('Click to add points, drag to bend. Click the start to close the path.', 'คลิกเพื่อเพิ่มจุด ลากเพื่อดัดโค้ง คลิกจุดเริ่มเพื่อปิดเส้น') : t('Draw the way the element should go.', 'วาดเส้นทางที่ต้องการให้วัตถุไป')}</span>
      <Button size="s" variant="ghost" icon={X} onClick={onCancel}>{t('Cancel', 'ยกเลิก')}</Button>
      {pen && <Button size="s" variant="primary" icon={Check} disabled={!ready} onClick={onDone}>{t('Done', 'เสร็จ')}</Button>}
    </div>, document.body);
}
