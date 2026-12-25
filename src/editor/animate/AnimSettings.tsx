import { ArrowLeft, Copy, CopyPlus, Pencil, PenTool, Play, RefreshCw, Trash2 } from 'lucide-react';
import { effectOf, type EffectOption, OPTION_LABELS } from '../../engine';
import type { Animation, Id, Pt, Repeat, TextSplit } from '../../model/types';
import { Button, ColorField, IconButton, NumberField, Row, Section, Segmented, Select, SliderField, Switch, t, tl } from '../../ui';
import { useEditor } from '../store';
import { CascadeField } from './CascadeField';
import { autoPlay, copyAnims, duplicatePicked, removePicked, tune } from './commands';
import { EasingField } from './EasingField';
import { editAnimations, placedOf, textOf, timelineOf, timingOf, useSlide } from './facts';
import { drawPath } from './Gallery';
import { KeyframeFields } from './KeyframeFields';
import { CLASS_ICONS, classColor, effectName } from './labels';
import { setShownDelay } from './moves';
import { playAnimations } from './preview';
import { StartField } from './StartField';
import { shownDelays } from './timing';

/** The value all animations share, or undefined when they differ. */
function common<T>(anims: Animation[], read: (a: Animation) => T): T | undefined {
  const first = read(anims[0]), text = JSON.stringify(first);
  return anims.every(a => JSON.stringify(read(a)) === text) ? first : undefined;
}

/** Everything about the picked animations. With several picked, fields that differ show "Mixed" and a change applies to all. */
export function AnimSettings({ onSwap, onBack }: { onSwap(ids: Id[]): void; /** small screens show the settings in place of the list */ onBack?(): void }) {
  const slide = useSlide(), picked = useEditor(s => s.selectedAnims);
  if (!slide) return null;
  const timing = timingOf(slide), slots = timing.slots.filter(s => picked.includes(s.anim.id));
  if (!slots.length) return null;
  const anims = slots.map(s => s.anim), ids = anims.map(a => a.id), [first] = anims, delays = shownDelays(timing);
  const targets = [...new Set(anims.map(a => a.target))], cls = common(anims, a => a.cls), effect = common(anims, a => effectOf(a)?.id ?? a.cls), Icon = CLASS_ICONS[first.cls];
  const shown = new Set(slots.map(s => delays[s.index])), placed = placedOf(slide);
  const set = (patch: Partial<Animation>, key?: string) => tune(ids, a => ({ ...a, ...patch }), key && `anim-${key}`);
  const withText = targets.every(id => textOf(placed.get(id)?.el)), def = effect ? effectOf(first) : undefined;
  return (
    <div className={`an-settings${onBack ? ' is-screen' : ''}`}>
      <header className={`an-picked${onBack ? ' is-screen' : ''}`} style={{ '--c': cls ? classColor(cls) : 'var(--ink-3)' } as React.CSSProperties}>
        {onBack && <IconButton icon={ArrowLeft} label={t('Back to the list', 'กลับไปที่รายการ')} onClick={onBack} />}
        <span className="an-glyph"><Icon size={15} strokeWidth={2.1} aria-hidden /></span>
        <h3>{anims.length > 1 ? t('{n} animations', '{n} แอนิเมชัน', { n: anims.length }) : effectName(first)}</h3>
        <span className="an-actions">
          <IconButton size="s" icon={Play} label={t('Play', 'เล่น')} onClick={() => playAnimations(ids)} />
          <IconButton size="s" icon={RefreshCw} label={t('Change effect', 'เปลี่ยนเอฟเฟกต์')} onClick={() => onSwap(ids)} />
          <IconButton size="s" icon={CopyPlus} label={t('Duplicate', 'ทำสำเนา')} onClick={duplicatePicked} />
          <IconButton size="s" icon={Copy} label={t('Copy', 'คัดลอก')} onClick={() => copyAnims(ids)} />
          <IconButton size="s" icon={Trash2} tone="danger" label={t('Delete', 'ลบ')} onClick={() => removePicked(ids)} />
        </span>
      </header>
      {anims.length === 1 && first.cls === 'keyframes' && <KeyframeFields slot={slots[0]} />}
      <Section title={t('Timing', 'จังหวะเวลา')}>
        <StartField slots={slots} />
        <Row label={t('Delay', 'หน่วง')}>
          <NumberField label={t('Delay', 'หน่วง')} unit={t('s', 'วิ')} step={0.01} min={slots.every(s => s.dep >= 0) ? -3600 : 0} max={3600} value={shown.size === 1 ? [...shown][0] / 1000 : undefined}
            onChange={v => editAnimations(s => setShownDelay(s, ids, v * 1000, timelineOf(s)), 'anim-delay')} />
        </Row>
        <Row label={t('Duration', 'ระยะเวลา')}>
          <NumberField label={t('Duration', 'ระยะเวลา')} unit={t('s', 'วิ')} step={0.01} min={0.01} max={3600} value={mixed(common(anims, a => a.duration), v => v / 1000)} onChange={v => set({ duration: Math.max(1, v * 1000) }, 'duration')} />
        </Row>
        <EasingField value={common(anims, a => a.easing)} onChange={easing => set({ easing }, 'easing')} />
      </Section>
      {def && def.options.length > 0 && (
        <Section title={t('Effect', 'เอฟเฟกต์')}>
          {def.options.map(o => <OptionField key={o.key} option={o} value={common(anims, a => a.options[o.key] ?? o.default)}
            onChange={(v, done) => { tune(ids, a => ({ ...a, options: { ...a.options, [o.key]: v } }), `anim-option-${o.key}`); if (done) autoPlay(ids); }} />)}
        </Section>
      )}
      {cls === 'path' && <PathFields anims={anims} ids={ids} />}
      {withText && cls && cls !== 'path' && <SplitFields anims={anims} ids={ids} />}
      {targets.length > 1 && <CascadeField ids={ids} targets={targets} />}
      <RepeatFields anims={anims} set={set} />
      {cls !== 'path' && <Section title={t('Fixed point', 'จุดยึด')} collapsible defaultOpen={anims.some(a => a.origin)}>
        <OriginField value={common(anims, a => a.origin ?? null)} onChange={origin => { tune(ids, ({ origin: _, ...a }) => (origin ? { ...a, origin } : a)); autoPlay(ids); }} />
      </Section>}
    </div>
  );
}
const mixed = (v: number | undefined, read: (v: number) => number): number | undefined => (v === undefined ? undefined : read(v));

