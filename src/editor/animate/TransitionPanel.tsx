import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Maximize2, Minimize2, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { createTransition, transitionDef, TRANSITIONS } from '../../engine';
import { cloneSlide } from '../../model/factory';
import type { Transition } from '../../model/types';
import { Button, NumberField, Row, Section, Segmented, Switch, t, tl, toast, type IconType } from '../../ui';
import { currentSlide, mutate, mutateSlide, useEditor } from '../store';
import { TransitionDemo } from './Demo';
import { EasingField } from './EasingField';
import { useSlide } from './facts';

const ARROWS: Record<Transition['direction'], IconType> = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown, in: Minimize2, out: Maximize2 };
const directionName = (type: Transition['type'], d: Transition['direction']): string => {
  if (type === 'split') return { left: t('Left and right', 'ซ้ายขวา'), up: t('Top and bottom', 'บนล่าง'), in: t('Inward', 'เข้าหากลาง'), out: t('Outward', 'ออกจากกลาง'), right: '', down: '' }[d];
  if (type === 'clock') return d === 'left' ? t('Anticlockwise', 'ทวนเข็มนาฬิกา') : t('Clockwise', 'ตามเข็มนาฬิกา');
  return { left: t('To the left', 'ไปทางซ้าย'), right: t('To the right', 'ไปทางขวา'), up: t('Upwards', 'ขึ้นบน'), down: t('Downwards', 'ลงล่าง'), in: t('Inward', 'เข้าด้านใน'), out: t('Outward', 'ออกด้านนอก') }[d];
};

/** How the open slide replaces the one before it, and how clicks behave in the whole presentation. */
export function TransitionPanel() {
  const slide = useSlide(), slides = useEditor(s => s.deck?.slides.length ?? 0), first = useEditor(s => s.deck?.slides[0]?.id === s.slideId), overlap = useEditor(s => s.deck?.settings.overlapClicks ?? false);
  const [hover, setHover] = useState<string | null>(null);
  if (!slide) return null;
  const { transition: tr } = slide, def = transitionDef(tr.type);
  const set = (patch: Partial<Transition>, key?: string) => mutateSlide(s => { Object.assign(s.transition, patch); }, { key });
  const all = () => {
    mutate(deck => { for (const s of deck.slides) s.transition = structuredClone(tr); });
    toast(t('Every slide now uses this transition.', 'ทุกสไลด์ใช้การเปลี่ยนสไลด์นี้แล้ว'), { tone: 'success' });
  };
  return (
    <>
      <Section title={first ? t('How the presentation opens', 'การเปิดงานนำเสนอ') : t('Change to this slide', 'การเปลี่ยนมาสไลด์นี้')}>
        <div className="an-tiles" role="radiogroup" aria-label={t('Transition', 'การเปลี่ยนสไลด์')}>
          {TRANSITIONS.map(d => {
            const picked = d.type === tr.type;
            return (
              <button key={d.type} type="button" role="radio" aria-checked={picked} className={`an-tile${picked ? ' is-picked' : ''}`} style={{ '--c': 'var(--blue)' } as React.CSSProperties}
                onPointerEnter={() => setHover(d.type)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(d.type)} onBlur={() => setHover(null)}
                onClick={() => { setHover(d.type); if (!picked) mutateSlide(s => { s.transition = createTransition(d.type, tr.autoAdvance); }); }}>
                <TransitionDemo type={d.type} direction={picked ? tr.direction : undefined} easing={picked ? tr.easing : undefined} active={hover === d.type} />
                <span className="an-tile-name">{tl(d.label)}</span>
              </button>
            );
          })}
        </div>
        {tr.type !== 'none' && <>
          {def.directions.length > 1 && <Row label={t('Direction', 'ทิศทาง')}>
            <Segmented label={t('Direction', 'ทิศทาง')} value={tr.direction} onChange={direction => { set({ direction }); setHover(tr.type); }} options={def.directions.map(d => ({ value: d, label: directionName(tr.type, d), icon: ARROWS[d] }))} /></Row>}
          <Row label={t('Duration', 'ระยะเวลา')}><NumberField label={t('Duration', 'ระยะเวลา')} unit={t('s', 'วิ')} step={0.05} min={0.05} max={60} value={tr.duration / 1000} onChange={v => set({ duration: v * 1000 }, 'transition-duration')} /></Row>
          <EasingField value={tr.easing} onChange={easing => set({ easing }, 'transition-easing')} />
        </>}
        {slides > 1 && <Button size="s" onClick={all}>{t('Use on every slide', 'ใช้กับทุกสไลด์')}</Button>}
      </Section>
      <Section title={t('Moving on', 'ไปสไลด์ถัดไป')}>
        <Switch label={t('Go to the next slide by itself', 'ไปสไลด์ถัดไปเอง')} hint={t('Counts from the end of the automatic animations.', 'นับจากแอนิเมชันอัตโนมัติเล่นจบ')} checked={tr.autoAdvance !== null} onChange={on => set({ autoAdvance: on ? 3000 : null })} />
        {tr.autoAdvance !== null && <Row label={t('Wait', 'รอ')}><NumberField label={t('Wait', 'รอ')} unit={t('s', 'วิ')} step={0.1} min={0} max={3600} value={tr.autoAdvance / 1000} onChange={v => set({ autoAdvance: v * 1000 }, 'transition-advance')} /></Row>}
        <Switch label={t('A click lets running effects finish', 'คลิกแล้วเอฟเฟกต์เดิมเล่นต่อจนจบ')} hint={t('Off: a click jumps them to their end. For the whole presentation.', 'ปิดไว้: คลิกแล้วข้ามไปตอนจบทันที มีผลกับทั้งงานนำเสนอ')}
          checked={overlap} onChange={on => mutate(deck => { deck.settings.overlapClicks = on; })} />
      </Section>
      <Section title={t('Morph', 'แปลงร่าง')}>
        <p className="ui-hint">{t('Copy the slide, move or restyle things on the copy, and Morph glides every element to its new place, size and colour.', 'ทำสำเนาสไลด์ ขยับหรือเปลี่ยนหน้าตาในสำเนา แล้วทุกชิ้นจะค่อย ๆ เคลื่อนไปยังตำแหน่ง ขนาด และสีใหม่')}</p>
        <Button size="s" icon={WandSparkles} onClick={morphCopy}>{t('Copy this slide and morph', 'ทำสำเนาและแปลงร่าง')}</Button>
      </Section>
    </>
  );
}

/** Copies the open slide behind itself, still paired element by element, and lets the copy open with Morph. */
function morphCopy(): void {
  const slide = currentSlide();
  if (!slide) return;
  // Effects on the copy would play on top of the morph and hide what enters, so the copy starts without them.
  const copy = { ...cloneSlide(slide), animations: [], transition: createTransition('morph') };
  mutate(deck => { deck.slides.splice(deck.slides.findIndex(s => s.id === slide.id) + 1, 0, copy); }, { slideId: copy.id, select: [] });
  useEditor.setState({ groupId: null, selectedAnims: [], scrub: null });
  toast(t('This is the copy. Move things here, then play the presentation.', 'นี่คือสำเนา ขยับสิ่งต่าง ๆ ที่นี่ แล้วลองเล่นงานนำเสนอ'));
}
