import { useMemo } from 'react';
import type { SlideElement, TextCurve, TextEffects } from '../../model/types';
import { DEFAULT_THEME, makeText, makeTextElement } from '../../model/factory';
import { resizeElement } from '../../model/transform';
import { curveBounds } from '../../render/text/curve';
import { useFontsVersion } from '../../render/live';
import { textHeight, textWidth } from '../../render/text/layout';
import { ColorField, Row, Section, Segmented, SliderField, Switch, t, tl } from '../../ui';
import { returnFocus } from '../canvas/textCommands';
import { MiniElement } from '../panels/MiniElement';
import { useEditor } from '../store';
import { common, textSize, withText, type WithText } from './common';
import { CURVE_STARTS, EFFECT_DEFS, toggleEffect, type EffectDef } from './effectDefs';
import { PaintOf } from './PaintOf';
import { edit } from './useSelected';

/** Small gallery to switch effects on and off, and sliders for those that are on. They can be combined. */
export function TextEffectsSection({ elements }: { elements: SlideElement[] }) {
  const bodies = withText(elements);
  if (!bodies.length) return null;
  return (
    <Section title={t('Text effects', 'เอฟเฟกต์ข้อความ')} collapsible>
      <EffectGallery bodies={bodies} />
      {EFFECT_DEFS.filter(d => bodies.some(b => b.text.effects[d.key])).map(d => (
        <div key={d.key} className="in-nested"><h4>{tl(d.label)}</h4><EffectRows effect={d.key} bodies={bodies} /></div>
      ))}
    </Section>
  );
}

function EffectGallery({ bodies }: { bodies: WithText[] }) {
  return (
    <div className="in-effects">
      {EFFECT_DEFS.map(d => {
        const on = bodies.every(b => b.text.effects[d.key]);
        return (
          <button key={d.key} type="button" aria-pressed={on} onClick={() => edit(bodies, `fx-${d.key}`, el => toggleEffect(el.text, d.key, !on, textSize(el.text)))}>
            <EffectSample def={d} /><span>{tl(d.label)}</span>
          </button>
        );
      })}
    </div>
  );
}

function EffectSample({ def }: { def: EffectDef }) {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME, fonts = useFontsVersion();
  const el = useMemo(() => {
    const body = makeText(t('Ag', 'กข'), { font: 'Kanit', size: 72, weight: 700, color: def.dark ? '#ffffff' : '#2b3a55' }, { align: 'center', lineHeight: 1.2 });
    body.effects = { [def.key]: def.start(80) } as TextEffects;
    return makeTextElement(body, 0, 0, 130, textHeight(body, 130, theme));
  }, [def, theme, fonts]);
  return <span className={`in-effect-tile${def.dark ? ' is-dark' : ''}`}><MiniElement el={el} theme={theme} w={78} h={50} pad={4} /></span>;
}

const PERCENT = { scale: 100, unit: '%' };

