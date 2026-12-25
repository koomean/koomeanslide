/** On narrow tablets a panel lies over the right of the canvas. What is selected stays in the part that is left. */
import { elementBounds, unionRects } from '../../model/transform';
import { currentSlide, selectedElements, setView, useEditor, type View } from '../store';
import { useCanvas } from './canvasStore';
import { inSession } from './gestures/session';
import { slideSize } from './onScreen';
import { activeMatrix } from './tree';
import { besideCover, fitView } from './view';

/** Longer than the wait for the second half of a double tap, which must find the element where the first half did. */
const SETTLE = 450;

/** Call when the panel opens. Returns what to do when it closes: the view goes back, unless someone has moved it since. */
export function coverRight(cover: number): () => void {
  const before = useEditor.getState().view;
  let mine: View | null = null, timer = 0;
  const setCover = (px: number) => useCanvas.setState(s => ({ size: { ...s.size, cover: px } }));
  const look = () => {
    const state = useEditor.getState(), slide = currentSlide(), els = selectedElements(), { view } = state;
    if (!slide) return;
    const from = view.fit ? { ...view, x: 0 } : view === mine ? before : view, parent = activeMatrix(slide, state.groupId);
    const x = els.length ? besideCover(from, unionRects(els.map(e => elementBounds(e, parent))), useCanvas.getState().size, slideSize()) : from.x;
    if (Math.abs(x - view.x) < 1) return;
    setView({ ...view, x });
    mine = useEditor.getState().view;
  };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(() => (inSession() ? later() : look()), SETTLE); };
  setCover(cover);
  look();
  const off = useEditor.subscribe((s, old) => {
    if (s.selection !== old.selection) later();
    // Fitting puts the slide back in the middle of the whole canvas.
    else if (s.view !== old.view && s.view.fit && !s.view.x) look();
  });
  return () => {
    off(); clearTimeout(timer); setCover(0);
    const { view } = useEditor.getState();
    if (view.fit) fitView(); else if (view === mine) setView(before);
  };
}
