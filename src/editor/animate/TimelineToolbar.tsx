import { ChevronsDownUp, ChevronsUpDown, Circle, Diamond, Pause, Play, Repeat, SkipBack, Square, StepBack, StepForward, UnfoldHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Slide } from '../../model/types';
import { Button, IconButton, Menu, t } from '../../ui';
import { useEditor } from '../store';
import { FRAME, stepBy } from './boardKeys';
import { namesOf, timelineOf } from './facts';
import { keyAtPlayhead } from './keyCommands';
import { clock, shortSectionName } from './labels';
import { sectionsOf } from './layout';
import { playhead, playPreview, seek, togglePreview, watchTime } from './preview';
import { recordNow, stopAll } from './record';
import { setAnimUi, useAnimUi } from './ui';
import { usePlaying } from './usePlayhead';
import type { Zoom } from './useZoom';

const SPEEDS = [0.25, 0.5, 1, 2];

/** Play, pause and where the playhead is. Used by the time line on every screen size. */
export function Transport({ slide, slim }: { slide: Slide; slim?: boolean }) {
  const playing = usePlaying(), shown = useEditor(s => s.scrub !== null), loop = useAnimUi(s => s.loop), speed = useAnimUi(s => s.speed);
  return (
    <>
      <div className="an-group-buttons">
        <IconButton icon={SkipBack} label={t('To the start', 'ไปจุดเริ่มต้น')} side="top" onClick={() => seek(playhead().ms > 0 ? playhead().step : Math.max(0, playhead().step - 1), 0)} />
        {!slim && <IconButton className="an-step" icon={StepBack} label={t('One frame back', 'ถอยหนึ่งเฟรม')} shortcut="," side="top" onClick={() => stepBy(-FRAME)} />}
        <IconButton icon={playing ? Pause : Play} tone="primary" label={playing ? t('Pause', 'พัก') : t('Play from here', 'เล่นจากตรงนี้')} shortcut={t('Space', 'Space')} side="top" onClick={togglePreview} />
        {!slim && <IconButton className="an-step" icon={StepForward} label={t('One frame forward', 'ไปหน้าหนึ่งเฟรม')} shortcut="." side="top" onClick={() => stepBy(FRAME)} />}
        <IconButton icon={Square} label={t('Stop and show the slide at rest', 'หยุดและแสดงสไลด์ปกติ')} side="top" disabled={!shown} onClick={stopAll} />
        <IconButton icon={Repeat} label={t('Repeat this step', 'เล่นวนเฉพาะช่วงนี้')} active={loop} side="top" onClick={() => setAnimUi({ loop: !loop })} />
        <Menu trigger={<Button variant="ghost" size="s" className="an-speed" aria-label={t('Speed {n} times', 'ความเร็ว {n} เท่า', { n: speed })}>{speed}×</Button>} side="top"
          items={SPEEDS.map(n => ({ label: n === 1 ? t('Normal speed', 'ความเร็วปกติ') : `${n}×`, checked: n === speed, onSelect: () => setAnimUi({ speed: n }) }))} />
      </div>
      <Clock slide={slide} />
    </>
  );
}

/** Step and time of the playhead. Type a time to go there. */
function Clock({ slide }: { slide: Slide }) {
  const input = useRef<HTMLInputElement>(null), label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const names = namesOf(slide), sections = sectionsOf(timelineOf(slide), 0.1);
    return watchTime(at => {
      if (input.current && input.current !== document.activeElement) input.current.value = clock(at.ms);
      const s = sections[Math.min(at.step, sections.length - 1)], text = shortSectionName(s, names);
      if (label.current && label.current.textContent !== text) label.current.textContent = text;
    });
  }, [slide]);
  const go = (raw: string) => { const v = Number.parseFloat(raw.replace(',', '.')); if (Number.isFinite(v)) seek(playhead().step, Math.max(0, v * 1000)); };
  return (
    <label className="an-clock">
      <span ref={label} />
      <input ref={input} inputMode="decimal" aria-label={t('Time in seconds', 'เวลาเป็นวินาที')} defaultValue="0.000" onFocus={e => e.currentTarget.select()}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') { go(e.currentTarget.value); e.currentTarget.blur(); }
          if (e.key === 'Escape') { e.currentTarget.value = clock(playhead().ms); e.currentTarget.blur(); }
        }} onBlur={e => { if (e.currentTarget.value !== clock(playhead().ms)) go(e.currentTarget.value); }} />
      <i>{t('s', 'วิ')}</i>
    </label>
  );
}

export function RecordButton({ slim }: { slim?: boolean }) {
  const on = useAnimUi(s => s.recording), label = on ? t('Recording', 'กำลังบันทึก') : t('Record', 'บันทึก');
  return (
    <Button size="s" variant={on ? 'danger' : 'secondary'} className="an-record" aria-label={label} aria-pressed={on} title={t('Move elements on the slide: they get there at the playhead', 'ขยับวัตถุบนสไลด์ แล้ววัตถุจะไปถึงตรงนั้นตอนที่หัวอ่านอยู่')} onClick={recordNow}>
      <Circle size={12} fill="currentColor" aria-hidden />{!slim && <span>{label}</span>}
    </Button>
  );
}

export function TimelineToolbar({ slide, zoom, foldable }: { slide: Slide; zoom: Zoom; /** elements with more than one animation */ foldable: string[] }) {
  const folded = useAnimUi(s => foldable.length > 0 && foldable.every(id => s.closed.has(id)));
  const key = useEditor(s => { const id = s.selectedAnims.length === 1 ? s.selectedAnims[0] : null; return id && slide.animations.find(a => a.id === id)?.cls === 'keyframes' ? id : null; });
  return (
    <div className="an-toolbar" role="toolbar" aria-label={t('Timeline', 'ไทม์ไลน์')}>
      <Transport slide={slide} />
      <Button size="s" variant="ghost" onClick={() => playPreview()}>{t('Play all', 'เล่นทั้งหมด')}</Button>
      <span className="an-space" />
      <RecordButton />
      <IconButton icon={Diamond} label={t('Add keyframe at the playhead', 'เพิ่มคีย์เฟรมที่หัวอ่าน')} shortcut="K" side="top" disabled={!key} onClick={() => { if (key) keyAtPlayhead(key, 'all'); }} />
      <span className="an-rule" />
      <IconButton className="an-foldall" icon={folded ? ChevronsUpDown : ChevronsDownUp} label={folded ? t('Unfold all elements', 'กางทุกวัตถุ') : t('Fold all elements', 'พับทุกวัตถุ')} side="top" disabled={!foldable.length} onClick={() => setAnimUi({ closed: new Set(folded ? [] : foldable) })} />
      <IconButton icon={ZoomOut} label={t('Zoom out', 'ย่อ')} side="top" onClick={() => zoom.zoomTo(zoom.scale / 1.5)} />
      <input className="an-zoom" type="range" min={0} max={1} step={0.005} value={zoom.share} aria-label={t('Zoom', 'ซูม')} onChange={e => zoom.setShare(Number(e.target.value))} onKeyDown={e => e.stopPropagation()} />
      <IconButton icon={ZoomIn} label={t('Zoom in', 'ขยาย')} side="top" onClick={() => zoom.zoomTo(zoom.scale * 1.5)} />
      <IconButton className="an-fit" icon={UnfoldHorizontal} label={t('Fit everything', 'แสดงทั้งหมด')} side="top" onClick={zoom.fit} />
    </div>
  );
}