function EffectRows({ effect, bodies }: { effect: keyof TextEffects; bodies: WithText[] }) {
  /** One number or colour inside an effect. */
  const read = <K extends keyof TextEffects>(key: K) => <F extends keyof NonNullable<TextEffects[K]>>(field: F) => common(bodies, b => (b.text.effects[key] as NonNullable<TextEffects[K]> | undefined)?.[field]);
  const write = <K extends keyof TextEffects>(key: K, field: string, value: unknown) =>
    edit(bodies, `fx-${key}-${field}`, el => { const fx = el.text.effects[key] as Record<string, unknown> | undefined; if (fx) fx[field] = value; });
  const slide = (key: keyof TextEffects, field: string, label: string, min: number, max: number, step = 0.5, format?: typeof PERCENT, unit?: string) => (
    <SliderField label={label} min={min} max={max} step={step} format={format} unit={unit} value={(read(key) as (f: string) => number | undefined)(field)} onChange={v => write(key, field, v)} />
  );
  const color = (key: keyof TextEffects, field: string, label: string) => (
    <Row label={label}><ColorField label={label} value={(read(key) as (f: string) => string | undefined)(field)} onChange={v => write(key, field, v)} /></Row>
  );
  const em = Math.max(24, ...bodies.map(b => textSize(b.text)));
  const colour = t('Colour', 'สี');
  switch (effect) {
    case 'outline': return <>{color('outline', 'color', colour)}{slide('outline', 'width', t('Width', 'ความหนา'), 0.5, Math.round(em * 0.25))}
      <Switch label={t('Only the outline', 'เฉพาะเส้นขอบ')} checked={read('outline')('hollow') ?? false} onChange={v => write('outline', 'hollow', v)} /></>;
    case 'shadow': return <>{color('shadow', 'color', colour)}{slide('shadow', 'dx', t('Across', 'แนวนอน'), -Math.round(em / 2), Math.round(em / 2))}{slide('shadow', 'dy', t('Down', 'แนวตั้ง'), -Math.round(em / 2), Math.round(em / 2))}{slide('shadow', 'blur', t('Softness', 'ความนุ่ม'), 0, Math.round(em * 0.8))}</>;
    case 'neon': return <>{color('neon', 'color', colour)}{slide('neon', 'intensity', t('Glow', 'ความสว่าง'), 0, 1, 0.01, PERCENT)}<p className="ui-hint">{t('Neon shows best on a dark background.', 'นีออนเห็นชัดที่สุดบนพื้นหลังเข้ม')}</p></>;
    case 'glass': return <>{color('glass', 'tint', t('Tint', 'สีเคลือบ'))}{slide('glass', 'opacity', t('Body', 'เนื้อกระจก'), 0, 1, 0.01, PERCENT)}{slide('glass', 'shine', t('Shine', 'ความเงา'), 0, 1, 0.01, PERCENT)}</>;
    case 'echo': return <>{color('echo', 'color', colour)}{slide('echo', 'count', t('Copies', 'จำนวนชั้น'), 1, 12, 1)}{slide('echo', 'dx', t('Across', 'แนวนอน'), -Math.round(em / 2), Math.round(em / 2))}{slide('echo', 'dy', t('Down', 'แนวตั้ง'), -Math.round(em / 2), Math.round(em / 2))}</>;
    case 'extrude': return <>{color('extrude', 'color', colour)}{slide('extrude', 'depth', t('Depth', 'ความลึก'), 1, Math.round(em))}{slide('extrude', 'angle', t('Direction', 'ทิศทาง'), 0, 360, 1, undefined, '°')}</>;
    case 'glitch': return <>{color('glitch', 'colorA', t('First colour', 'สีแรก'))}{color('glitch', 'colorB', t('Second colour', 'สีที่สอง'))}{slide('glitch', 'offset', t('Shift', 'ระยะเหลื่อม'), 0, Math.round(em / 4))}</>;
    case 'background': return <>{color('background', 'color', colour)}{slide('background', 'padding', t('Margin', 'ระยะขอบ'), 0, Math.round(em))}{slide('background', 'radius', t('Corners', 'ความมน'), 0, Math.round(em))}</>;
    case 'fill': return (
      <Row label={t('Paint', 'การลงสี')}>
        <PaintOf label={t('Text paint', 'การลงสีตัวอักษร')} allowNone={false} pictures items={bodies} read={b => b.text.effects.fill} onChange={fill => edit(bodies, 'fx-fill', el => { el.text.effects.fill = fill; })} />
      </Row>
    );
  }
}

/** Gives a bent text a box it fits in, and back to a following height when it is straight again. Mutates a draft. */
function setCurve(el: WithText, curve: TextCurve | undefined): void {
  const was = !!el.text.curve;
  if (curve) el.text.curve = curve; else delete el.text.curve;
  if (el.type !== 'text') return;
  if (curve && !was && el.text.fit === 'height') { el.text.fit = 'none'; el.text.vAlign = 'middle'; delete el.text.minHeight; }
  if (!curve && was) { el.text.fit = 'height'; el.text.vAlign = 'top'; }
}

