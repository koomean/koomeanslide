import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween,
  BringToFront, CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, ChevronDown, ChevronUp, Group, Link2, Link2Off, Lock, LockOpen, SendToBack, Ungroup,
} from 'lucide-react';
import { useState } from 'react';
import type { ElementBase, Pt, SlideElement } from '../../model/types';
import { apply, IDENTITY, resizeElement } from '../../model/transform';
import { Button, IconButton, NumberField, Row, Section, Select, SliderField, t } from '../../ui';
import { align, distribute, groupSelection, reorder, setLocked, ungroupSelection } from '../actions';
import { activeMatrix, deltaIn } from '../canvas/tree';
import { currentSlide, useEditor } from '../store';
import { refitLine } from './lineKind';
import { common } from './common';
import { edit } from './useSelected';

export function ArrangeSection({ elements }: { elements: SlideElement[] }) {
  const many = elements.length > 1, allLocked = elements.every(e => e.locked), groups = elements.filter(e => e.type === 'group');
  return (
    <Section title={t('Arrange', 'จัดเรียง')}>
      <div className="in-icons" role="group" aria-label={many ? t('Align to each other', 'จัดแนวเทียบกัน') : t('Align to the slide', 'จัดแนวกับสไลด์')}>
        <IconButton icon={AlignStartVertical} label={t('Align left', 'ชิดซ้าย')} disabled={allLocked} onClick={() => align('left')} />
        <IconButton icon={AlignCenterVertical} label={t('Centre across', 'กึ่งกลางแนวนอน')} disabled={allLocked} onClick={() => align('centerX')} />
        <IconButton icon={AlignEndVertical} label={t('Align right', 'ชิดขวา')} disabled={allLocked} onClick={() => align('right')} />
        <IconButton icon={AlignStartHorizontal} label={t('Align top', 'ชิดบน')} disabled={allLocked} onClick={() => align('top')} />
        <IconButton icon={AlignCenterHorizontal} label={t('Centre down', 'กึ่งกลางแนวตั้ง')} disabled={allLocked} onClick={() => align('centerY')} />
        <IconButton icon={AlignEndHorizontal} label={t('Align bottom', 'ชิดล่าง')} disabled={allLocked} onClick={() => align('bottom')} />
      </div>
      <div className="in-icons">
        <IconButton icon={BringToFront} label={t('Bring to front', 'ย้ายไปหน้าสุด')} onClick={() => reorder('front')} />
        <IconButton icon={ChevronUp} label={t('Bring forward', 'เลื่อนขึ้นหน้าหนึ่งชั้น')} onClick={() => reorder('forward')} />
        <IconButton icon={ChevronDown} label={t('Send backward', 'เลื่อนลงหลังหนึ่งชั้น')} onClick={() => reorder('backward')} />
        <IconButton icon={SendToBack} label={t('Send to back', 'ย้ายไปหลังสุด')} onClick={() => reorder('back')} />
        <span className="in-gap" />
        <IconButton icon={CaretsToAxisDashedVertical} label={t('Flip left to right', 'พลิกซ้ายขวา')} disabled={allLocked} active={common(elements, e => e.flipX) ?? false} onClick={() => edit(elements, 'flipX', el => { el.flipX = !el.flipX; })} />
        <IconButton icon={CaretsToAxisDashedHorizontal} label={t('Flip top to bottom', 'พลิกบนล่าง')} disabled={allLocked} active={common(elements, e => e.flipY) ?? false} onClick={() => edit(elements, 'flipY', el => { el.flipY = !el.flipY; })} />
        <IconButton icon={allLocked ? Lock : LockOpen} label={allLocked ? t('Unlock', 'ปลดล็อก') : t('Lock in place', 'ล็อกตำแหน่ง')} active={allLocked} onClick={() => setLocked(!allLocked)} />
      </div>
      {(many || groups.length > 0) && <div className="in-buttons">
        {many && <Button size="s" icon={Group} onClick={groupSelection}>{t('Group', 'จัดกลุ่ม')}</Button>}
        {groups.length > 0 && <Button size="s" icon={Ungroup} disabled={groups.every(g => g.locked)} onClick={ungroupSelection}>{t('Ungroup', 'แยกกลุ่ม')}</Button>}
        {elements.length > 2 && <>
          <IconButton icon={AlignHorizontalSpaceBetween} label={t('Equal gaps across', 'เว้นระยะแนวนอนเท่ากัน')} onClick={() => distribute('x')} />
          <IconButton icon={AlignVerticalSpaceBetween} label={t('Equal gaps down', 'เว้นระยะแนวตั้งเท่ากัน')} onClick={() => distribute('y')} />
        </>}
      </div>}
    </Section>
  );
}

/** Resizing by number keeps the top left corner. A box that follows its text sets its own height. */
export function sizeTo(el: SlideElement, axis: 'w' | 'h', value: number, proportional: boolean): void {
  const old = { w: el.w, h: el.h }, k = old[axis] ? value / old[axis] : 1;
  const w = axis === 'w' ? value : proportional ? old.w * k : old.w, h = axis === 'h' ? value : proportional ? old.h * k : old.h;
  resizeElement(el, w, h);
  if (el.type === 'line') refitLine(el);
}

