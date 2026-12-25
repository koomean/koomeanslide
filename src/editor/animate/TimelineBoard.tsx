import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ContextMenu, t } from '../../ui';
import { useEditor } from '../store';
import { type Board, BoardContext, HEAD_H, sectionIn } from './board';
import { onBoardKey } from './boardKeys';
import { Connectors } from './Connectors';
import { NEW_CLICK_W } from './drag';
import { addKeyAt } from './keyCommands';
import { barBox, type Row, totalWidth } from './layout';
import { animMenu } from './menu';
import { Playhead, TimelineRuler } from './TimelineRuler';
import { TimelineRow } from './TimelineRow';
import { useAnimUi } from './ui';
import { useBoardPointer } from './useBoardPointer';

/** Positions round to this, so scrolling redraws only now and then. */
const CHUNK = 240;
interface Window { left: number; right: number; top: number; bottom: number }

/** Rows, ruler and playhead in one scrolling area. Draws only the rows and marks that can be seen. */
export function TimelineBoard({ board: fixed, rows, scroller }: { board: Board; rows: Row[]; scroller: RefObject<HTMLDivElement | null> }) {
  const [win, setWin] = useState<Window>({ left: 0, right: 2000, top: 0, bottom: 800 });
  const { view: drag, box, handlers } = useBoardPointer(scroller, fixed, rows);
  const board = useMemo((): Board => (drag ? { ...fixed, sections: drag.sections, place: s => sectionIn(drag.sections, drag.tracks.get(s.anim.id) ?? null) } : fixed), [fixed, drag?.sections, drag?.tracks]);
  const { sections, rowH, side } = board, width = side + totalWidth(sections) + NEW_CLICK_W, height = rows.length * rowH;
  const pickedList = useEditor(s => s.selectedAnims), selection = useEditor(s => s.selection), picked = useMemo(() => new Set(pickedList), [pickedList]), near = useMemo(() => new Set(selection), [selection]);
  const hasKeys = useAnimUi(s => s.keys.length > 0);

  useLayoutEffect(() => {
    const el = scroller.current!;
    const read = () => {
      const left = Math.floor(el.scrollLeft / CHUNK - 0.5) * CHUNK, top = Math.floor(el.scrollTop / CHUNK - 0.5) * CHUNK;
      const next = { left, top, right: Math.ceil((el.scrollLeft + el.clientWidth) / CHUNK + 0.5) * CHUNK, bottom: Math.ceil((el.scrollTop + el.clientHeight) / CHUNK + 0.5) * CHUNK };
      setWin(old => (old.left === next.left && old.right === next.right && old.top === next.top && old.bottom === next.bottom ? old : next));
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => { el.removeEventListener('scroll', read); watch.disconnect(); };
  }, [scroller]);

  // Brings what was picked elsewhere into view.
  const lead = pickedList.at(-1), latest = useRef({ rows, board });
  useEffect(() => { latest.current = { rows, board }; });
  useEffect(() => {
    const el = scroller.current, { rows: list, board: b } = latest.current;
    if (!lead || !el || el.contains(document.activeElement)) return;
    const i = list.findIndex(r => (r.kind === 'anim' || (r.kind === 'element' && !r.open)) && r.slots.some(s => s.anim.id === lead)), slot = b.timing.byId.get(lead);
    if (i < 0 || !slot) return;
    const top = i * b.rowH, room = el.clientHeight - HEAD_H - b.rowH, section = b.sections.find(s => s.track === slot.track)!, x = section.x + barBox(slot, slot.anim, section, b.scale).left;
    if (top < el.scrollTop || top > el.scrollTop + room) el.scrollTop = Math.max(0, top - room / 2);
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - b.side - 40) el.scrollLeft = Math.max(0, x - 60);
  }, [lead, scroller]);

  const follow = (x: number, playing: boolean) => {
    const el = scroller.current, dragged = document.activeElement === el && drag;
    if (!el || !playing || dragged) return;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - side - 50) el.scrollLeft = Math.max(0, x - 50);
  };
  const scrubScroll = (clientX: number) => {
    const el = scroller.current!, r = el.getBoundingClientRect();
    if (clientX > r.right - 24) el.scrollLeft += 12; else if (clientX < r.left + side + 16) el.scrollLeft -= 12;
  };
  const from = Math.max(0, Math.floor(win.top / rowH)), to = Math.min(rows.length, Math.ceil(win.bottom / rowH)), seen = { left: win.left, right: win.right };
  const view = useMemo(() => seen, [win.left, win.right]);
  return (
    <BoardContext value={board}>
      <ContextMenu items={animMenu(pickedList)}>
        <div ref={scroller} className={`an-board${drag ? ' is-dragging' : ''}`} tabIndex={0} role="group" aria-label={t('Animations over time', 'แอนิเมชันตามเวลา')}
          {...handlers} onKeyDown={e => { delete e.currentTarget.dataset.quiet; onBoardKey(e, board, rows); }}
          onDoubleClick={e => {
            handlers.onDoubleClick(e);
            // Double-click between two keyframes adds one there.
            const lane = (e.target as Element).closest('.is-prop')?.querySelector<HTMLElement>('.an-keys');
            if (!lane || (e.target as Element).closest('[data-key], .an-row-name')) return;
            const r = lane.getBoundingClientRect(), [anim, prop] = lane.dataset.keys!.split('|');
            addKeyAt(anim, prop as never, Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))));
          }}>
          <div className="an-board-size" style={{ width, height: HEAD_H + height + 24 }}>
            <div className="an-board-head" style={{ height: HEAD_H }}>
              <div className="an-corner" style={{ width: side }}>{t('Elements', 'วัตถุ')}</div>
              <TimelineRuler view={view} onScrub={scrubScroll} />
            </div>
            <div className="an-board-body" style={{ height }}>
              {rows.slice(from, to).map((r, i) => <TimelineRow key={r.key} row={r} top={(from + i) * rowH} picked={picked} near={near.has(r.target)} view={view} />)}
              <div className="an-over" style={{ left: side }}>
                <Connectors rows={rows} from={from} to={to} picked={picked} />
                {sections.map(s => (s.kind === 'auto' ? null : <i key={s.track} className="an-marker" style={{ left: s.x - 1 }} />))}
                {drag?.moving && <div className={`an-new${drag.toNew ? ' is-over' : ''}`} style={{ left: totalWidth(sections) + 10, width: NEW_CLICK_W - 24 }}><span>{t('New click', 'คลิกใหม่')}</span></div>}
                {drag?.guide != null && <i className="an-guide" style={{ left: drag.guide }} />}
                <Playhead onMove={follow} />
                {box && <i className="an-marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
              </div>
            </div>
          </div>
        </div>
      </ContextMenu>
      {drag && <output className="an-hint" style={{ left: `min(${drag.hint.x}px, 100vw - 170px)`, top: drag.hint.y }}>{drag.hint.text}{hasKeys ? '' : drag.toNew ? ` · ${t('New click', 'คลิกใหม่')}` : ''}</output>}
    </BoardContext>
  );
}
