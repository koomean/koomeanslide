/**
 * Motion path geometry. Nodes are offsets from the element's resting centre, measured along the slide: the engine undoes the turn
 * of groups around the element, so a path that goes right goes right on screen.
 */
import { moveHandle } from '../../geometry/edit';
import { apply, type Found } from '../../model/transform';
import type { Animation, MotionPath, PathNode, Pt, SubPath } from '../../model/types';

export const restCentre = ({ el, parentMatrix }: Pick<Found, 'el' | 'parentMatrix'>): Pt => apply(parentMatrix, { x: el.x + el.w / 2, y: el.y + el.h / 2 });

const plus = (p: Pt | undefined, dx: number, dy: number): Pt | undefined => p && { x: p.x + dx, y: p.y + dy };
export const shiftNodes = (nodes: readonly PathNode[], dx: number, dy: number): PathNode[] => nodes.map(n => {
  const out: PathNode = { ...n, x: n.x + dx, y: n.y + dy };
  if (n.hin) out.hin = plus(n.hin, dx, dy);
  if (n.hout) out.hout = plus(n.hout, dx, dy);
  return out;
});
const ONE = 1000;
const neat = (v: number): number => Math.round(v * ONE) / ONE + 0;
/** Two decimals more than anyone can see, so files stay small. */
export const neatNodes = (nodes: readonly PathNode[]): PathNode[] => nodes.map(n => ({
  x: neat(n.x), y: neat(n.y), ...(n.hin ? { hin: { x: neat(n.hin.x), y: neat(n.hin.y) } } : {}), ...(n.hout ? { hout: { x: neat(n.hout.x), y: neat(n.hout.y) } } : {}), ...(n.smooth ? { smooth: true } : {}),
}));

/** Where a path leaves the element, as an offset from rest. */
export function endOffset(anim: Animation): Pt {
  const nodes = anim.path?.nodes;
  if (!nodes?.length || anim.after === 'reset') return { x: 0, y: 0 };
  const end = anim.path!.closed || anim.autoReverse ? nodes[0] : nodes[nodes.length - 1];
  return { x: end.x, y: end.y };
}
/** Where the next path of an element should begin: at the end of the last one in play order. */
export function nextStart(animations: readonly Animation[], target: string, except?: string): Pt {
  const last = animations.findLast(a => a.target === target && a.cls === 'path' && a.path && a.id !== except);
  return last ? endOffset(last) : { x: 0, y: 0 };
}

/** Moves the start of a preset path (which begins at 0,0) to an offset. */
export const placePath = (path: MotionPath, at: Pt): MotionPath => ({ ...path, nodes: shiftNodes(path.nodes, at.x - (path.nodes[0]?.x ?? 0), at.y - (path.nodes[0]?.y ?? 0)) });

export const asSubPath = (path: Pick<MotionPath, 'nodes' | 'closed'>): SubPath[] => [{ closed: path.closed, nodes: path.nodes }];

/**
 * A freehand line as a path that begins where the element is. A line that starts on the element is pulled onto its centre;
 * one that starts elsewhere is reached in a straight run first.
 */
export function anchorNodes(nodes: PathNode[], anchor: Pt, reach: number): PathNode[] {
  if (!nodes.length) return nodes;
  const [first] = nodes, dx = anchor.x - first.x, dy = anchor.y - first.y;
  if (Math.hypot(dx, dy) > reach) return [{ x: anchor.x, y: anchor.y }, ...nodes];
  const head: PathNode = { x: anchor.x, y: anchor.y };
  if (first.hout) head.hout = plus(first.hout, dx, dy);
  return [head, ...nodes.slice(1)];
}

/** Dragging a handle out of a corner while drawing makes it smooth in both directions. */
export const pullHandle = (nodes: PathNode[], index: number, to: Pt): PathNode[] => {
  const n = nodes[index], mirrored: PathNode = { ...n, smooth: true, hin: index > 0 ? { x: 2 * n.x - to.x, y: 2 * n.y - to.y } : undefined };
  return moveHandle([{ closed: false, nodes: nodes.map((x, i) => (i === index ? mirrored : x)) }], 0, index, 'hout', to)[0].nodes;
};