/** Inside a group too, X and Y count from the slide's corner: places within the group shift whenever its frame changes. */
const openMatrix = () => { const slide = currentSlide(); return slide ? activeMatrix(slide, useEditor.getState().groupId) : IDENTITY; };
export function placeOf(el: SlideElement): Pt {
  const m = openMatrix(), c = apply(m, { x: el.x + el.w / 2, y: el.y + el.h / 2 });
  return m === IDENTITY ? { x: el.x, y: el.y } : { x: +(c.x - el.w / 2).toFixed(3), y: +(c.y - el.h / 2).toFixed(3) };
}
export function moveTo(el: SlideElement, axis: 'x' | 'y', to: number): void {
  const d = deltaIn(openMatrix(), { x: 0, y: 0, [axis]: to - placeOf(el)[axis] });
  el.x += d.x; el.y += d.y;
}

export function PositionSection({ elements }: { elements: SlideElement[] }) {
  // Pictures and groups keep their proportions until the person says otherwise.
  const [choice, setChoice] = useState<boolean | null>(null);
  const keep = choice ?? elements.every(e => e.type === 'image' || e.type === 'group');
  const free = elements.filter(e => !e.locked), off = !free.length;
  const heightFollows = elements.every(e => e.type === 'text' && e.text.fit === 'height' && !e.text.curve);
  const place = (axis: 'x' | 'y', label: string) => (
    <NumberField label={label} prefix={axis.toUpperCase()} unit="" disabled={off} value={common(elements, e => placeOf(e)[axis])}
      onChange={v => edit(free, axis, el => moveTo(el as SlideElement, axis, v))} />
  );
  const num = (key: 'rotation' | 'skewX' | 'skewY', label: string, prefix: string, unit: string, over: { min?: number; max?: number } = {}) => (
    <NumberField label={label} prefix={prefix} unit={unit} disabled={off} value={common(elements, e => e[key])} {...over} onChange={v => edit(free, key, el => { (el as Pick<ElementBase, typeof key>)[key] = v; })} />
  );
  return (
    <Section title={t('Position and size', 'ตำแหน่งและขนาด')} collapsible>
      <div className="in-pair">{place('x', t('From the left', 'ห่างจากซ้าย'))}{place('y', t('From the top', 'ห่างจากบน'))}</div>
      <div className="in-pair has-link">
        <NumberField label={t('Width', 'ความกว้าง')} prefix={t('W', 'กว้าง')} disabled={off} min={0} max={20000} value={common(elements, e => e.w)} onChange={v => edit(free, 'w', el => sizeTo(el as SlideElement, 'w', v, keep))} />
        <IconButton icon={keep ? Link2 : Link2Off} size="s" label={keep ? t('Proportions are kept', 'คงสัดส่วนไว้') : t('Proportions can change', 'สัดส่วนเปลี่ยนได้')} active={keep} onClick={() => setChoice(!keep)} />
        <NumberField label={t('Height', 'ความสูง')} prefix={t('H', 'สูง')} disabled={off || heightFollows} min={0} max={20000} value={common(elements, e => e.h)} onChange={v => edit(free, 'h', el => sizeTo(el as SlideElement, 'h', v, keep))} />
      </div>
      <SliderField label={t('Rotation', 'การหมุน')} min={-180} max={180} unit="°" disabled={off} value={common(elements, e => turn(e.rotation))} onChange={v => edit(free, 'rotation', el => { el.rotation = v; })} />
      <div className="in-pair">{num('skewX', t('Slant across', 'เอียงแนวนอน'), '⟋', '°', { min: -80, max: 80 })}{num('skewY', t('Slant down', 'เอียงแนวตั้ง'), '⟍', '°', { min: -80, max: 80 })}</div>
    </Section>
  );
}
/** -180..180, the way people think of a small turn to the left. */
const turn = (deg: number): number => { const d = ((deg % 360) + 360) % 360; return +(d > 180 ? d - 360 : d).toFixed(2); };

type Blend = NonNullable<ElementBase['blend']>;
export function AppearanceSection({ elements }: { elements: SlideElement[] }) {
  const blends: { value: Blend; label: string }[] = [
    { value: 'normal', label: t('Normal', 'ปกติ') }, { value: 'multiply', label: t('Multiply (darker)', 'คูณสี (เข้มขึ้น)') }, { value: 'darken', label: t('Darken', 'เก็บส่วนเข้ม') },
    { value: 'screen', label: t('Screen (lighter)', 'สกรีน (สว่างขึ้น)') }, { value: 'lighten', label: t('Lighten', 'เก็บส่วนสว่าง') }, { value: 'color-dodge', label: t('Glow', 'เรืองแสง') },
    { value: 'overlay', label: t('Overlay (contrast)', 'ซ้อนทับ (เพิ่มคอนทราสต์)') }, { value: 'soft-light', label: t('Soft light', 'แสงนุ่ม') },
  ];
  return (
    <Section title={t('Opacity and blending', 'ความทึบและการผสมสี')} collapsible defaultOpen={false}>
      <SliderField label={t('Opacity', 'ความทึบ')} min={0} max={1} step={0.01} format={{ scale: 100, unit: '%' }} value={common(elements, e => e.opacity)} onChange={v => edit(elements, 'opacity', el => { el.opacity = v; })} />
      <Row label={t('Blend', 'ผสมสี')}>
        <Select label={t('Blend', 'ผสมสี')} options={blends} value={common(elements, e => e.blend ?? 'normal')} onChange={v => edit(elements, 'blend', el => { if (v === 'normal') delete el.blend; else el.blend = v; })} />
      </Row>
    </Section>
  );
}
