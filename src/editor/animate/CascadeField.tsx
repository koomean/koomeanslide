import { useState } from 'react';
import type { Id } from '../../model/types';
import { Button, NumberField, Row, Section, Select, t } from '../../ui';
import { restCentre } from './paths';
import { autoPlay } from './commands';
import { editAnimations, placedOf, timelineOf } from './facts';
import { cascade, cascadeRanks, type CascadeOrder } from './moves';

/** Lets the picked animations of several elements start one after another. */
export function CascadeField({ ids, targets }: { ids: Id[]; targets: Id[] }) {
  const [gap, setGap] = useState(100), [order, setOrder] = useState<CascadeOrder>('list'), [seed, setSeed] = useState(1), [used, setUsed] = useState(false);
  const spread = (next: { gap?: number; order?: CascadeOrder; seed?: number }) => {
    const ms = next.gap ?? gap, by = next.order ?? order, turn = next.seed ?? seed;
    editAnimations(slide => {
      const placed = placedOf(slide), centres = new Map(targets.map(id => { const p = placed.get(id)!; return [id, restCentre({ el: p.el, parentMatrix: p.matrix })]; }));
      return cascade(slide, ids, ms, cascadeRanks(targets, centres, by, `cascade${turn}`), timelineOf(slide));
    }, 'anim-cascade');
    setUsed(true);
  };
  return (
    <Section title={t('Start one after another', 'เริ่มไล่กันทีละชิ้น')} actions={<Button size="s" onClick={() => { spread({}); autoPlay(ids); }}>{t('Apply', 'ใช้')}</Button>}>
      <Row label={t('Gap', 'ห่างกัน')}>
        <NumberField label={t('Time between two elements', 'เวลาระหว่างวัตถุสองชิ้น')} unit={t('s', 'วิ')} step={0.01} min={0} max={60} value={gap / 1000} onChange={v => { setGap(v * 1000); if (used) spread({ gap: v * 1000 }); }} />
        {order === 'random' && <Button size="s" onClick={() => { setSeed(seed + 1); spread({ seed: seed + 1 }); }}>{t('Shuffle', 'สุ่มใหม่')}</Button>}
      </Row>
      <Row label={t('Order', 'ลำดับ')}>
        <Select<CascadeOrder> label={t('Order', 'ลำดับ')} value={order} onChange={o => { setOrder(o); if (used) spread({ order: o }); }} options={[
          { value: 'list', label: t('As in the list', 'ตามรายการ') }, { value: 'right', label: t('Left to right', 'ซ้ายไปขวา') }, { value: 'left', label: t('Right to left', 'ขวาไปซ้าย') },
          { value: 'down', label: t('Top to bottom', 'บนลงล่าง') }, { value: 'up', label: t('Bottom to top', 'ล่างขึ้นบน') }, { value: 'center', label: t('From the centre', 'จากกลางออกไป') }, { value: 'random', label: t('Random', 'สุ่ม') }]} />
      </Row>
    </Section>
  );
}
