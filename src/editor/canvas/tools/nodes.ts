/** Editing the points of a path, a preset shape or the outline of a picture. Points live in the element's own box here. */
import { create } from 'zustand';
import type { Geometry, ImageElement, Pt, Rect, ShapeElement, Slide, SubPath } from '../../../model/types';
import { apply, elementMatrix, invert, type Mat } from '../../../model/transform';
import { closePath, deleteNode, insertNode, moveHandle, moveNode, nearestOnPath, normalizePath, openPath, setSmooth, toPathGeometry, type HandleKey } from '../../../geometry/edit';
import { mapSubpaths } from '../../../geometry/cubic';
import { beginGesture, cancelGesture, currentSlide, endGesture, mutate, setTool, updateGesture, useEditor } from '../../store';
import { boxOf, pin } from '../boxMath';
import { showDrag } from '../canvasStore';
import { matrixOf, SNAP_PX } from '../gestures/move';
import { startSession } from '../gestures/session';
import { straighten } from '../lineMath';
import { snapPoint, snapTargets } from '../snap';
import { toSlide } from '../onScreen';
import { elementAt, locate, refitAncestors, slideIndex, type Located } from '../tree';

export type NodeKey = `${number}.${number}`;
export const keyOf = (sub: number, index: number): NodeKey => `${sub}.${index}`;
export const parseKey = (key: NodeKey): [number, number] => key.split('.').map(Number) as [number, number];

export interface NodesState { picked: NodeKey[]; /** point on the outline where a double click adds a node */ add: Pt | null }
export const useNodes = create<NodesState>(() => ({ picked: [], add: null }));
export const pickNodes = (picked: NodeKey[]): void => useNodes.setState({ picked });

type Editable = ShapeElement | ImageElement;
export const canEditNodes = (el: { type: string } | null | undefined): el is Editable => el?.type === 'shape' || el?.type === 'image';
const geometryOf = (el: Editable): Geometry => (el.type === 'shape' ? el.geom : el.mask);

export function nodesTarget(): (Located & { el: Editable }) | null {
  const { tool } = useEditor.getState(), slide = currentSlide(), at = tool.id === 'nodes' && slide ? locate(slide, tool.elementId) : null;
  return at && canEditNodes(at.el) ? at as Located & { el: Editable } : null;
}

/** The outline as points in the element's box, whatever it was made from. */
export const outlineOf = (el: Editable): SubPath[] => toPathGeometry(geometryOf(el), el.w, el.h).subpaths;

/** Stores changed points. A shape's box closes around them again and stays where it is; a picture keeps its box. Mutates. */
export function writeOutline(el: Editable, subpaths: SubPath[]): void {
  const now = geometryOf(el), evenOdd = now.kind === 'path' && now.evenOdd;
  if (el.type === 'image') { el.mask = { kind: 'path', vw: el.w, vh: el.h, subpaths, ...(evenOdd ? { evenOdd: true } : {}) }; return; }
  const { geom, rect } = normalizePath(subpaths, evenOdd), at = apply(elementMatrix(el), { x: rect.x, y: rect.y });
  Object.assign(el, pin({ ...boxOf(el), w: rect.w, h: rect.h }, 0, 0, at), { geom });
}

function change(recipe: (subpaths: SubPath[]) => SubPath[] | null, picked?: NodeKey[]): void {
  const at = nodesTarget(), index = slideIndex();
  if (!at) return;
  const next = recipe(outlineOf(at.el));
  if (!next) return;
  if (!next.some(s => s.nodes.length > 1)) { setTool({ id: 'select' }); return; }
  mutate(deck => {
    const slide = deck.slides[index] as Slide;
    writeOutline(elementAt(slide, at.path) as Editable, next);
    refitAncestors(slide, at.path);
  });
  if (picked) pickNodes(picked);
}

/* --------------------------------------------------------------- commands */

/** Removes the picked points. A shape keeps at least one side. */
export function deletePicked(): void {
  const keys = [...useNodes.getState().picked].map(parseKey).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  if (!keys.length) return;
  change(list => {
    const next = keys.reduce((s, [sub, i]) => deleteNode(s, sub, i), list);
    return next.length ? next : null;
  }, []);
}
export function smoothPicked(smooth: boolean): void {
  const { picked } = useNodes.getState();
  change(list => picked.map(parseKey).reduce((s, [sub, i]) => setSmooth(s, sub, i, smooth), list), picked);
}
/** Opens a closed outline at the picked point, or joins the ends of an open one. */
export function toggleClosed(): void {
  const [sub, i] = parseKey(useNodes.getState().picked[0] ?? keyOf(0, 0));
  change(list => (list[sub]?.closed ? openPath(list, sub, i) : closePath(list, sub)), []);
}
export function nudgePicked(dx: number, dy: number): boolean {
  const at = nodesTarget(), { picked } = useNodes.getState(), index = slideIndex();
  if (!at || !picked.length) return false;
  const inv = invert(matrixOf(at)), d = { x: inv[0] * dx + inv[2] * dy, y: inv[1] * dx + inv[3] * dy }, next = shift(outlineOf(at.el), picked, d);
  mutate(deck => { const slide = deck.slides[index] as Slide; writeOutline(elementAt(slide, at.path) as Editable, next); refitAncestors(slide, at.path); }, { key: `nodes-${at.id}` });
  return true;
}
export function cycleNode(dir: 1 | -1): void {
  const at = nodesTarget();
  if (!at) return;
  const all = outlineOf(at.el).flatMap((s, sub) => s.nodes.map((_, i) => keyOf(sub, i))), now = all.indexOf(useNodes.getState().picked[0]);
  pickNodes([all[(now < 0 ? (dir > 0 ? 0 : all.length - 1) : now + dir + all.length) % all.length]]);
}

