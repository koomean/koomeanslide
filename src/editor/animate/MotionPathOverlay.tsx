import { corners } from '../../model/transform';
import { useStage } from '../canvas/StageContext';
import { useEditor } from '../store';
import { placedOf, useSlide } from './facts';
import { polygon } from './overlayMath';
import { PathDraw } from './PathDraw';
import { PathView } from './PathEditor';
import { RecordLayer } from './RecordLayer';
import { useAnimUi } from './ui';
import './overlay.css';

/** Motion paths of the selected elements in slide coordinates, the tool that draws them, and the boxes to grab while recording. */
export function MotionPathOverlay() {
  const slide = useSlide(), w = useEditor(s => s.deck?.size.w ?? 0), h = useEditor(s => s.deck?.size.h ?? 0), tool = useEditor(s => s.tool), playing = useEditor(s => s.scrub?.playing ?? false);
  const shown = useEditor(s => s.scrub !== null), recording = useAnimUi(s => s.recording), editing = useEditor(s => s.editingId !== null);
  if (!slide || editing) return null;
  const drawing = tool.id === 'motion', idle = tool.id === 'select' || tool.id === 'hand';
  return (
    <svg className="an-overlay" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {idle && !playing && !recording && <Paths />}
      {idle && !playing && <Hovered />}
      {recording && shown && !playing && tool.id === 'select' && <RecordLayer />}
      {drawing && <PathDraw key={`${tool.elementId}${tool.mode}${tool.replaceAnimId ?? ''}`} tool={tool} />}
    </svg>
  );
}

function Paths() {
  const slide = useSlide()!, selection = useEditor(s => s.selection), picked = useEditor(s => s.selectedAnims), placed = placedOf(slide);
  const list = slide.animations.filter(a => a.cls === 'path' && a.path && selection.includes(a.target) && placed.has(a.target));
  // With one path picked its points can be edited. It is drawn last, so it lies on top of the others.
  const one = picked.length === 1 ? list.find(a => a.id === picked[0]) : undefined, rest = list.filter(a => a !== one);
  return <>{[...rest, ...(one ? [one] : [])].map(a => <PathView key={a.id} anim={a} at={placed.get(a.target)!} picked={a === one} slideAnims={slide.animations} />)}</>;
}

/** Shows which element a line in the list belongs to. */
function Hovered() {
  const slide = useSlide()!, id = useAnimUi(s => s.hover), { scale } = useStage(), at = id ? placedOf(slide).get(id) : undefined;
  return at ? <path className="an-hovered" d={polygon(corners(at.el, at.matrix))} strokeWidth={2.5 / scale} /> : null;
}
