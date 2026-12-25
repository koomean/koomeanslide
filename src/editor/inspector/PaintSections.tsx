import type { DashStyle, Paint, SlideElement, Stroke } from '../../model/types';
import { makeStroke } from '../../model/factory';
import { ColorField, NumberField, Row, Section, Select, SliderField, Switch, t, tl } from '../../ui';
import { SHAPES } from '../../render/shapes';
import { common, isMixed, ofType, type Of } from './common';
import { PaintOf } from './PaintOf';
import { edit } from './useSelected';

const dashes = (): { value: DashStyle; label: string }[] => [
  { value: 'solid', label: t('Solid', 'เส้นทึบ') }, { value: 'dash', label: t('Dashes', 'เส้นประ') }, { value: 'longdash', label: t('Long dashes', 'ประยาว') },
  { value: 'dot', label: t('Dots', 'จุด') }, { value: 'dashdot', label: t('Dash and dot', 'ประสลับจุด') },
];

type Filled = Of<'shape' | 'text'>;
/** Paint of shapes and of the panel behind a text box. */
export function FillSection({ elements }: { elements: SlideElement[] }) {
  const filled: Filled[] = ofType(elements, 'shape', 'text');
  if (!filled.length) return null;
  const onlyText = filled.every(e => e.type === 'text');
  const set = (fill: Paint) => edit(filled, 'fill', el => {
    el.fill = fill;
    // A picture as the fill is the picture the box was waiting for, and its prompt would be written across it.
    if (fill.type === 'image' && el.type === 'shape' && el.placeholder === 'picture') { delete el.placeholder; delete el.text; }
  });
  const label = onlyText ? t('Box colour', 'สีกล่องข้อความ') : t('Fill', 'สีพื้น');
  return (
    <Row label={label}>
      <PaintOf label={label} items={filled} read={e => e.fill} onChange={set} pictures />
    </Row>
  );
}

type Outlined = Of<'shape' | 'text' | 'image'>;
export function BorderRows({ elements }: { elements: SlideElement[] }) {
  const lined: Outlined[] = ofType(elements, 'shape', 'text', 'image');
  if (!lined.length) return null;
  const on = lined.every(e => e.stroke && e.stroke.paint.type !== 'none' && e.stroke.width > 0), mixed = isMixed(lined, e => !!e.stroke);
  const change = (key: string, recipe: (s: Stroke) => void) => edit(lined, `stroke-${key}`, el => {
    el.stroke ??= makeStroke('@text', 3);
    recipe(el.stroke as Stroke);
  });
  return (
    <>
      <Switch label={t('Border', 'เส้นขอบ')} checked={on} onChange={v => edit(lined, 'stroke-on', el => { if (!v) delete el.stroke; else if (!el.stroke || el.stroke.paint.type === 'none' || !el.stroke.width) el.stroke = makeStroke('@text', 3); })} />
      {(on || mixed) && <div className="in-line">
        <PaintOf label={t('Border colour', 'สีเส้นขอบ')} allowNone={false} items={lined} read={e => e.stroke?.paint} onChange={paint => change('paint', s => { s.paint = paint; })} />
        <NumberField label={t('Border width', 'ความหนาเส้นขอบ')} min={0} max={200} step={0.5} unit="px" value={common(lined, e => e.stroke?.width)} onChange={v => change('width', s => { s.width = v; })} />
        <Select label={t('Border style', 'แบบเส้นขอบ')} options={dashes()} value={common(lined, e => e.stroke?.dash)} onChange={v => change('dash', s => { s.dash = v; if (v === 'dot') s.cap = 'round'; })} />
      </div>}
      <CornerRow elements={lined} />
    </>
  );
}

