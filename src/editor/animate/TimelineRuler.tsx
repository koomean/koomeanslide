import { MousePointerClick, Pointer, Zap } from 'lucide-react';
import { memo, useEffect, useRef, type RefObject } from 'react';
import { t } from '../../ui';
import { useBoard } from './board';
import { sectionName, shortSectionName } from './labels';
import { formatTick, type Section, tickSteps, timeAt } from './layout';
import { playPreview, seek, watchTime } from './preview';

/** Steps with their clocks. Drag anywhere on it to move the playhead. */
export function TimelineRuler({ view, onScrub }: { view: { left: number; right: number }; onScrub(clientX: number): void }) {
  const { sections, scale, timing } = useBoard(), lane = useRef<HTMLDivElement>(null), moving = useRef(false);
  const go = (clientX: number, snap: boolean, commit: boolean) => {
    const box = lane.current!.getBoundingClientRect(), { section, ms } = timeAt(sections, clientX - box.left, scale), reach = 5 / scale;
    let at = Math.min(ms, section.w / scale);
    if (snap) {
      const near = timing.slots.filter(s => s.track === section.track).flatMap(s => [s.start, s.end]).concat(0).filter(v => Math.abs(v - at) <= reach);
      at = near.length ? near.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : at;
    }
    seek(section.index, Math.round(at / 10) * 10, commit);
  };
  return (
    <div className="an-ruler" ref={lane}
      onPointerDown={e => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        moving.current = true;
        go(e.clientX, !e.altKey, true);
      }}
      onPointerMove={e => { if (moving.current) { go(e.clientX, !e.altKey, false); onScrub(e.clientX); } }}
      onPointerUp={e => { if (moving.current) go(e.clientX, !e.altKey, true); moving.current = false; }}
      onPointerCancel={() => { moving.current = false; }}>
      {sections.map(s => (s.x - 14 < view.right && s.x + s.w > view.left ? <Stretch key={s.track} section={s} scale={scale} left={view.left - s.x} right={view.right - s.x} /> : null))}
      <Knob sections={sections} scale={scale} />
    </div>
  );
}

const Stretch = memo(function Stretch({ section, scale, left, right }: { section: Section; scale: number; left: number; right: number }) {
  const { names } = useBoard(), { major, minor } = tickSteps(scale), Icon = section.kind === 'auto' ? Zap : section.kind === 'click' ? MousePointerClick : Pointer;
  const ticks: number[] = [];
  for (let ms = Math.max(0, Math.floor(left / scale / major) * major); ms * scale < Math.min(section.w - 12, right); ms += major) ticks.push(ms);
  const name = sectionName(section, names);
  return (
    <div className={`an-stretch is-${section.kind}`} style={{ left: section.x, width: section.w }}>
      <button type="button" className="an-stretch-name" title={t('{name}. Double-click to play it.', '{name} ดับเบิลคลิกเพื่อเล่น', { name })}
        onClick={() => seek(section.index, 0)} onDoubleClick={() => playPreview({ step: section.index, ms: 0 })}>
        <Icon size={13} strokeWidth={2.1} aria-hidden /><span>{shortSectionName(section, names)}</span>
      </button>
      <div className="an-ticks" style={{ backgroundSize: `${minor * scale}px 5px, ${major * scale}px 9px` }}>
        {ticks.map(ms => <span key={ms} style={{ left: ms * scale }}>{formatTick(ms)}</span>)}
      </div>
    </div>
  );
});

/** x of the playhead on the board. */
const placeOf = (sections: readonly Section[], scale: number, at: { step: number; ms: number }): number => {
  const s = sections[Math.min(at.step, sections.length - 1)];
  return s.x + Math.min(at.ms * scale, s.w - 1);
};

/** Moves with the clock, without React. */
function useFollow(ref: RefObject<HTMLElement | null>, sections: Section[], scale: number, then?: (x: number, playing: boolean) => void): void {
  const after = useRef(then);
  useEffect(() => { after.current = then; });
  useEffect(() => watchTime((at, playing) => {
    const x = placeOf(sections, scale, at);
    if (ref.current) ref.current.style.transform = `translateX(${x}px)`;
    after.current?.(x, playing);
  }), [ref, sections, scale]);
}
function Knob({ sections, scale }: { sections: Section[]; scale: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useFollow(ref, sections, scale);
  return <div className="an-knob" ref={ref} aria-hidden><svg width="13" height="16" viewBox="0 0 13 16"><path d="M1.5 0h10A1.5 1.5 0 0 1 13 1.500V9L6.500 16 0 9V1.500A1.500 1.500 0 0 1 1.500 0Z" /></svg></div>;
}
export function Playhead({ onMove }: { onMove(x: number, playing: boolean): void }) {
  const ref = useRef<HTMLDivElement>(null), { sections, scale } = useBoard();
  useFollow(ref, sections, scale, onMove);
  return <div className="an-playhead" ref={ref} aria-hidden />;
}
