/** What the pen, the drawing tool and the point editor show on the canvas. */
import { useEffect, useMemo } from 'react';
import type { PathNode, SubPath } from '../../../model/types';
import { apply } from '../../../model/transform';
import { mapSubpaths } from '../../../geometry/cubic';
import { resolveColor } from '../../../model/color';
import { toPathData } from '../../../render/pathdata';
import { currentSlide, setTool, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { isDouble, takePress } from '../gestures/press';
import { matrixOf } from '../gestures/move';
import { useDraw } from '../tools/draw';
import { canEditNodes, keyOf, outlineOf, pressHandle, pressNode, smoothPicked, useNodes, type NodeKey } from '../tools/nodes';
import { finishPen, penBusy, usePen } from '../tools/pen';
import { boundsOn, locate } from '../tree';
import { closeUp } from '../view';
import { useViewBox, type ViewBox } from './useViewBox';

export function ToolLayers() {
  const id = useEditor(s => s.tool.id);
  if (id === 'pen') return <PenLayer />;
  if (id === 'draw') return <DrawLayer />;
  return id === 'nodes' ? <NodesLayer /> : null;
}

const toScreen = (view: ViewBox, list: SubPath[]) => mapSubpaths(list, view.at);

/** A point's bends as two thin lines with round ends. */
function Bends({ n }: { n: PathNode }) {
  return <>{[n.hin, n.hout].map((h, i) => h && <g key={i}><path className="cv-stem" d={`M${n.x} ${n.y}L${h.x} ${h.y}`} /><circle className="cv-bend" cx={h.x} cy={h.y} r="3.5" /></g>)}</>;
}

function PenLayer() {
  const { nodes, tip, closing } = usePen(), view = useViewBox(), touch = useCanvas(s => s.touch);
  // Whatever was drawn is kept when another tool or slide is chosen.
  useEffect(() => () => { if (penBusy()) finishPen(); }, []);
  const [path] = toScreen(view, [{ closed: false, nodes }]), last = nodes.at(-1), next = tip && !touch ? tip : null;
  const ahead = last && next ? toPathData(toScreen(view, [{ closed: false, nodes: [{ x: last.x, y: last.y, hout: last.hout }, closing ? { ...next, hin: nodes[0].hin } : next] }])) : '';
  return (
    <g className="cv-pen">
      {nodes.length > 1 && <path className="cv-path-back" d={toPathData([path])} />}
      {nodes.length > 1 && <path className="cv-path" d={toPathData([path])} />}
      {ahead && <path className="cv-path is-ahead" d={ahead} />}
      {path.nodes.map((n, i) => (
        <g key={i}>
          {i >= path.nodes.length - 1 && <Bends n={n} />}
          <rect className={`cv-node${i === 0 && closing ? ' is-picked' : ''}`} x={n.x - 4} y={n.y - 4} width="8" height="8" rx="1.5" />
        </g>
      ))}
      {closing && path.nodes[0] && <circle className="cv-smart-point" cx={path.nodes[0].x} cy={path.nodes[0].y} r="9" />}
      {next && !closing && <circle className="cv-tip" cx={view.at(next).x} cy={view.at(next).y} r="3" />}
    </g>
  );
}

function DrawLayer() {
  const points = useDraw(s => s.points), color = useDraw(s => s.color), width = useDraw(s => s.width), theme = useEditor(s => s.deck?.theme), view = useViewBox();
  if (!points || !theme) return null;
  const p = points.map(view.at);
  // Midpoints joined by quadratic curves: smooth at once, without waiting for the fit at the end.
  const d = p.length < 3 ? `M${p[0].x} ${p[0].y}L${p.at(-1)!.x} ${p.at(-1)!.y + 0.01}`
    : `M${p[0].x} ${p[0].y}${p.slice(1, -1).map((q, i) => `Q${q.x} ${q.y} ${(q.x + p[i + 2].x) / 2} ${(q.y + p[i + 2].y) / 2}`).join('')}L${p.at(-1)!.x} ${p.at(-1)!.y}`;
  return <path className="cv-ink" d={d} stroke={resolveColor(theme, color)} strokeWidth={width * view.zoom} />;
}

function NodesLayer() {
  const id = useEditor(s => (s.tool.id === 'nodes' ? s.tool.elementId : '')), slide = useEditor(currentSlide), view = useViewBox();
  const picked = useNodes(s => s.picked), add = useNodes(s => s.add), touch = useCanvas(s => s.touch);
  const at = slide && id ? locate(slide, id) : null, el = at && canEditNodes(at.el) && !at.el.locked ? at.el : null;
  const outline = useMemo(() => (el ? outlineOf(el) : []), [el]);
  useEffect(() => {
    const { zoom } = useEditor.getState().view, b = at && boundsOn(at);
    // Points of a small shape lie too close together for a finger.
    const back = b && useCanvas.getState().touch && Math.max(b.w, b.h) * zoom < 260 ? closeUp({ x: b.x - b.w * 0.2, y: b.y - b.h * 0.2, w: b.w * 1.4, h: b.h * 1.4 }, 6) : null;
    return () => { useNodes.setState({ picked: [], add: null }); back?.(); };
  }, [id]);
  useEffect(() => { if (!el) setTool({ id: 'select' }); }, [el]);
  if (!at || !el) return null;
  const m = matrixOf(at), list = mapSubpaths(outline, p => view.at(apply(m, p))), hit = touch ? 18 : 9, size = touch ? 6.5 : 4.5;
  const press = (e: React.PointerEvent, run: () => void) => { if (!takePress(e.nativeEvent)) return; e.stopPropagation(); run(); };
  return (
    <g className="cv-nodes">
      <path className="cv-path-back" d={toPathData(list)} />
      <path className="cv-path" d={toPathData(list)} />
      {add && <circle className="cv-smart-point" cx={view.at(apply(m, add)).x} cy={view.at(apply(m, add)).y} r="5" />}
      {list.map((s, sub) => s.nodes.map((n, i) => {
        const key = keyOf(sub, i), on = picked.includes(key);
        return on && (
          <g key={key}>
            <Bends n={n} />
            {(['hin', 'hout'] as const).map(h => { const p = n[h]; return p && <circle key={h} className="cv-hit" data-cv={`${h}-${key}`} cx={p.x} cy={p.y} r={hit} onPointerDown={e => press(e, () => pressHandle(e.nativeEvent, key, h))} />; })}
          </g>
        );
      }))}
      {list.map((s, sub) => s.nodes.map((n, i) => <Point key={keyOf(sub, i)} id={keyOf(sub, i)} n={n} on={picked.includes(keyOf(sub, i))} size={size} hit={hit * 0.9} press={press} />))}
    </g>
  );
}

function Point({ id, n, on, size, hit, press }: { id: NodeKey; n: PathNode; on: boolean; size: number; hit: number; press(e: React.PointerEvent, run: () => void): void }) {
  const shape = `cv-node${on ? ' is-picked' : ''}`;
  return (
    <g>
      {n.smooth ? <circle className={shape} cx={n.x} cy={n.y} r={size} /> : <rect className={shape} x={n.x - size} y={n.y - size} width={size * 2} height={size * 2} rx="1.5" />}
      <circle className="cv-hit" data-cv={`node-${id}`} cx={n.x} cy={n.y} r={hit}
        onPointerDown={e => { const { clientX, clientY } = e; press(e, () => pressNode(e.nativeEvent, id, () => { if (isDouble({ clientX, clientY }, id)) smoothPicked(!n.smooth); })); }} />
    </g>
  );
}
