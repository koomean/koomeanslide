import { Crop, ImageUp, PaintBucket, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Geometry, ImageFilters, SlideElement } from '../../model/types';
import { defaultFilters } from '../../model/factory';
import { useAssetUrl } from '../../render/assets';
import { SHAPES } from '../../render/shapes';
import { Button, Popover, Section, SliderField, t, tl, toast } from '../../ui';
import { pruneAnimations } from '../actions';
import { ShapeGrid } from '../panels/insert/ShapeGrid';
import { pictureFill, withPicture } from '../panels/pictures';
import { ShapeIcon } from '../panels/topbar/ToolButtons';
import { currentSlide, mutateSlide, setTool } from '../store';
import { common, ofType, type Of } from './common';
import { coverCrop, filterCss, LOOKS, sameFilters } from './pictureMath';
import { edit } from './useSelected';

type Picture = Of<'image'>;

export async function replacePicture(pictures: Picture[]): Promise<void> {
  await withPicture(meta => edit(pictures, 'replace', el => { el.assetId = meta.id; el.crop = coverCrop(el, meta); }), t('Choose the new picture', 'เลือกรูปใหม่'));
}

/** The picture becomes the slide's background and leaves the slide, as one undo step. */
export function pictureToBackground(picture: Picture): void {
  const top = currentSlide()?.elements.some(e => e.id === picture.id);
  mutateSlide(slide => {
    slide.background = pictureFill(picture.assetId);
    if (!top) return;
    slide.elements = slide.elements.filter(e => e.id !== picture.id);
    pruneAnimations(slide);
  }, { select: [] });
  toast(t('The picture is now the background.', 'ตั้งรูปนี้เป็นพื้นหลังแล้ว'));
}

export function setPreset(target: Geometry, preset: string): Geometry {
  if (target.kind === 'preset' && target.preset === preset) return target;
  return { kind: 'preset', preset, adj: {} };
}

export function PictureSection({ elements }: { elements: SlideElement[] }) {
  const pictures = ofType(elements, 'image');
  if (!pictures.length || pictures.length !== elements.length) return null;
  return (
    <>
      <Section title={t('Picture', 'รูปภาพ')}>
        <PictureButtons pictures={pictures} />
        <MaskButton pictures={pictures} />
      </Section>
      <Section title={t('Look', 'โทนภาพ')} collapsible actions={<ResetFilters pictures={pictures} />}><LookRows pictures={pictures} /></Section>
    </>
  );
}

export function PictureButtons({ pictures }: { pictures: Picture[] }) {
  const one = pictures.length === 1 ? pictures[0] : null;
  return (
    <div className="in-buttons">
      <Button icon={ImageUp} onClick={() => { void replacePicture(pictures); }}>{t('Replace', 'เปลี่ยนรูป')}</Button>
      {one && <Button icon={Crop} disabled={one.locked} onClick={() => setTool({ id: 'crop', elementId: one.id })}>{t('Crop', 'ครอบตัด')}</Button>}
      {one && <Button icon={PaintBucket} onClick={() => pictureToBackground(one)}>{t('Use as background', 'ใช้เป็นพื้นหลัง')}</Button>}
    </div>
  );
}

function MaskButton({ pictures }: { pictures: Picture[] }) {
  const [open, setOpen] = useState(false);
  const preset = common(pictures, p => (p.mask.kind === 'preset' ? p.mask.preset : 'custom'));
  const info = SHAPES.find(s => s.id === preset);
  return (
    <Popover open={open} onOpenChange={setOpen} align="end" className="in-shape-pop" trigger={
      <button type="button" className="in-shape-button">
        <ShapeIcon preset={info?.id ?? 'rect'} size={22} /><span>{t('Picture shape', 'รูปทรงของภาพ')}</span><small>{info ? tl(info.label) : preset ? t('Own shape', 'รูปทรงที่ปรับเอง') : t('Mixed', 'หลายแบบ')}</small>
      </button>}>
      <ShapeGrid selected={preset} onPick={id => { edit(pictures, 'mask', el => { el.mask = setPreset(el.mask as Geometry, id); }); setOpen(false); }} />
    </Popover>
  );
}

function ResetFilters({ pictures }: { pictures: Picture[] }) {
  if (pictures.every(p => sameFilters(p.filters, defaultFilters()))) return null;
  return <Button size="s" variant="ghost" icon={RotateCcw} onClick={() => edit(pictures, 'filters-reset', el => { el.filters = defaultFilters(); })}>{t('Reset', 'คืนค่า')}</Button>;
}

export function LookRows({ pictures }: { pictures: Picture[] }) {
  const url = useAssetUrl(pictures[0].assetId), current = common(pictures, p => p.filters);
  const slide = (key: keyof ImageFilters, label: string, min: number, max: number, step: number, format?: { scale: number; unit: string }, unit?: string) => (
    <SliderField label={label} min={min} max={max} step={step} format={format} unit={unit} value={common(pictures, p => p.filters[key])} onChange={v => edit(pictures, `filter-${key}`, el => { el.filters[key] = v; })} />
  );
  const pc = { scale: 100, unit: '%' };
  return (
    <>
      <div className="in-looks">
        {LOOKS.map(l => (
          <button key={l.id} type="button" aria-pressed={!!current && sameFilters(current, l.filters)} onClick={() => edit(pictures, 'look', el => { el.filters = { ...l.filters, blur: el.filters.blur }; })}>
            <span>{url && <img src={url} alt="" style={{ filter: filterCss(l.filters) }} draggable={false} />}</span>{tl(l.label)}
          </button>
        ))}
      </div>
      {slide('brightness', t('Brightness', 'ความสว่าง'), 0, 2, 0.01, pc)}
      {slide('contrast', t('Contrast', 'คอนทราสต์'), 0, 2, 0.01, pc)}
      {slide('saturation', t('Saturation', 'ความอิ่มสี'), 0, 2, 0.01, pc)}
      {slide('hue', t('Hue', 'เฉดสี'), -180, 180, 1, undefined, '°')}
      {slide('grayscale', t('Grey', 'ขาวดำ'), 0, 1, 0.01, pc)}
      {slide('sepia', t('Sepia', 'ซีเปีย'), 0, 1, 0.01, pc)}
      {slide('blur', t('Blur', 'เบลอ'), 0, 40, 0.5, undefined, 'px')}
    </>
  );
}