function OptionField({ option: o, value, onChange }: { option: EffectOption; value: string | number | boolean | undefined; onChange(v: string | number | boolean, done?: boolean): void }) {
  const label = tl(OPTION_LABELS[o.key] ?? { en: o.key, th: o.key });
  if (o.kind === 'number') {
    const min = o.min ?? 0, max = o.max ?? 100, v = typeof value === 'number' ? value : undefined;
    // A factor such as 1.12 reads better as 112 %.
    const factor = (o.step ?? 1) < 1 && max <= 5 && o.key !== 'turns', format = factor ? { scale: 100, unit: '%' } : undefined;
    const unit = o.key === 'degrees' ? '°' : o.key === 'distance' ? 'px' : undefined;
    return max - min > 1000
      ? <Row label={label}><NumberField label={label} min={min} max={max} step={o.step} unit={unit} value={v} onChange={n => onChange(n)} /></Row>
      : <SliderField label={label} min={min} max={max} step={o.step} unit={unit} format={format} value={v} onChange={n => onChange(n)} />;
  }
  if (o.kind === 'color') return <Row label={label}><ColorField label={label} value={typeof value === 'string' ? value : undefined} onChange={c => onChange(c)} /></Row>;
  if (o.kind === 'toggle') return <Switch label={label} checked={value === true} onChange={v => onChange(v, true)} />;
  const choices = o.choices ?? [], name = (c: string) => tl(OPTION_LABELS[c] ?? { en: c, th: c });
  if (o.kind === 'direction' && choices.length > 2) return <Row label={label}><DirectionField choices={choices} value={typeof value === 'string' ? value : undefined} name={name} label={label} onChange={v => onChange(v, true)} /></Row>;
  return <Row label={label}><Select label={label} value={typeof value === 'string' ? value : undefined} options={choices.map(c => ({ value: c, label: name(c) }))} onChange={v => onChange(v, true)} /></Row>;
}