/** Resizes boxes about their centre to hold the bent text. Reads the stored elements, because layout caches need plain objects. */
function fitCurves(ids: string[]): void {
  const { deck } = useEditor.getState();
  if (!deck) return;
  const theme = deck.theme, elements = withText(deck.slides.flatMap(s => s.elements)).filter(e => ids.includes(e.id) && e.type === 'text' && e.text.curve && e.text.fit === 'none');
  if (!elements.length) return;
  const sizes = new Map(elements.map(e => { const b = curveBounds(e.text, theme), [pt, pr, pb, pl] = e.text.padding; return [e.id, { w: Math.ceil(b.w + pl + pr + 8), h: Math.ceil(b.h + pt + pb + 8) }]; }));
  edit(elements, 'curve', el => {
    const size = sizes.get(el.id);
    if (!size) return;
    const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
    resizeElement(el as SlideElement, size.w, size.h);
    el.x = cx - el.w / 2; el.y = cy - el.h / 2;
  });
}

/** A straight line again: as wide as its words, and where the curve was. */
function straighten(bodies: WithText[]): void {
  const { deck } = useEditor.getState();
  if (!deck) return;
  const flat = bodies.filter(el => el.type === 'text' && el.text.curve).map(el => {
    const text = { ...el.text, curve: undefined }, w = Math.ceil(Math.min(textWidth(text, deck.theme) + 2, Math.max(el.w, deck.size.w * 0.9)));
    return { id: el.id, w, h: textHeight(text, w, deck.theme) };
  });
  edit(bodies, 'curve', el => {
    const size = flat.find(f => f.id === el.id);
    if (!size) return;
    el.x += (el.w - size.w) / 2; el.y += (el.h - size.h) / 2;
    el.w = size.w; el.h = size.h;
  });
}

export function CurveSection({ elements }: { elements: SlideElement[] }) {
  const bodies = withText(elements);
  if (!bodies.length) return null;
  const curve = common(bodies, b => b.text.curve), kind = common(bodies, b => b.text.curve?.type ?? 'none');
  const change = (recipe: (c: TextCurve) => void) => {
    edit(bodies, 'curve', el => { if (el.text.curve) recipe(el.text.curve); });
    fitCurves(bodies.map(b => b.id));
  };
  return (
    <Section title={t('Curve', 'ความโค้งของข้อความ')} collapsible defaultOpen={kind !== 'none'}>
      <Segmented block label={t('Curve', 'ความโค้งของข้อความ')} value={kind} onChange={v => {
        edit(bodies, 'curve', el => setCurve(el as WithText, v === 'none' ? undefined : { ...CURVE_STARTS[v] }));
        if (v !== 'none') fitCurves(bodies.map(b => b.id));
        else straighten(bodies);
        returnFocus();
      }} options={[{ value: 'none', label: t('Straight', 'ตรง') }, { value: 'arc', label: t('Arc', 'โค้ง') }, { value: 'wave', label: t('Wave', 'คลื่น') }, { value: 'rise', label: t('Rise', 'เอียงขึ้น') }]} />
      {curve?.type === 'arc' && <SliderField label={t('Bend', 'ความโค้ง')} min={-100} max={100} unit="%" value={curve.amount} onChange={v => change(c => { if (c.type === 'arc') c.amount = v; })} />}
      {curve?.type === 'wave' && <>
        <SliderField label={t('Height', 'ความสูง')} min={-1.5} max={1.5} step={0.05} value={curve.amplitude} onChange={v => change(c => { if (c.type === 'wave') c.amplitude = v; })} />
        <SliderField label={t('Waves', 'จำนวนคลื่น')} min={0.5} max={6} step={0.25} value={curve.cycles} onChange={v => change(c => { if (c.type === 'wave') c.cycles = v; })} />
      </>}
      {curve?.type === 'rise' && <SliderField label={t('Angle', 'มุม')} min={-45} max={45} unit="°" value={curve.angle} onChange={v => change(c => { if (c.type === 'rise') c.angle = v; })} />}
    </Section>
  );
}
