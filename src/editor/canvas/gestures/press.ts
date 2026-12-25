/** What a press on the canvas does with the select tool. Tools have their own press handlers beside them in tools/. */
import type { Id, Pt, Slide } from '../../../model/types';
import { fillPictureBox } from '../insertPictures';
import { closeText, canHoldText, openText } from '../text/session';
import { currentSlide, select, setScrub, setTool, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { hitTest, type Hit } from '../hit';
import { isMac } from '../shortcutList';
import { slideSize, stageRoot, toSlide } from '../onScreen';
import { isInside, locate, type Located } from '../tree';
import { fitZoom } from '../view';
import { marqueeSession } from './marquee';
import { moveSession } from './move';
import { cancelSession, inSession, sessionMoved, startSession, type Session } from './session';
import { panSession } from './viewDrag';

type Press = PointerEvent;

export const SLACK = { mouse: 3, touch: 8 };
const slackOf = (e: Pick<Press, 'pointerType'>) => (e.pointerType === 'touch' ? SLACK.touch : SLACK.mouse);
const reachOf = (e: Pick<Press, 'pointerType'>) => (e.pointerType === 'touch' ? 14 : 5) / useEditor.getState().view.zoom;

/** Preliminaries shared by every press on the canvas and its handles. False when the press is not for them. */
export function takePress(e: Press): boolean {
  useCanvas.setState({ touch: e.pointerType === 'touch' });
  if (e.button !== 0 || (isMac && e.ctrlKey)) return false;
  e.preventDefault();
  stageRoot()?.focus({ preventScroll: true });
  return true;
}
/** For handles drawn on the canvas: starts a drag and keeps the press away from what lies below. */
export function grab(e: React.PointerEvent, session: () => Session): void {
  if (!takePress(e.nativeEvent)) return;
  e.stopPropagation();
  startSession(session(), e.nativeEvent);
}

/** Can the view be moved with one finger? Only when part of the slide is out of sight. */
export function isZoomedIn(): boolean {
  const { view } = useEditor.getState();
  return !view.fit && view.zoom > fitZoom(useCanvas.getState().size, slideSize()) * 1.02;
}

/* ------------------------------------------------------------ what is hit */

export interface Target { id: Id; group: Id | null; hit: Hit }

/** The element a click means: inside the open group a child of it, elsewhere the outermost group. */
export function targetAt(slide: Slide, p: Pt, reach: number): Target | null {
  const { deck, groupId } = useEditor.getState(), hit = deck && hitTest(slide.elements, p, deck.theme, reach);
  if (!hit) return null;
  const at = groupId ? hit.chain.indexOf(groupId) : -1;
  return at >= 0 && at + 1 < hit.chain.length ? { id: hit.chain[at + 1], group: groupId, hit } : { id: hit.chain[0], group: null, hit };
}

const above = (a: number[], b: number[]): boolean => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] > b[i];
  return a.length > b.length;
};

/** A selected element whose box holds the point, also where it is transparent. */
function selectedAt(slide: Slide, p: Pt): Located | null {
  const under = useEditor.getState().selection.map(id => locate(slide, id)).filter((at): at is Located => !!at && at.el.type !== 'line' && isInside(at, p));
  return under.sort((a, b) => (above(a.path, b.path) ? -1 : 1))[0] ?? null;
}

/* ----------------------------------------------------------------- clicks */

let last = { at: 0, x: 0, y: 0, id: '' as Id | '' };
/** Second click or tap close to the first one, on the same thing. */
export function isDouble(e: { clientX: number; clientY: number }, id: Id | ''): boolean {
  const reach = useCanvas.getState().touch ? 26 : 6, now = performance.now();
  const yes = now - last.at < 420 && last.id === id && Math.hypot(e.clientX - last.x, e.clientY - last.y) < reach;
  last = { at: yes ? 0 : now, x: e.clientX, y: e.clientY, id };
  return yes;
}

/** Double click: into a group, into the text, to the crop of a picture, or to the picture a box waits for. */
export function openElement(at: Located, e: { clientX: number; clientY: number }, hit: Hit | null): void {
  const { el, id } = at;
  if (el.locked) return;
  if (el.type === 'group') {
    const i = hit?.chain.indexOf(id) ?? -1, child = i >= 0 ? hit!.chain[i + 1] : undefined;
    select(child ? [child] : [], id);
  } else if (el.type === 'image') setTool({ id: 'crop', elementId: id });
  else if (el.placeholder === 'picture') fillPictureBox(id);
  else if (canHoldText(el)) openText(id, { caret: el.placeholder ? 'all' : el.text ? { left: e.clientX, top: e.clientY } : 'end' });
}