const PAD = ['upLeft', 'up', 'upRight', 'left', 'center', 'right', 'downLeft', 'down', 'downRight'];
/** A small compass: each dot is the side the element comes from or goes to. */
function DirectionField({ choices, value, name, label, onChange }: { choices: string[]; value: string | undefined; name(c: string): string; label: string; onChange(v: string): void }) {
  if (choices.some(c => !PAD.includes(c))) return <Select label={label} value={value} options={choices.map(c => ({ value: c, label: name(c) }))} onChange={onChange} />;
  return (
    <div className="an-pad" role="radiogroup" aria-label={label}>
      {PAD.map(c => (choices.includes(c)
        ? <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={name(c)} title={name(c)} data-side={c} onClick={() => onChange(c)} />
        : <span key={c} />))}
      <output>{value ? name(value) : t('Mixed', 'หลายค่า')}</output>
    </div>
  );
}

const NINE: Pt[] = [0, 0.5, 1].flatMap(y => [0, 0.5, 1].map(x => ({ x, y })));
function OriginField({ value, onChange }: { value: Pt | null | undefined; onChange(p: Pt | undefined): void }) {
  const names = [t('Top left', 'บนซ้าย'), t('Top', 'บน'), t('Top right', 'บนขวา'), t('Left', 'ซ้าย'), t('Centre', 'กลาง'), t('Right', 'ขวา'), t('Bottom left', 'ล่างซ้าย'), t('Bottom', 'ล่าง'), t('Bottom right', 'ล่างขวา')];
  return (
    <>
      <p className="ui-hint">{t('The point that stays in place while the element turns or changes size.', 'จุดที่อยู่กับที่ขณะวัตถุหมุนหรือเปลี่ยนขนาด')}</p>
      <div className="an-origin">
        <div className="an-pad is-origin" role="radiogroup" aria-label={t('Fixed point', 'จุดยึด')}>
          {NINE.map((p, i) => <button key={i} type="button" role="radio" aria-checked={!!value && value.x === p.x && value.y === p.y} aria-label={names[i]} title={names[i]} onClick={() => onChange(p)} />)}
        </div>
        <Button size="s" variant="ghost" disabled={value === null} onClick={() => onChange(undefined)}>{value === null ? t('Automatic', 'อัตโนมัติ') : t('Back to automatic', 'กลับเป็นอัตโนมัติ')}</Button>
      </div>
    </>
  );
}

type Loop = 'once' | 'times' | 'until-next' | 'until-slide-end';
const loopOf = (r: Repeat): Loop => (r.mode !== 'count' ? r.mode : r.count === 1 ? 'once' : 'times');
function RepeatFields({ anims, set }: { anims: Animation[]; set(patch: Partial<Animation>, key?: string): void }) {
  const loop = common(anims, a => loopOf(a.repeat)), times = common(anims, a => (a.repeat.mode === 'count' ? a.repeat.count : null));
  return (
    <Section title={t('Repeat and end', 'เล่นซ้ำและตอนจบ')}>
      <Row label={t('Repeat', 'เล่นซ้ำ')}>
        <Select<Loop> label={t('Repeat', 'เล่นซ้ำ')} value={loop} onChange={v => set({ repeat: v === 'once' ? { mode: 'count', count: 1 } : v === 'times' ? { mode: 'count', count: 2 } : { mode: v } })} options={[
          { value: 'once', label: t('Play once', 'เล่นครั้งเดียว') }, { value: 'times', label: t('A number of times', 'ตามจำนวนครั้ง') },
          { value: 'until-next', label: t('Until the next click', 'จนกว่าจะคลิกครั้งถัดไป') }, { value: 'until-slide-end', label: t('Until the slide ends', 'จนจบสไลด์') }]} />
      </Row>
      {loop === 'times' && <Row label={t('Times', 'จำนวนครั้ง')}><NumberField label={t('Times', 'จำนวนครั้ง')} min={0.5} max={999} step={0.5} value={times ?? undefined} onChange={count => set({ repeat: { mode: 'count', count } }, 'repeat')} /></Row>}
      <Switch label={t('Play backwards afterwards', 'เล่นย้อนกลับหลังจบ')} checked={anims.every(a => a.autoReverse)} onChange={autoReverse => set({ autoReverse })} />
      <Row label={t('Afterwards', 'หลังจบ')}>
        <Select label={t('Afterwards', 'หลังจบ')} value={common(anims, a => a.after)} onChange={after => set({ after })} options={[
          { value: 'hold', label: t('Stay as it ends', 'คงสภาพตอนจบ') }, { value: 'reset', label: t('Back to normal', 'กลับเป็นปกติ') }, { value: 'hide', label: t('Hide the element', 'ซ่อนวัตถุ') }]} />
      </Row>
    </Section>
  );
}

