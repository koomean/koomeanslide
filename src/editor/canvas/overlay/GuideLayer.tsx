/** Grid, deck guides, smart guides with their distances, the selection frame and the hover outline. */
import type { DeckSettings } from '../../../model/types';
import { corners, elementMatrix, multiply } from '../../../model/transform';
import { linePath } from '../../../render/shapes';
import { beginGesture, cancelGesture, currentSlide, endGesture, updateGesture, useEditor } from '../../store';
import { showDrag, useCanvas } from '../canvasStore';
import { grab } from '../gestures/press';
import type { Session } from '../gestures/session';
import type { Guide } from '../snap';
import { toSlide } from '../onScreen';
import { locate } from '../tree';
import { polygon, useViewBox, type ViewBox } from './useViewBox';

export function GridLayer() {
  const grid = useEditor(s => s.deck?.settings.grid ?? 0), guides = useEditor(s => s.deck?.settings.guides), view = useViewBox();
  return (
    <g>
      {grid > 0 && <Grid step={grid} view={view} />}
      {guides?.map((g, i) => <DeckGuide key={i} index={i} guide={g} view={view} />)}
    </g>
  );
}

function Grid({ step, view: { zoom, o, slide } }: { step: number; view: ViewBox }) {
  let size = step * zoom;
  while (size < 7) size *= 2;
  return (
    <>
      <pattern id="cv-grid" width={size} height={size} x={o.x} y={o.y} patternUnits="userSpaceOnUse"><path className="cv-grid" d={`M${size} 0H0V${size}`} /></pattern>
      <rect x={o.x} y={o.y} width={slide.w * zoom} height={slide.h * zoom} fill="url(#cv-grid)" />
    </>
  );
}

function DeckGuide({ guide: { axis, at }, index, view }: { guide: DeckSettings['guides'][number]; index: number; view: ViewBox }) {
  const x = axis === 'x' ? view.o.x + at * view.zoom : 0, y = axis === 'y' ? view.o.y + at * view.zoom : 0;
  const d = axis === 'x' ? `M${x} 0V${view.canvas.h}` : `M0 ${y}H${view.canvas.w}`;
  return (
    <g className="cv-guide">
      <path className="cv-guide-line" d={d} />
      <path className="cv-guide-hit" data-cv={`guide-${index}`} d={d} style={{ cursor: axis === 'x' ? 'ew-resize' : 'ns-resize' }} onPointerDown={e => { if (useEditor.getState().tool.id === 'select') grab(e, () => guideSession(index, axis)); }} />
    </g>
  );
}

/** Drags a guide. Dropped beside the slide it is gone. */
function guideSession(index: number, axis: 'x' | 'y'): Session {
  return {
    slack: 2, cursor: axis === 'x' ? 'ew-resize' : 'ns-resize', start: beginGesture,
    move(s) {
      const at = Math.round(toSlide(s)[axis]), size = useEditor.getState().deck!.size, off = at < -4 || at > (axis === 'x' ? size.w : size.h) + 4;
      updateGesture(deck => { if (off) deck.settings.guides.splice(index, 1, { axis, at: -1e4 }); else deck.settings.guides[index].at = at; });
      showDrag({ readout: { text: off ? '×' : String(at), x: s.clientX, y: s.clientY } });
    },
    end(_s, moved) {
      if (!moved) return;
      const gone = useEditor.getState().deck?.settings.guides[index]?.at === -1e4;
      if (gone) updateGesture(deck => { deck.settings.guides.splice(index, 1); });
      endGesture();
    },
    cancel: cancelGesture,
  };
}

export function SmartGuides() {
  const guides = useCanvas(s => s.guides), view = useViewBox();
  if (!guides.length) return null;
  return <g className="cv-smart">{guides.map((g, i) => <Smart key={i} g={g} view={view} />)}</g>;
}

function Smart({ g, view }: { g: Guide; view: ViewBox }) {
  if (g.kind === 'point') { const p = view.at(g); return <circle className="cv-smart-point" cx={p.x} cy={p.y} r="5" />; }
  const across = g.axis === 'x';
  if (g.kind === 'line') {
    const a = view.at(across ? { x: g.at, y: g.from } : { x: g.from, y: g.at }), b = view.at(across ? { x: g.at, y: g.to } : { x: g.to, y: g.at });
    return <path className="cv-smart-line" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />;
  }
  const a = view.at(across ? { x: g.from, y: g.at } : { x: g.at, y: g.from }), b = view.at(across ? { x: g.to, y: g.at } : { x: g.at, y: g.to });
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, w = g.label.length * 6.6 + 10, tick = 4;
  const ticks = across ? `M${a.x} ${a.y - tick}V${a.y + tick}M${b.x} ${b.y - tick}V${b.y + tick}` : `M${a.x - tick} ${a.y}H${a.x + tick}M${b.x - tick} ${b.y}H${b.x + tick}`;
  // A label that does not fit into the gap sits beside it.
  const tight = Math.hypot(b.x - a.x, b.y - a.y) < (across ? w + 8 : 24), lx = across || !tight ? mx : mx + w / 2 + 8, ly = across && tight ? my - 15 : my;
  return (
    <g>
      <path className="cv-smart-gap" d={`M${a.x} ${a.y}L${b.x} ${b.y}${ticks}`} />
      <rect className="cv-smart-tag" x={lx - w / 2} y={ly - 8} width={w} height="16" rx="4" /><text className="cv-smart-text" x={lx} y={ly + 4}>{g.label}</text>
    </g>
  );
}

export function MarqueeLayer() {
  const area = useCanvas(s => s.marquee), view = useViewBox();
  if (!area) return null;
  const p = view.at(area);
  return <rect className="cv-marquee" x={p.x} y={p.y} width={area.w * view.zoom} height={area.h * view.zoom} />;
}

export function HoverLayer() {
  const id = useCanvas(s => (s.busy ? null : s.hover)), slide = useEditor(currentSlide), taken = useEditor(s => !!id && s.selection.includes(id));
  const idle = useEditor(s => s.tool.id === 'select' && !s.scrub && !s.editingId), view = useViewBox();
  const at = id && slide && idle && !taken ? locate(slide, id) : null;
  if (!at) return null;
  if (at.el.type !== 'line') return <path className="cv-hover" d={polygon(corners(at.el, at.parent).map(view.at))} />;
  const m = multiply(at.parent, elementMatrix(at.el)), z = view.zoom;
  return <path className="cv-hover" d={linePath(at.el)} vectorEffect="non-scaling-stroke" transform={`matrix(${m[0] * z} ${m[1] * z} ${m[2] * z} ${m[3] * z} ${view.o.x + m[4] * z} ${view.o.y + m[5] * z})`} />;
}