/** Rounded corners in slide px, wherever the outline can have them. */
function CornerRow({ elements }: { elements: Outlined[] }) {
  const radius = (e: Outlined): number | null => {
    if (e.type === 'text') return e.radius ?? 0;
    const g = e.type === 'image' ? e.mask : e.geom;
    if (g.kind !== 'preset') return null;
    if (g.preset === 'rect') return 0;
    const def = SHAPES.find(s => s.id === g.preset)?.adj.find(a => a.key === 'r');
    return def ? (g.adj.r ?? def.default) * Math.min(e.w, e.h) : null;
  };
  if (elements.some(e => radius(e) === null)) return null;
  const top = Math.max(1, Math.round(Math.min(...elements.map(e => Math.min(e.w, e.h))) / 2));
  return (
    <SliderField label={t('Corners', 'ความมนของมุม')} min={0} max={top} unit="px" value={common(elements, e => Math.round(radius(e)!))}
      onChange={v => edit(elements, 'radius', el => {
        const share = Math.min(0.5, v / Math.max(1, Math.min(el.w, el.h)));
        if (el.type === 'text') { el.radius = v; return; }
        const g = el.type === 'image' ? el.mask : el.geom;
        if (g.kind !== 'preset') return;
        if (g.preset === 'rect') { if (!v) return; g.preset = 'roundRect'; }
        g.adj.r = share;
      })} />
  );
}

const HEADS = () => [
  { value: 'none' as const, label: t('None', 'ไม่มี') }, { value: 'triangle' as const, label: t('Triangle', 'สามเหลี่ยม') }, { value: 'arrow' as const, label: t('Open arrow', 'หัวเปิด') },
  { value: 'circle' as const, label: t('Dot', 'จุดกลม') }, { value: 'diamond' as const, label: t('Diamond', 'ข้าวหลามตัด') }, { value: 'bar' as const, label: t('Bar', 'ขีด') },
];

/** Paint, width and ends of lines. */
export function LineRows({ lines }: { lines: Of<'line'>[] }) {
  return (
    <>
      <Row label={t('Colour', 'สี')}>
        <PaintOf label={t('Line colour', 'สีเส้น')} allowNone={false} items={lines} read={e => e.stroke.paint} onChange={paint => edit(lines, 'line-paint', el => { el.stroke.paint = paint; })} />
      </Row>
      <SliderField label={t('Width', 'ความหนา')} min={0.5} max={40} step={0.5} unit="px" value={common(lines, e => e.stroke.width)} onChange={v => edit(lines, 'line-width', el => { el.stroke.width = v; })} />
      <Row label={t('Style', 'แบบเส้น')}><Select label={t('Style', 'แบบเส้น')} options={dashes()} value={common(lines, e => e.stroke.dash)} onChange={v => edit(lines, 'line-dash', el => { el.stroke.dash = v; })} /></Row>
      <Row label={t('Start', 'ต้นเส้น')}><Select label={t('Start of the line', 'หัวต้นเส้น')} options={HEADS()} value={common(lines, e => e.startHead)} onChange={v => edit(lines, 'line-start', el => { el.startHead = v; })} /></Row>
      <Row label={t('End', 'ปลายเส้น')}><Select label={t('End of the line', 'หัวปลายเส้น')} options={HEADS()} value={common(lines, e => e.endHead)} onChange={v => edit(lines, 'line-end', el => { el.endHead = v; })} /></Row>
    </>
  );
}

const SHADOW = { dx: 0, dy: 8, blur: 24, spread: 0, color: '#16233a59' };
const GLASS = { blur: 14, tint: '#ffffff40', saturation: 1.4, edge: 0.6 };

