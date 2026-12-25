import { useEffect, useMemo, useRef, useState } from 'react';
import type { Slide } from '../../model/types';
import { t } from '../../ui';
import { useEditor } from '../store';
import { AnimSettings } from './AnimSettings';
import { pickAnims, pickFrom } from './commands';
import { namesOf, timingOf } from './facts';
import { Gallery } from './Gallery';
import { classColor, effectName, seconds, sectionName } from './labels';
import { sectionsOf } from './layout';
import { playhead, seek, showTime, stepAt, watchTime } from './preview';
import { RecordButton, Transport } from './TimelineToolbar';

/** Time line for small screens: one step at a time, a scrubber, and a line for each animation. Tap one to change it. */
export function PhoneTimeline({ slide }: { slide: Slide }) {
  const [step, setStep] = useState(() => playhead().step), picked = useEditor(s => s.selectedAnims), [swap, setSwap] = useState<string[] | null>(null);
  const timing = timingOf(slide), names = namesOf(slide), sections = useMemo(() => sectionsOf(timing.tl, 0.1), [timing]), section = sections[Math.min(step, sections.length - 1)];
  useEffect(() => watchTime(at => setStep(at.step)), []);
  const slots = timing.slots.filter(s => s.track === section.track), length = Math.max(1000, showTime(stepAt(timing.tl, section.index)!.step)), order = slots.map(s => s.anim.id);
  const lead = picked.at(-1);
  // Picking an animation elsewhere shows the step it plays in.
  useEffect(() => { const s = lead && timingOf(slide).byId.get(lead), to = s && sections.find(x => x.track === s.track); if (to && to.index !== playhead().step && !useEditor.getState().scrub?.playing) setStep(to.index); }, [lead]);
  if (swap) return <Gallery replace={swap} onClose={() => setSwap(null)} />;
  return (
    <div className="an-phone">
      <div className="an-phone-bar"><Transport slide={slide} slim /><RecordButton slim /></div>
      {picked.length > 0 ? <><Scrubber step={section.index} length={length} /><AnimSettings onSwap={setSwap} onBack={() => pickAnims([])} /></> : <>
      <div className="an-chips" role="tablist" aria-label={t('Steps', 'ขั้นตอน')}>
        {sections.map(s => <button key={s.track} type="button" role="tab" aria-selected={s === section} onClick={() => { setStep(s.index); seek(s.index, 0); }}>{s.kind === 'auto' ? t('At the start', 'ตอนเปิด') : sectionName(s, names)}</button>)}
      </div>
      <Scrubber step={section.index} length={length} />
      <div className="an-phone-list" role="listbox" aria-label={sectionName(section, names)}>
        {slots.map(s => (
          <button key={s.anim.id} type="button" role="option" aria-selected={false} style={{ '--c': classColor(s.anim.cls) } as React.CSSProperties}
            onClick={e => pickFrom(order, s.anim.id, e)}>
            <span><b>{names.get(s.anim.target)}</b><small>{effectName(s.anim)}</small><em>{seconds(s.start)} – {seconds(s.start + s.pass)}</em></span>
            <i><u style={{ left: `${(s.start / length) * 100}%`, width: `${Math.max(1.5, (Math.min(s.end, length) - s.start) / length * 100)}%` }} /></i>
          </button>
        ))}
        {!slots.length && <p className="an-none">{t('Nothing happens in this step.', 'ขั้นตอนนี้ไม่มีอะไรเคลื่อนไหว')}</p>}
      </div>
      </>}
    </div>
  );
}

function Scrubber({ step, length }: { step: number; length: number }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => watchTime(at => { if (input.current && at.step === step) input.current.value = String(at.ms); }), [step, length]);
  const go = (commit: boolean) => { if (input.current) seek(step, Number(input.current.value), commit); };
  return <input ref={input} className="an-scrubber" type="range" min={0} max={length} step={10} defaultValue={0} aria-label={t('Time in this step', 'เวลาในขั้นตอนนี้')} onInput={() => go(false)} onChange={() => undefined} onPointerUp={() => go(true)} onKeyUp={() => go(true)} />;
}
