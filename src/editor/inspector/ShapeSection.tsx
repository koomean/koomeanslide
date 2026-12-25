import { ImagePlus, SplinePointer } from 'lucide-react';
import { useState } from 'react';
import type { Geometry, SlideElement } from '../../model/types';
import { SHAPES } from '../../render/shapes';
import { Button, Popover, Section, Segmented, t, tl } from '../../ui';
import { fillPictureBox } from '../canvas';
import { ShapeGrid } from '../panels/insert/ShapeGrid';
import { ShapeIcon } from '../panels/topbar/ToolButtons';
import { setTool } from '../store';
import { common, ofType, type Of } from './common';
import { setLineKind } from './lineKind';
import { AdjustRows, BorderRows, FillSection, LineRows } from './PaintSections';
import { setPreset } from './PictureSection';
import { edit } from './useSelected';

/** Kind of shape, its proportions, and the way into its points. */
export function ShapeSection({ elements }: { elements: SlideElement[] }) {
  const shapes = ofType(elements, 'shape');
  if (!shapes.length || shapes.length !== elements.length) return null;
  return (
    <Section title={t('Shape', 'รูปทรง')}>
      {shapes.length === 1 && shapes[0].placeholder === 'picture' && <Button block variant="primary" icon={ImagePlus} disabled={shapes[0].locked} onClick={() => fillPictureBox(shapes[0].id)}>{t('Choose a picture', 'เลือกรูปภาพ')}</Button>}
      <ShapeButton shapes={shapes} />
      <AdjustRows elements={elements} />
      {shapes.length === 1 && <Button block icon={SplinePointer} disabled={shapes[0].locked} onClick={() => setTool({ id: 'nodes', elementId: shapes[0].id })}>{t('Edit points', 'แก้ไขจุด')}</Button>}
    </Section>
  );
}

function ShapeButton({ shapes }: { shapes: Of<'shape'>[] }) {
  const [open, setOpen] = useState(false);
  const preset = common(shapes, s => (s.geom.kind === 'preset' ? s.geom.preset : 'custom')), info = SHAPES.find(s => s.id === preset);
  return (
    <Popover open={open} onOpenChange={setOpen} align="end" className="in-shape-pop" trigger={
      <button type="button" className="in-shape-button">
        <ShapeIcon preset={info?.id ?? 'pentagon'} size={22} /><span>{info ? tl(info.label) : preset ? t('Own shape', 'รูปทรงที่ปรับเอง') : t('Mixed shapes', 'หลายรูปทรง')}</span><small>{t('Change', 'เปลี่ยน')}</small>
      </button>}>
      <ShapeGrid selected={preset} onPick={id => { changeShape(shapes, id); setOpen(false); }} />
    </Popover>
  );
}
export const changeShape = (shapes: Of<'shape'>[], preset: string): void => edit(shapes, 'shape', el => { el.geom = setPreset(el.geom as Geometry, preset); });

export function LineSection({ elements }: { elements: SlideElement[] }) {
  const lines = ofType(elements, 'line');
  if (!lines.length || lines.length !== elements.length) return null;
  return <Section title={t('Line', 'เส้น')}><LineKindRow lines={lines} /><LineRows lines={lines} /></Section>;
}

export function LineKindRow({ lines }: { lines: Of<'line'>[] }) {
  return (
    <Segmented block label={t('Kind of line', 'ชนิดของเส้น')} value={common(lines, l => l.kind)} onChange={kind => edit(lines.filter(l => !l.locked), 'line-kind', el => setLineKind(el, kind))}
      options={[{ value: 'straight', label: t('Straight', 'ตรง') }, { value: 'curve', label: t('Curve', 'โค้ง') }, { value: 'elbow', label: t('Elbow', 'หักมุม') }]} />
  );
}

/** Fill, border and corners for everything selected that has them. */
export function FillAndBorderSection({ elements }: { elements: SlideElement[] }) {
  if (!ofType(elements, 'shape', 'text', 'image').length) return null;
  return <Section title={t('Fill and border', 'สีพื้นและเส้นขอบ')}><FillSection elements={elements} /><BorderRows elements={elements} /></Section>;
}