/** Shadow, frosted glass and blur. Each has a plain switch; the sliders show only while it is on. */
export function EffectsSection({ elements }: { elements: SlideElement[] }) {
  const shadow = common(elements, e => !!e.shadow), glassy = elements.filter(e => e.type !== 'line'), glass = common(glassy, e => !!e.glass), blur = common(elements, e => !!e.blur);
  const sh = <K extends 'dx' | 'dy' | 'blur' | 'spread'>(key: K, label: string, min: number, max: number) => (
    <SliderField label={label} min={min} max={max} value={common(elements, e => e.shadow?.[key])} onChange={v => edit(elements, `shadow-${key}`, el => { (el.shadow ??= { ...SHADOW })[key] = v; })} />
  );
  const gl = (key: 'blur' | 'saturation' | 'edge', label: string, min: number, max: number, step: number, format?: { scale: number; unit: string }) => (
    <SliderField label={label} min={min} max={max} step={step} format={format} value={common(glassy, e => e.glass?.[key])} onChange={v => edit(glassy, `glass-${key}`, el => { (el.glass ??= { ...GLASS })[key] = v; })} />
  );
  return (
    <Section title={t('Effects', 'เอฟเฟกต์')} collapsible>
      <Switch label={t('Shadow', 'เงา')} checked={!!shadow} onChange={v => edit(elements, 'shadow-on', el => { if (v) el.shadow ??= { ...SHADOW }; else delete el.shadow; })} />
      {shadow && <div className="in-nested">
        <Row label={t('Colour', 'สี')}><ColorField label={t('Shadow colour', 'สีเงา')} value={common(elements, e => e.shadow?.color)} onChange={color => edit(elements, 'shadow-color', el => { (el.shadow ??= { ...SHADOW }).color = color; })} /></Row>
        {sh('dx', t('Across', 'แนวนอน'), -80, 80)}{sh('dy', t('Down', 'แนวตั้ง'), -80, 80)}{sh('blur', t('Softness', 'ความนุ่ม'), 0, 120)}{sh('spread', t('Spread', 'การแผ่'), -40, 40)}
      </div>}
      {glassy.length > 0 && <Switch label={t('Frosted glass', 'กระจกฝ้า')} hint={t('Blurs what is behind it', 'เบลอสิ่งที่อยู่ด้านหลัง')} checked={!!glass} onChange={v => edit(glassy, 'glass-on', el => {
        if (!v) { delete el.glass; return; }
        el.glass ??= { ...GLASS };
        // The glass lies behind the fill, so an opaque fill would hide it.
        if ((el.type === 'shape' || el.type === 'text') && el.fill.type !== 'none') el.fill = { type: 'none' };
      })} />}
      {glass && <div className="in-nested">
        <Row label={t('Tint', 'สีเคลือบ')}><ColorField label={t('Glass tint', 'สีเคลือบกระจก')} value={common(glassy, e => e.glass?.tint)} onChange={tint => edit(glassy, 'glass-tint', el => { (el.glass ??= { ...GLASS }).tint = tint; })} /></Row>
        {gl('blur', t('Frost', 'ความฝ้า'), 0, 60, 1)}{gl('saturation', t('Vividness', 'ความสดของสี'), 0, 3, 0.05, { scale: 100, unit: '%' })}{gl('edge', t('Bright edge', 'ขอบสว่าง'), 0, 1, 0.01, { scale: 100, unit: '%' })}
      </div>}
      <Switch label={t('Blur', 'เบลอ')} checked={!!blur} onChange={v => edit(elements, 'blur-on', el => { if (v) el.blur ||= 6; else delete el.blur; })} />
      {blur && <div className="in-nested"><SliderField label={t('Amount', 'ปริมาณ')} min={0.5} max={60} step={0.5} unit="px" value={common(elements, e => e.blur)} onChange={v => edit(elements, 'blur', el => { el.blur = v; })} /></div>}
    </Section>
  );
}

/** Sliders for the current preset's own proportions, such as the points of a star. */
export function AdjustRows({ elements }: { elements: SlideElement[] }) {
  const shapes = ofType(elements, 'shape'), preset = common(shapes, e => (e.geom.kind === 'preset' ? e.geom.preset : null));
  const info = shapes.length === elements.length && preset ? SHAPES.find(s => s.id === preset) : undefined;
  if (!info) return null;
  return info.adj.filter(a => a.key !== 'r').map(a => {
    const share = a.max <= 2 && a.step < 1;
    return (
      <SliderField key={a.key} label={tl(a.label)} min={a.min} max={a.max} step={a.step} {...(share ? { format: { scale: 100, unit: '%' } } : /start|end/.test(a.key) ? { unit: '°' } : {})}
        value={common(shapes, e => (e.geom.kind === 'preset' ? e.geom.adj[a.key] ?? a.default : a.default))}
        onChange={v => edit(shapes, `adj-${a.key}`, el => { if (el.geom.kind === 'preset') el.geom.adj[a.key] = v; })} />
    );
  });
}
