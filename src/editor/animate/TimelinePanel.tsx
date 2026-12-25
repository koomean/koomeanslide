import { Clapperboard } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Id, Slide } from '../../model/types';
import { Button, EmptyState, t, useCoarse, useCompact, usePhone } from '../../ui';
import { setPanel, useEditor } from '../store';
import { type Board, sectionIn } from './board';
import { namesOf, timingOf, useSlide } from './facts';
import { seconds } from './labels';
import { rowsOf, sectionsOf } from './layout';
import { PhoneTimeline } from './PhoneTimeline';
import { RecordButton, TimelineToolbar } from './TimelineToolbar';
import { TimelineBoard } from './TimelineBoard';
import { animUi, setAnimUi, useAnimUi } from './ui';
import { useStill } from './usePlayhead';
import { useZoom } from './useZoom';
import './timeline.css';

/** All animations of the slide against time. */
export function TimelinePanel() {
  const slide = useSlide(), phone = usePhone();
  if (!slide) return null;
  if (!slide.animations.length) return <Nothing />;
  return phone ? <PhoneTimeline key={slide.id} slide={slide} /> : <Tracks slide={slide} />;
}

function Nothing() {
  const some = useEditor(s => s.selection.length > 0), recording = useAnimUi(s => s.recording), time = seconds(useStill().ms).replace(' ', '\u00a0');
  return (
    <div className="an-empty">
      <EmptyState icon={Clapperboard} title={recording ? t('Recording from 0 to {time}', 'กำลังบันทึกช่วง 0 ถึง {time}', { time }) : t('No animations on this slide yet', 'สไลด์นี้ยังไม่มีแอนิเมชัน')}
        action={<span className="an-buttons">{some && !recording && <Button size="s" variant="primary" onClick={() => setPanel({ inspector: 'animate' })}>{t('Choose an animation', 'เลือกแอนิเมชัน')}</Button>}<RecordButton /></span>}>
        {recording ? t('Move, resize, turn or fade an element. It starts as it is now and gets there at {time}.', 'ขยับ ปรับขนาด หมุน หรือทำให้วัตถุจาง วัตถุจะค่อย ๆ เปลี่ยนจากตอนนี้ไปถึงตรงนั้นใน {time}', { time })
          : some ? t('Choose an effect in the Animate tab, or record a movement.', 'เลือกเอฟเฟกต์ในแท็บแอนิเมชัน หรือบันทึกการเคลื่อนไหว')
            : t('Select an element on the slide first.', 'เลือกวัตถุบนสไลด์ก่อน')}
      </EmptyState>
    </div>
  );
}

/** With this many animations every element starts folded to one line, which shows a whole battle at once. */
const MANY = 40;
const seen = new Set<Id>();

function Tracks({ slide }: { slide: Slide }) {
  const compact = useCompact(), coarse = useCoarse(), scroller = useRef<HTMLDivElement>(null), closed = useAnimUi(s => s.closed), open = useAnimUi(s => s.open);
  const side = compact ? 148 : 196, rowH = coarse ? 40 : 28, timing = timingOf(slide), zoom = useZoom(scroller, timing.tl, slide.id, side), { scale } = zoom;
  const rows = useMemo(() => rowsOf(timing, closed, open), [timing, closed, open]);
  const board = useMemo((): Board => {
    const sections = sectionsOf(timing.tl, scale);
    return { slide, timing, sections, scale, names: namesOf(slide), rowH, side, place: s => sectionIn(sections, s.track) };
  }, [slide, timing, scale, rowH, side]);
  const foldable = useMemo(() => rows.filter(r => r.kind === 'element' && !r.alone).map(r => r.target), [rows]);
  useLayoutEffect(() => {
    if (seen.has(slide.id)) return;
    seen.add(slide.id);
    if (slide.animations.length > MANY) setAnimUi({ closed: new Set([...animUi().closed, ...foldable]) });
  }, [slide.id]);
  return (
    <div className="an-timeline">
      <TimelineToolbar slide={slide} zoom={zoom} foldable={foldable} />
      <TimelineBoard board={board} rows={rows} scroller={scroller} />
    </div>
  );
}