function SplitFields({ anims, ids }: { anims: Animation[]; ids: Id[] }) {
  const by = common(anims, a => a.split?.by ?? 'whole'), split = anims.every(a => a.split);
  const change = (patch: Partial<TextSplit>, key?: string) => tune(ids, a => ({ ...a, split: { by: 'letter', stagger: 40, order: 'forward', ...a.split, ...patch } }), key);
  return (
    <Section title={t('Text', 'ข้อความ')}>
      <Segmented block label={t('Text comes', 'ข้อความเคลื่อนไหว')} value={by} options={[
        { value: 'whole', label: t('Whole', 'ทั้งหมด') }, { value: 'paragraph', label: t('Lines', 'บรรทัด') }, { value: 'word', label: t('Words', 'คำ') }, { value: 'letter', label: t('Letters', 'ตัวอักษร') }]}
        onChange={v => {
          if (v === 'whole') tune(ids, ({ split: _, ...a }) => a);
          else change({ by: v, ...(split ? {} : { stagger: v === 'paragraph' ? 300 : v === 'word' ? 90 : 40 }) });
          autoPlay(ids);
        }} />
      {split && <>
        <Row label={t('Gap', 'ห่างกัน')}>
          <NumberField label={t('Time between two parts', 'เวลาระหว่างสองส่วน')} unit={t('s', 'วิ')} step={0.01} min={0} max={10} value={mixed(common(anims, a => a.split!.stagger), v => v / 1000)} onChange={v => change({ stagger: v * 1000 }, 'anim-stagger')} />
        </Row>
        <Row label={t('Order', 'ลำดับ')}>
          <Select label={t('Order', 'ลำดับ')} value={common(anims, a => a.split!.order)} onChange={order => { change({ order }); autoPlay(ids); }} options={[
            { value: 'forward', label: t('From the start', 'จากต้น') }, { value: 'backward', label: t('From the end', 'จากท้าย') }, { value: 'center', label: t('From the centre', 'จากกลาง') }, { value: 'random', label: t('Random', 'สุ่ม') }]} />
        </Row>
      </>}
    </Section>
  );
}

function PathFields({ anims, ids }: { anims: Animation[]; ids: Id[] }) {
  const only = anims.length === 1 ? anims[0] : undefined, edit = (patch: { closed?: boolean; orient?: boolean }) => {
    tune(ids, a => (a.path ? { ...a, path: { ...a.path, ...patch } } : a));
    autoPlay(ids);
  };
  return (
    <Section title={t('Path', 'เส้นทาง')}>
      <p className="ui-hint">{t('Drag the points on the slide to change the path. Double-click the line to add a point.', 'ลากจุดบนสไลด์เพื่อปรับเส้นทาง ดับเบิลคลิกที่เส้นเพื่อเพิ่มจุด')}</p>
      <Switch label={t('Turn along the path', 'หันตามเส้นทาง')} checked={anims.every(a => a.path?.orient)} onChange={orient => edit({ orient })} />
      <Switch label={t('End where it starts', 'จบที่จุดเริ่มต้น')} checked={anims.every(a => a.path?.closed)} onChange={closed => edit({ closed })} />
      {only && <div className="an-buttons">
        <Button size="s" icon={PenTool} onClick={() => drawPath('pen', only.id, only.target)}>{t('Draw again', 'วาดใหม่')}</Button>
        <Button size="s" icon={Pencil} onClick={() => drawPath('freehand', only.id, only.target)}>{t('Freehand', 'มือเปล่า')}</Button>
      </div>}
    </Section>
  );
}
