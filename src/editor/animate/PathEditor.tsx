import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { headingOn } from '../../engine';
import { deleteNode, insertNode, moveHandle, moveNode, nearestOnPath, toggleSmooth, type HandleKey } from '../../geometry/edit';
import { elementOutline } from '../../geometry/outline';
import { matrixCss, multiply } from '../../model/transform';
import type { Animation, MotionPath, PathNode, Pt } from '../../model/types';
import { toPathData } from '../../render/pathdata';
import { t, useCoarse } from '../../ui';
import { useStage } from '../canvas/StageContext';
import { beginGesture, cancelGesture, endGesture, mutateSlide, updateGesture, useEditor } from '../store';
import { pickAnims, removePicked } from './commands';
import type { Placed } from './parts';
import { steady } from './overlayMath';
import { asSubPath, neatNodes, nextStart, restCentre, shiftNodes } from './paths';

const RAD = Math.PI / 180;
type Part = { kind: 'node'; index: number } | { kind: 'handle'; index: number; key: HandleKey } | { kind: 'line' };

/** One motion path on the slide: dashed, green where it starts, red where it ends, with a ghost of the element at the end. */
export function PathView({ anim, at, picked, slideAnims }: { anim: Animation; at: Placed; picked: boolean; slideAnims: Animation[] }) {
  const { scale } = useStage(), k = 1 / scale, path = anim.path!, c = restCentre({ el: at.el, parentMatrix: at.matrix });
  const nodes = shiftNodes(path.nodes, c.x, c.y), d = toPathData([{ closed: path.closed, nodes }]);
  if (!nodes.length) return null;
  const start = nodes[0], end = path.closed ? start : nodes[nodes.length - 1], turn = headingOn(path, 1);
  return (
    <g className={`an-motion${picked ? ' is-picked' : ''}`}>
      <Ghost at={at} by={{ x: end.x - c.x, y: end.y - c.y }} turn={path.orient ? turn : 0} k={k} />
      <path className="an-path" d={d} strokeWidth={(picked ? 2.25 : 1.75) * k} strokeDasharray={`${6 * k} ${5 * k}`} />
      {picked ? <Editor anim={anim} path={path} nodes={nodes} c={c} k={k} from={nextStart(slideAnims.slice(0, slideAnims.indexOf(anim)), anim.target)} />
        : <path className="an-path-hit" d={d} strokeWidth={16 * k} onPointerDown={e => { if (e.button) return; e.stopPropagation(); pickAnims([anim.id]); }}><title>{t('Motion path', 'เส้นทาง')}</title></path>}
      {!picked && <Marks start={start} end={path.closed ? null : end} turn={turn} k={k} />}
    </g>
  );
}

const triangle = (p: Pt, turn: number, r: number): string => [0, 2.45, -2.45].map((a, i) => `${i ? 'L' : 'M'}${p.x + Math.cos(turn * RAD + a) * r} ${p.y + Math.sin(turn * RAD + a) * r}`).join('') + 'Z';
function Marks({ start, end, turn, k }: { start: Pt; end: Pt | null; turn: number; k: number }) {
  return <>{end && <path className="an-end" d={triangle(end, turn, 7 * k)} strokeWidth={1.5 * k} />}<circle className="an-start" cx={start.x} cy={start.y} r={4.5 * k} strokeWidth={1.5 * k} /></>;
}

function Ghost({ at, by, turn, k }: { at: Placed; by: Pt; turn: number; k: number }) {
  if (Math.hypot(by.x, by.y) < 1 && !turn) return null;
  const { el, matrix } = at, c = restCentre({ el, parentMatrix: matrix }), cos = Math.cos(turn * RAD), sin = Math.sin(turn * RAD);
  const m = multiply(multiply([cos, sin, -sin, cos, c.x + by.x, c.y + by.y], [1, 0, 0, 1, -c.x, -c.y]), matrix);
  return <path className="an-ghost" d={toPathData(elementOutline(el))} transform={matrixCss(m)} strokeWidth={1.25 * k / (Math.hypot(matrix[0], matrix[1]) || 1)} />;
}

