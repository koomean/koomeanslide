/** One pointer drag at a time. Moves are handled once per frame, and pressing a modifier or Escape in the middle counts. */
import { clearDrag, showDrag, type Busy } from '../canvasStore';
import { stageRoot } from '../onScreen';

export interface Sample {
  clientX: number; clientY: number;
  shift: boolean; alt: boolean;
  /** Ctrl, or Cmd on a Mac */
  mod: boolean;
  pressure: number;
  /** positions between two frames, for drawing by hand */
  trail: { clientX: number; clientY: number }[];
}

export interface Session {
  busy?: Busy;
  /** cursor while dragging, over everything */
  cursor?: string;
  /** px the pointer must travel first. A press that stays inside it ends as a click. */
  slack?: number;
  /** the drag really begins, after the slack */
  start?(s: Sample): void;
  move(s: Sample): void;
  /** moved is false for a click */
  end(s: Sample, moved: boolean): void;
  cancel?(): void;
}

interface Active { session: Session; pointerId: number; from: { x: number; y: number }; last: Sample; moved: boolean; frame: number; stop(): void }
let active: Active | null = null;

type AnyPointer = Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey' | 'pressure'> & { getCoalescedEvents?(): PointerEvent[] };
export const sampleOf = (e: AnyPointer): Sample => {
  const trail = e.getCoalescedEvents?.() ?? [];
  return {
    clientX: e.clientX, clientY: e.clientY, shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey, pressure: e.pressure,
    trail: (trail.length ? trail : [e]).map(p => ({ clientX: p.clientX, clientY: p.clientY })),
  };
};

export const inSession = (): boolean => active !== null;
export const sessionMoved = (): boolean => !!active?.moved;

function flush(): void {
  const a = active;
  if (!a) return;
  if (a.frame) { cancelAnimationFrame(a.frame); a.frame = 0; }
  if (!a.moved) return;
  const { last } = a;
  a.session.move(last);
  last.trail = [];
}

function schedule(): void {
  if (active && !active.frame) active.frame = requestAnimationFrame(() => { if (active) { active.frame = 0; flush(); } });
}

/** Takes over the pointer until it is released. A running session is cancelled first. */
export function startSession(session: Session, e: AnyPointer & { pointerId: number; pointerType?: string }): void {
  cancelSession();
  const root = stageRoot(), { pointerId } = e, slack = session.slack ?? 0;
  try { root?.setPointerCapture(pointerId); } catch { /* the pointer is already up, or it is a synthetic event */ }

  const begin = (s: Sample) => {
    if (!active) return;
    active.moved = true;
    if (session.busy) showDrag({ busy: session.busy });
    session.start?.(s);
  };
  const onMove = (ev: PointerEvent) => {
    if (!active || ev.pointerId !== pointerId) return;
    const s = sampleOf(ev);
    s.trail = [...active.last.trail, ...s.trail];
    active.last = s;
    if (!active.moved) {
      if (Math.hypot(ev.clientX - active.from.x, ev.clientY - active.from.y) < slack) return;
      begin(s);
    }
    schedule();
  };
  const onUp = (ev: PointerEvent) => {
    if (!active || ev.pointerId !== pointerId) return;
    flush();
    const { last, moved } = active;
    finish();
    session.end({ ...last, clientX: ev.clientX, clientY: ev.clientY, shift: ev.shiftKey, alt: ev.altKey, mod: ev.ctrlKey || ev.metaKey }, moved);
  };
  const onLost = (ev: PointerEvent) => { if (ev.pointerId === pointerId) cancelSession(); };
  const onKey = (ev: KeyboardEvent) => {
    if (!active?.moved || !['Shift', 'Alt', 'Control', 'Meta'].includes(ev.key)) return;
    ev.preventDefault();
    active.last = { ...active.last, shift: ev.shiftKey, alt: ev.altKey, mod: ev.ctrlKey || ev.metaKey };
    schedule();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onLost);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  if (session.cursor) document.documentElement.style.setProperty('--cv-drag', session.cursor);
  root?.classList.toggle('is-dragging', !!session.cursor);

  active = {
    session, pointerId, from: { x: e.clientX, y: e.clientY }, last: sampleOf(e), moved: false, frame: 0,
    stop() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onLost);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      root?.classList.remove('is-dragging');
      if (root?.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
    },
  };
  if (!slack) begin(active.last);
}

function finish(): void {
  if (active?.frame) cancelAnimationFrame(active.frame);
  active?.stop();
  active = null;
  clearDrag();
}

/** Puts everything back as it was before the drag. False when nothing was running. */
export function cancelSession(): boolean {
  if (!active) return false;
  const { session, moved } = active;
  finish();
  if (moved || !session.slack) session.cancel?.();
  return true;
}
