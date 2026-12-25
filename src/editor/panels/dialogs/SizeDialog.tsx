import { useState } from 'react';
import { Button, Dialog, NumberField, Segmented, t, tl } from '../../../ui';
import { setSlideSize } from '../../actions';
import { useEditor } from '../../store';
import { fromUnit, presetOf, SIDE_MAX, SIDE_MIN, SIZE_PRESETS, toUnit, type Unit } from './sizes';
import './dialogs.css';

export default function SizeDialog({ onClose }: { onClose(): void }) {
  const now = useEditor.getState().deck!.size;
  const [size, setSize] = useState(now);
  const [unit, setUnit] = useState<Unit>('px');
  const [mode, setMode] = useState<'fit' | 'keep'>('fit');
  const chosen = presetOf(size), changed = size.w !== now.w || size.h !== now.h;
  const step = unit === 'px' ? 1 : 0.1;
  const side = (key: 'w' | 'h', label: string) => (
    <NumberField label={label} prefix={label} unit={unit} step={step} min={toUnit(SIDE_MIN, unit)} max={toUnit(SIDE_MAX, unit)} value={toUnit(size[key], unit)} onChange={v => setSize({ ...size, [key]: fromUnit(v, unit) })} />
  );
  return (
    <Dialog open onClose={onClose} title={t('Slide size', 'ขนาดสไลด์')} width={520} footer={<>
      <Button onClick={onClose}>{t('Cancel', 'ยกเลิก')}</Button>
      <Button variant="primary" disabled={!changed} onClick={() => { setSlideSize(size.w, size.h, mode); onClose(); }}>{t('Change size', 'เปลี่ยนขนาด')}</Button>
    </>}>
      <div className="ed-sizes" role="radiogroup" aria-label={t('Slide size', 'ขนาดสไลด์')}>
        {SIZE_PRESETS.map(p => {
          const k = 44 / Math.max(p.w, p.h);
          return (
            <button key={p.id} type="button" role="radio" aria-checked={chosen?.id === p.id} onClick={() => setSize({ w: p.w, h: p.h })}>
              <span className="ed-sizes-box"><i style={{ width: p.w * k, height: p.h * k }} /></span>
              <b>{tl(p.label)}</b><small>{p.id.replace(' ↕', '')}</small>
            </button>
          );
        })}
      </div>
      <div className="ed-size-custom">
        {side('w', t('Width', 'กว้าง'))}{side('h', t('Height', 'สูง'))}
        <Segmented label={t('Unit', 'หน่วย')} value={unit} onChange={v => setUnit(v)} options={[{ value: 'px', label: 'px' }, { value: 'cm', label: t('cm', 'ซม.') }, { value: 'in', label: t('in', 'นิ้ว') }]} />
      </div>
      <h3 className="ed-dialog-h">{t('What is on the slides', 'สิ่งที่อยู่บนสไลด์')}</h3>
      <Segmented block label={t('What is on the slides', 'สิ่งที่อยู่บนสไลด์')} value={mode} onChange={v => setMode(v)} options={[{ value: 'fit', label: t('Scale to fit', 'ย่อขยายให้พอดี') }, { value: 'keep', label: t('Keep the size', 'คงขนาดเดิม') }]} />
      <p className="ui-hint ed-below">{mode === 'fit'
        ? t('Everything is scaled evenly and centred on the new slide.', 'ทุกอย่างจะย่อขยายตามสัดส่วนและอยู่กลางสไลด์ใหม่')
        : t('Everything stays where it is, so some items may end up outside the slide.', 'ทุกอย่างอยู่ที่เดิม บางชิ้นอาจเลยขอบสไลด์ออกไป')}</p>
    </Dialog>
  );
}
