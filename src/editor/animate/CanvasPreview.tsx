import { useEffect, useLayoutEffect, useRef } from 'react';
import { useStage } from '../canvas/StageContext';
import { followSelection } from './commands';
import { connect, refresh, usePreviewSplits } from './preview';
import { connectRecorder } from './record';

/** Draws nothing. Plays store.scrub on the elements of the canvas, and connects recording and the animation painter to it. */
export function CanvasPreview() {
  const { node } = useStage(), find = useRef(node), splits = usePreviewSplits();
  useLayoutEffect(() => { find.current = node; }, [node]);
  useEffect(() => connect(id => find.current(id)), []);
  useEffect(connectRecorder, []);
  useEffect(followSelection, []);
  // Text that was just drawn in parts has to take its place before anyone sees it.
  useLayoutEffect(refresh, [splits]);
  return null;
}