/** Points, handles and the line itself, each to drag. */
function Editor({ anim, path, nodes, c, k, from }: { anim: Animation; path: MotionPath; nodes: PathNode[]; c: Pt; k: number; from: Pt }) {
  const { toSlide } = useStage(), [active, setActive] = useState<number | 'line' | null>(null), root = useRef<SVGGElement>(null), last = useRef({ at: 0, index: -1 }), touch = useCoarse() ? 21 : 13;
  const node = typeof active === 'number' && active < nodes.length ? active : null;

  const write = (made: PathNode[], closed = path.closed) => mutateSlide(slide => { const a = slide.animations.find(x => x.id === anim.id); if (a?.path) a.path = { ...a.path, closed, nodes: neatNodes(shiftNodes(made, -c.x, -c.y)) }; });
  const remove = (index: number) => {
    const next = deleteNode([{ closed: path.closed, nodes }], 0, index);
    if (next[0]?.nodes.length > 1) { write(next[0].nodes, path.closed && next[0].nodes.length > 2); setActive(null); } else removePicked([anim.id]);
  };
  const latest = useRef({ node, active, remove, write, nodes });
  useEffect(() => { latest.current = { node, active, remove, write, nodes }; });

  useEffect(() => {
    // Keys belong to the path only while one of its points is active, and that ends with the next press elsewhere.
    const key = (e: KeyboardEvent) => {
      const { node: i, active: on, remove: drop, write: save, nodes: list } = latest.current;
      if (on === null || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      const by = e.shiftKey ? 10 : 1, step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
      if (e.key === 'Delete' || e.key === 'Backspace') { if (i === null) removePicked([anim.id]); else drop(i); }
      else if (e.key === 'Escape') setActive(null);
      else if (step) save(i === null ? shiftNodes(list, step[0], step[1]) : moveNode([{ closed: false, nodes: list }], 0, i, { x: list[i].x + step[0], y: list[i].y + step[1] })[0].nodes);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const press = (e: globalThis.PointerEvent) => { if (!root.current?.contains(e.target as Node)) setActive(null); };
    window.addEventListener('keydown', key, true); window.addEventListener('pointerdown', press, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', press, true); };
  }, [anim.id]);

  const drag = (e: PointerEvent, part: Part) => {
    if (e.button) return;
    e.stopPropagation(); e.preventDefault();
    const origin = toSlide(e), sub = [{ closed: path.closed, nodes }], slideId = useEditor.getState().slideId;
    const index = part.kind === 'line' ? -1 : part.index, now = performance.now(), twice = now - last.current.at < 400 && last.current.index === index;
    last.current = { at: twice ? 0 : now, index };
    if (part.kind === 'line') {
      if (twice) { const hit = nearestOnPath(sub, origin); if (hit) { write(insertNode(sub, 0, hit.segment, hit.t)[0].nodes); setActive(hit.segment + 1); } return; }
      setActive('line');
    } else {
      setActive(part.index);
      if (part.kind === 'node' && twice) { write(toggleSmooth(sub, 0, part.index)[0].nodes); return; }
    }
    let going = false;
    const rest = { x: c.x + from.x, y: c.y + from.y };
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      let p = toSlide(m);
      if (!going) { if (Math.hypot(p.x - origin.x, p.y - origin.y) < 3 * k) return; going = true; beginGesture(); }
      let made: PathNode[];
      const near = (q: Pt) => !m.altKey && Math.hypot(q.x - rest.x, q.y - rest.y) < 8 * k;
      if (part.kind === 'handle') made = moveHandle(sub, 0, part.index, part.key, m.shiftKey ? steady(nodes[part.index], p) : p, m.altKey)[0].nodes;
      else if (part.kind === 'node') {
        const n = nodes[part.index], other = nodes[part.index - 1] ?? nodes[1];
        p = { x: n.x + p.x - origin.x, y: n.y + p.y - origin.y };
        if (m.shiftKey && other) p = steady(other, p); else if (near(p)) p = rest;
        made = moveNode(sub, 0, part.index, p)[0].nodes;
      } else {
        let dx = p.x - origin.x, dy = p.y - origin.y;
        if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (near({ x: nodes[0].x + dx, y: nodes[0].y + dy })) { dx = rest.x - nodes[0].x; dy = rest.y - nodes[0].y; }
        made = shiftNodes(nodes, dx, dy);
      }
      const offsets = neatNodes(shiftNodes(made, -c.x, -c.y));
      updateGesture(deck => { const a = deck.slides.find(s => s.id === slideId)?.animations.find(x => x.id === anim.id); if (a?.path) a.path.nodes = offsets; });
    };
    const stop = (cancel: boolean) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', gone); window.removeEventListener('keydown', key, true);
      if (going) { if (cancel) cancelGesture(); else endGesture(); }
    };
    const up = (m: globalThis.PointerEvent) => { if (m.pointerId === e.pointerId) stop(false); };
    const gone = () => stop(true), key = (m: KeyboardEvent) => { if (m.key === 'Escape' && going) { m.stopPropagation(); stop(true); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', gone); window.addEventListener('keydown', key, true);
  };

  const lastIndex = nodes.length - 1, touching = node === null ? [] : [node - 1, node, node + 1];
  return (
    <g ref={root}>
      <path className="an-path-hit is-line" d={toPathData(asSubPath({ closed: path.closed, nodes }))} strokeWidth={18 * k} onPointerDown={e => drag(e, { kind: 'line' })} />
      {nodes.map((n, i) => (touching.includes(i) ? (['hin', 'hout'] as const).map(key => {
        const h = n[key];
        return h && (
          <g key={`${i}${key}`} className="an-handle" onPointerDown={e => drag(e, { kind: 'handle', index: i, key })}>
            <path className="an-arm" d={`M${n.x} ${n.y}L${h.x} ${h.y}`} strokeWidth={1.2 * k} /><circle className="an-touch" cx={h.x} cy={h.y} r={touch * 0.9 * k} /><circle cx={h.x} cy={h.y} r={4.5 * k} strokeWidth={1.75 * k} />
          </g>
        );
      }) : null))}
      {nodes.map((n, i) => {
        const kind = i === 0 ? 'an-start' : i === lastIndex && !path.closed ? 'an-end' : '', r = (kind ? 7 : 5) * k;
        return (
          <g key={i} className={`an-node${i === node ? ' is-active' : ''}`} data-node={i} onPointerDown={e => drag(e, { kind: 'node', index: i })}>
            <title>{i === 0 ? t('Start', 'จุดเริ่ม') : i === lastIndex && !path.closed ? t('End', 'จุดจบ') : t('Double-click for a corner or a curve', 'ดับเบิลคลิกเพื่อสลับมุมกับโค้ง')}</title>
            <circle className="an-touch" cx={n.x} cy={n.y} r={touch * k} />
            {kind ? <circle className={kind} cx={n.x} cy={n.y} r={r} strokeWidth={2 * k} />
              : n.smooth ? <circle cx={n.x} cy={n.y} r={r} strokeWidth={1.75 * k} /> : <rect x={n.x - r} y={n.y - r} width={2 * r} height={2 * r} strokeWidth={1.75 * k} />}
          </g>
        );
      })}
    </g>
  );
}
