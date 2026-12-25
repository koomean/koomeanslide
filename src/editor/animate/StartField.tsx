import type { Id } from '../../model/types';
import { Row, Select, t, type SelectOption } from '../../ui';
import { editAnimations, namesOf, placedOf, timingOf, useSlide } from './facts';
import { effectName, sectionName } from './labels';
import { sectionsOf } from './layout';
import { setStartType } from './moves';
import { dependentsOf, type Slot } from './timing';

type Kind = 'auto' | 'click' | 'with' | 'after' | 'withRef' | 'afterRef' | 'object';

const kindOf = ({ anim: { start }, dep, implicit }: Slot): Kind => {
  if (start.on === 'click' || start.on === 'object') return start.on;
  if (dep < 0) return 'auto';
  return implicit ? start.on : start.on === 'with' ? 'withRef' : 'afterRef';
};

/** One control for what makes an animation start, with a second one only where something has to be chosen. */
export function StartField({ slots }: { slots: Slot[] }) {
  const slide = useSlide();
  if (!slide || !slots.length) return null;
  const timing = timingOf(slide), names = namesOf(slide), ids = slots.map(s => s.anim.id), own = new Set<Id>(ids);
  const kinds = new Set(slots.map(kindOf)), kind = kinds.size === 1 ? [...kinds][0] : undefined;
  const waiting = dependentsOf(timing, own);
  // Whatever already waits for these animations cannot be waited for.
  const free = timing.slots.filter(s => !own.has(s.anim.id) && !waiting.has(s.anim.id));
  const others = free.length ? free : timing.slots.filter(s => !own.has(s.anim.id) && !isBehind(timing.slots, s, own));
  const sections = new Map(sectionsOf(timing.tl, 0.1).map(s => [s.track, sectionName(s, names)]));
  const set = (choice: Parameters<typeof setStartType>[2]) => editAnimations(s => setStartType(s, ids, choice));

  const options: SelectOption<Kind>[] = [
    { value: 'click', label: t('On click', 'เมื่อคลิก') },
    { value: 'with', label: t('With previous', 'พร้อมกับอันก่อนหน้า') },
    { value: 'after', label: t('After previous', 'ต่อจากอันก่อนหน้า') },
    { value: 'auto', label: t('As slide opens', 'เมื่อเปิดสไลด์') },
    ...(others.length ? [
      { value: 'withRef' as const, label: t('With a chosen animation', 'พร้อมกับแอนิเมชันที่เลือก'), group: t('Linked', 'ผูกกับสิ่งอื่น') },
      { value: 'afterRef' as const, label: t('After a chosen animation', 'ต่อจากแอนิเมชันที่เลือก'), group: t('Linked', 'ผูกกับสิ่งอื่น') }] : []),
    { value: 'object', label: t('When an object is clicked', 'เมื่อคลิกวัตถุ'), group: t('Linked', 'ผูกกับสิ่งอื่น') },
  ];
  const choose = (next: Kind) => {
    if (next === 'withRef' || next === 'afterRef') {
      const [first] = slots, above = first.dep >= 0 ? timing.slots[first.dep] : timing.slots[first.index - 1], ref = above && others.includes(above) ? above : others[0];
      if (ref) set({ on: next === 'withRef' ? 'with' : 'after', ref: ref.anim.id });
    } else if (next === 'object') {
      const { parent } = placedOf(slide).get(slots[0].anim.target) ?? {};
      set({ on: 'object', elementId: parent?.id ?? slots[0].anim.target });
    } else set({ on: next });
  };
  const refs = new Set(slots.map(s => ('ref' in s.anim.start ? s.anim.start.ref : undefined))), objects = new Set(slots.map(s => (s.anim.start.on === 'object' ? s.anim.start.elementId : undefined)));
  const list = kind === 'withRef' || kind === 'afterRef' ? timing.slots.filter(s => others.includes(s) || refs.has(s.anim.id)) : [];
  return (
    <>
      <Row label={t('Start', 'เริ่ม')}><Select label={t('Start', 'เริ่ม')} value={kind} options={options} onChange={choose} /></Row>
      {list.length > 0 && (
        <Row label={kind === 'withRef' ? t('Together with', 'พร้อมกับ') : t('After', 'ต่อจาก')}>
          <Select label={t('Animation to wait for', 'แอนิเมชันที่รอ')} value={refs.size === 1 ? [...refs][0] : undefined}
            options={list.map(s => ({ value: s.anim.id, label: `${names.get(s.anim.target) ?? ''}: ${effectName(s.anim)}`, group: sections.get(s.track) }))}
            onChange={ref => set({ on: kind === 'withRef' ? 'with' : 'after', ref })} />
        </Row>
      )}
      {kind === 'object' && (
        <Row label={t('Object', 'วัตถุ')}>
          <Select label={t('Object to click', 'วัตถุที่ต้องคลิก')} value={objects.size === 1 ? [...objects][0] : undefined}
            options={[...names].map(([value, label]) => ({ value, label }))} onChange={elementId => set({ on: 'object', elementId })} />
        </Row>
      )}
    </>
  );
}
/** True when a slot waits for one of ids through chosen references, which moving things around cannot undo. */
function isBehind(slots: Slot[], slot: Slot, ids: ReadonlySet<Id>): boolean {
  for (let at = slot; at.dep >= 0; at = slots[at.dep]) if (!at.implicit && ids.has(slots[at.dep].anim.id)) return true;
  return false;
}