const shift = (list: SubPath[], picked: NodeKey[], d: Pt): SubPath[] =>
  picked.map(parseKey).reduce((s, [sub, i]) => { const n = s[sub]?.nodes[i]; return n ? moveNode(s, sub, i, { x: n.x + d.x, y: n.y + d.y }) : s; }, list);

/* ------------------------------------------------------------------ drags */

function drag(e: PointerEvent, slack: number, compute: (start: SubPath[], p: Pt, inv: Mat, keys: { shift: boolean; alt: boolean; mod: boolean }) => SubPath[], onClick?: () => void): void {
  const at = nodesTarget(), index = slideIndex();
  if (!at) return;
  const inv = invert(matrixOf(at)), start = outlineOf(at.el);
  startSession({
    busy: 'adjust', cursor: 'default', slack,
    start: beginGesture,
    move(s) {
      const next = compute(start, toSlide(s), inv, s);
      updateGesture(deck => { const slide = deck.slides[index] as Slide; writeOutline(elementAt(slide, at.path) as Editable, next); refitAncestors(slide, at.path); });
    },
    end(_s, moved) { if (moved) endGesture(); else onClick?.(); },
    cancel: cancelGesture,
  }, e);
}

export function pressNode(e: PointerEvent, key: NodeKey, onClick: () => void): void {
  const at = nodesTarget(), { picked } = useNodes.getState(), { deck, view } = useEditor.getState(), slide = currentSlide();
  if (!at || !deck || !slide) return;
  const had = picked.includes(key), add = e.shiftKey || e.ctrlKey || e.metaKey;
  const now = add ? (had ? picked : [...picked, key]) : had ? picked : [key], [sub, i] = parseKey(key);
  pickNodes(now);
  const m = matrixOf(at), node = outlineOf(at.el)[sub].nodes[i], home = apply(m, node), press = toSlide(e), offset = { x: home.x - press.x, y: home.y - press.y };
  const near = snapTargets(slide.elements, deck, new Set([slide.elements[at.path[0]].id]));
  drag(e, e.pointerType === 'touch' ? 8 : 2, (start, p, inv, keys) => {
    let to = { x: p.x + offset.x, y: p.y + offset.y };
    if (keys.shift) { to = straighten(home, to, 90); showDrag({ guides: [] }); }
    else if (!keys.mod) { const snap = snapPoint(to, near, SNAP_PX / view.zoom); to = snap.p; showDrag({ guides: snap.guides }); }
    const q = apply(inv, to);
    return shift(start, now, { x: q.x - node.x, y: q.y - node.y });
  }, () => { if (add && had) pickNodes(picked.filter(k => k !== key)); else if (!add) pickNodes([key]); onClick(); });
}

export function pressHandle(e: PointerEvent, key: NodeKey, handle: HandleKey): void {
  const [sub, i] = parseKey(key);
  drag(e, 0, (start, p, inv, keys) => {
    const n = start[sub].nodes[i], q = apply(inv, p);
    return moveHandle(start, sub, i, handle, keys.shift ? straighten(n, q) : q, keys.alt);
  });
}

/** Adds a point where the outline was double clicked. */
export function addNodeAt(p: Pt, limit: number): boolean {
  const at = nodesTarget();
  if (!at) return false;
  const list = outlineOf(at.el), hit = nearestOnPath(list, apply(invert(matrixOf(at)), p));
  if (!hit || hit.distance > limit) return false;
  change(() => insertNode(list, hit.sub, hit.segment, hit.t), [keyOf(hit.sub, hit.segment + 1)]);
  return true;
}

export function nodesInArea(area: Rect): NodeKey[] {
  const at = nodesTarget();
  if (!at) return [];
  return mapSubpaths(outlineOf(at.el), p => apply(matrixOf(at), p)).flatMap((s, sub) =>
    s.nodes.flatMap((n, i) => (n.x >= area.x && n.x <= area.x + area.w && n.y >= area.y && n.y <= area.y + area.h ? [keyOf(sub, i)] : [])));
}

/** A press beside the points: marquee over points, double click on the outline adds one, a click far away leaves the tool. */
export function pressNodesArea(e: PointerEvent, twice: () => boolean): void {
  const from = toSlide(e), at = nodesTarget(), { zoom } = useEditor.getState().view, before = useNodes.getState().picked, add = e.shiftKey;
  const reach = (e.pointerType === 'touch' ? 18 : 8) / zoom;
  const hit = at && nearestOnPath(outlineOf(at.el), apply(invert(matrixOf(at)), from)), near = !!hit && hit.distance <= reach;
  startSession({
    busy: 'marquee', cursor: 'crosshair', slack: e.pointerType === 'touch' ? 8 : 3,
    move(s) {
      const to = toSlide(s), area = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
      showDrag({ marquee: area });
      pickNodes([...new Set([...(add ? before : []), ...nodesInArea(area)])]);
    },
    end(_s, moved) {
      if (moved) return;
      const again = twice();
      if (near) { if (again) addNodeAt(from, reach); return; }
      if (before.length) pickNodes([]); else setTool({ id: 'select' });
    },
    cancel() { pickNodes(before); },
  }, e);
}

export function hoverOutline(e: PointerEvent): void {
  const at = nodesTarget(), { zoom } = useEditor.getState().view;
  const hit = at && nearestOnPath(outlineOf(at.el), apply(invert(matrixOf(at)), toSlide(e)));
  const add = hit && hit.distance * zoom < 8 ? hit.point : null, now = useNodes.getState().add;
  if (add !== now && (add || now)) useNodes.setState({ add });
}
