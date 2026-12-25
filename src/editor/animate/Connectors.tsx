import { memo } from 'react';
import type { Id } from '../../model/types';
import { useBoard } from './board';
import type { Row } from './layout';

/** Lines from a chosen animation to the ones that wait for it. */
export const Connectors = memo(function Connectors({ rows, from, to, picked }: { rows: Row[]; from: number; to: number; picked: ReadonlySet<Id> }) {
  const { timing, place, scale, rowH } = useBoard(), at = new Map<Id, number>();
  rows.forEach((r, i) => { if (r.kind === 'anim' || (r.kind === 'element' && !r.open)) for (const s of r.slots) if (!at.has(s.anim.id)) at.set(s.anim.id, i); });
  const lines = timing.slots.flatMap(s => {
    if (s.dep < 0 || s.implicit) return [];
    const ref = timing.slots[s.dep], a = at.get(ref.anim.id), b = at.get(s.anim.id);
    if (a === undefined || b === undefined || Math.max(a, b) < from || Math.min(a, b) > to) return [];
    const section = place(s), after = s.anim.start.on === 'after';
    const x1 = section.x + (after ? ref.end : ref.start) * scale, x2 = section.x + s.start * scale, y1 = (a + 0.5) * rowH, y2 = (b + 0.5) * rowH;
    // Out of the side the bar ends on, then down or up, then into the start of the other one.
    const out = after ? x1 + 7 : Math.min(x1, x2) - 7, r = Math.min(5, Math.abs(y2 - y1) / 2), way = Math.sign(y2 - y1) || 1, turn = x2 - 2 >= out ? 1 : -1;
    const d = `M${x1} ${y1}H${out - (after ? r : -r)}Q${out} ${y1} ${out} ${y1 + way * r}V${y2 - way * r}Q${out} ${y2} ${out + turn * r} ${y2}H${x2 - 2}`;
    return [{ id: s.anim.id, d, x: x2, y: y2, on: picked.has(s.anim.id) || picked.has(ref.anim.id) }];
  });
  if (!lines.length) return null;
  return (
    <svg className="an-links" width="1" height="1" aria-hidden>
      {lines.map(l => <g key={l.id} className={l.on ? 'is-on' : ''}><path d={l.d} /><path className="an-link-tip" d={`M${l.x - 1} ${l.y}l-5 -3.500v7z`} /></g>)}
    </svg>
  );
});