export function pressSelect(e: Press): void {
  const slide = currentSlide();
  if (!slide) return;
  const p = toSlide(e), slack = slackOf(e), touch = e.pointerType === 'touch', add = e.shiftKey || e.ctrlKey || e.metaKey;
  const target = targetAt(slide, p, reachOf(e)), aim = target && locate(slide, target.id), { selection } = useEditor.getState();
  const start = (session: Session) => startSession(session, e);

  if (add) {
    const has = !!target && selection.includes(target.id);
    if (!target || !aim) { start(marqueeSession(p, true, () => undefined, slack)); return; }
    const { id, group } = target, before = group === useEditor.getState().groupId ? selection : [];
    if (!has) select([...before, id], group);
    // Taking an element out of the selection waits for the release, because the press may be the start of a drag.
    const click = () => { if (has) select(selection.filter(s => s !== id)); };
    start(aim.el.locked ? marqueeSession(p, true, click, slack) : moveSession(p, click, slack));
    return;
  }

  const own = selectedAt(slide, p), chosen = !!target && selection.includes(target.id);
  const click = () => {
    const now = currentSlide(), id = target?.id ?? own?.id ?? '';
    const at = now && id ? locate(now, id) : null, twice = isDouble(e, id);
    if (twice && at && (chosen || own || selection.length === 0 || selection.includes(id))) { openElement(at, e, target?.hit ?? null); return; }
    if (target) { if (!chosen || selection.length > 1) select([target.id], target.group); }
    else if (!own || selection.length > 1) leave(slide, p);
  };
  if (chosen && !aim!.el.locked) { start(moveSession(p, click, slack)); return; }
  if (own && !own.el.locked && (!aim || above(own.path, aim.path))) { start(moveSession(p, click, slack)); return; }
  if (target && aim && !aim.el.locked) {
    if (!touch) { select([target.id], target.group); start(moveSession(p, () => { if (isDouble(e, target.id)) openElement(locate(currentSlide()!, target.id) ?? aim, e, target.hit); }, slack)); return; }
    if (isZoomedIn()) { start(panSession(e, click, slack)); return; }
    const move = moveSession(p, click, slack);
    start({ ...move, start(s) { select([target.id], target.group); move.start?.(s); } });
    return;
  }
  start(touch && isZoomedIn() ? panSession(e, click, slack) : marqueeSession(p, false, click, slack));
}

/** A click on nothing: first out of the group, then nothing is selected. */
function leave(slide: Slide, p: Pt): void {
  const { groupId } = useEditor.getState(), at = groupId ? locate(slide, groupId) : null;
  if (at && isInside(at, p)) select([], groupId);
  else select([], null);
}

/* ------------------------------------------------- right click, long press */

/** Makes sure the menu is about what lies under the pointer. */
export function selectForMenu(e: { clientX: number; clientY: number; pointerType?: string }): void {
  const slide = currentSlide(), { selection, editingId, tool } = useEditor.getState();
  if (!slide || editingId || tool.id !== 'select') return;
  const p = toSlide(e), target = targetAt(slide, p, reachOf({ pointerType: e.pointerType ?? 'mouse' }));
  if (target ? selection.includes(target.id) : selectedAt(slide, p)) return;
  if (target) select([target.id], target.group); else if (selection.length) select([], null);
}

const HOLD_MS = 480;
let hold = 0;
/** Holding a finger still opens the menu, like a right click. */
function watchHold(e: Press): void {
  clearTimeout(hold);
  if (e.pointerType !== 'touch') return;
  const { clientX, clientY } = e;
  hold = window.setTimeout(() => {
    if (!inSession() || sessionMoved()) return;
    cancelSession();
    selectForMenu({ clientX, clientY, pointerType: 'touch' });
    navigator.vibrate?.(8);
    stageRoot()?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }));
  }, HOLD_MS);
}

/** A press on the canvas itself with the select tool. */
export function pressCanvas(e: Press): void {
  const { scrub, editingId } = useEditor.getState();
  if (editingId) closeText();
  if (scrub) setScrub(null);
  pressSelect(e);
  watchHold(e);
}

/** Element under the mouse, for the outline that shows what a click would select. */
export function hoverAt(e: { clientX: number; clientY: number }): Id | null {
  const slide = currentSlide();
  return slide ? targetAt(slide, toSlide(e), 5 / useEditor.getState().view.zoom)?.id ?? null : null;
}
