import { HexColorPicker } from 'react-colorful';
import { Pipette } from 'lucide-react';
import { createContext, useContext, useState } from 'react';
import type { Color, GradientStop, Paint, Theme, ThemeColorKey } from '../model/types';
import { isColor, parseHex, resolveColor, withAlpha } from '../model/color';
import { DEFAULT_THEME } from '../model/factory';
import { IconButton, Segmented } from './controls';
import { Popover } from './overlay';
import { SliderField } from './fields';
import { t } from './i18n';

/** The open deck's theme and the colours it already uses. */
export const DeckColors = createContext<{ theme: Theme; used: Color[] }>({ theme: DEFAULT_THEME, used: [] });

const THEME_ROW: ThemeColorKey[] = ['text', 'bg', 'text2', 'bg2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
const BASICS = [
  '#000000', '#4d5c75', '#93a1b8', '#d8dfe9', '#ffffff', '#c43a31', '#f0682f', '#f2a900', '#f7dc4a', '#5fb63d',
  '#1a8f6a', '#12a5c4', '#245beb', '#1b2f7a', '#7a4fd6', '#c14bb4', '#ef7fa8', '#7a4a2c', '#c9a27a', '#2f3a2e',
];
declare global { interface Window { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } } }

function Swatch({ color, selected, onPick, title }: { color: Color; selected: boolean; onPick(): void; title: string }) {
  const { theme } = useContext(DeckColors);
  return (
    <button type="button" className={`ui-swatch${selected ? ' is-selected' : ''}`} title={title} aria-label={title} aria-pressed={selected} onClick={onPick}>
      <span style={{ background: resolveColor(theme, color, '#ffffff') }} />
    </button>
  );
}

export function ColorPanel({ value, onChange, allowNone }: { value: Color | undefined; onChange(c: Color): void; allowNone?: boolean }) {
  const { theme, used } = useContext(DeckColors);
  const literal = resolveColor(theme, value, '#000000');
  const { a } = parseHex(literal);
  const opaque = literal === 'transparent' ? '#ffffff' : literal.slice(0, 7);
  const [draft, setDraft] = useState<string | null>(null);
  const custom = used.filter(c => c.startsWith('#') && !BASICS.includes(c)).slice(0, 10);
  const pick = (hex: string) => onChange(a > 0 && a < 1 ? withAlpha(hex, a) : hex);
  return (
    <div className="ui-color-panel">
      <h4>{t('Theme', 'สีของธีม')}</h4>
      <div className="ui-swatches">{THEME_ROW.map(k => <Swatch key={k} color={`@${k}`} title={`${t('Theme colour', 'สีธีม')} ${theme.colors[k]}`} selected={value === `@${k}`} onPick={() => onChange(`@${k}`)} />)}</div>
      {custom.length > 0 && <>
        <h4>{t('In this deck', 'ใช้อยู่ในงานนี้')}</h4>
        <div className="ui-swatches">{custom.map(c => <Swatch key={c} color={c} title={c} selected={value === c} onPick={() => onChange(c)} />)}</div>
      </>}
      <h4>{t('Basic', 'สีพื้นฐาน')}</h4>
      <div className="ui-swatches">{BASICS.map(c => <Swatch key={c} color={c} title={c} selected={value === c} onPick={() => pick(c)} />)}</div>
      <HexColorPicker color={opaque} onChange={pick} />
      <div className="ui-color-foot">
        <input className="ui-text" aria-label={t('Colour code', 'รหัสสี')} spellCheck={false} value={draft ?? literal}
          onChange={e => setDraft(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={() => {
            const raw = (draft ?? '').trim().toLowerCase();
            const hex = /^#?[0-9a-f]{3}$/.test(raw) ? `#${[...raw.replace('#', '')].map(c => c + c).join('')}` : raw.startsWith('#') ? raw : `#${raw}`;
            if (draft !== null && isColor(hex)) onChange(hex);
            setDraft(null);
          }} />
        {'EyeDropper' in window && <IconButton icon={Pipette} label={t('Pick from the screen', 'ดูดสีจากหน้าจอ')} onClick={() => { new window.EyeDropper!().open().then(r => pick(r.sRGBHex.slice(0, 7))).catch(() => { /* cancelled */ }); }} />}
        {allowNone && <button type="button" className="ui-btn ui-btn-ghost ui-btn-s" onClick={() => onChange('transparent')}>{t('None', 'ไม่มีสี')}</button>}
      </div>
      <SliderField label={t('Opacity', 'ความทึบ')} min={0} max={1} step={0.01} format={{ scale: 100, unit: '%' }} value={a} onChange={v => onChange(withAlpha(opaque, v))} />
    </div>
  );
}

export function ColorField({ value, onChange, label, allowNone }: { value: Color | undefined; onChange(c: Color): void; label: string; allowNone?: boolean }) {
  const { theme } = useContext(DeckColors);
  return (
    <Popover trigger={
      <button type="button" className="ui-color-button" aria-label={label} title={label}>
        <span style={{ background: value === undefined ? 'conic-gradient(#d0453c, #f2a900, #1a8f6a, #245beb, #7a4fd6, #d0453c)' : resolveColor(theme, value) }} />
      </button>}>
      <ColorPanel value={value} onChange={onChange} allowNone={allowNone} />
    </Popover>
  );
}

export function paintCss(theme: Theme, paint: Paint | undefined): string {
  if (!paint || paint.type === 'none') return 'transparent';
  if (paint.type === 'solid') return resolveColor(theme, paint.color);
  if (paint.type === 'image') return 'repeating-conic-gradient(#93a1b8 0 25%, #d8dfe9 0 50%) 0 0 / 10px 10px';
  const stops = [...paint.stops].sort((a, b) => a.at - b.at).map(s => `${resolveColor(theme, s.color)} ${s.at * 100}%`).join(', ');
  return paint.type === 'linear' ? `linear-gradient(${paint.angle + 90}deg, ${stops})` : `radial-gradient(circle at ${paint.cx * 100}% ${paint.cy * 100}%, ${stops})`;
}

const GRADIENTS: [string, string][] = [
  ['#245beb', '#12a5c4'], ['#7a4fd6', '#ef7fa8'], ['#f2a900', '#d0453c'], ['#1a8f6a', '#f7dc4a'], ['#16233a', '#245beb'], ['#ef7fa8', '#f7dc4a'],
];

/**
 * Solid, gradient, picture or none. onPickImage opens the picture chooser and is left out where pictures make no sense.
 */
export function PaintField({ value, onChange, label, onPickImage, allowNone = true }: {
  value: Paint | undefined; onChange(p: Paint): void; label: string; onPickImage?(): void; allowNone?: boolean;
}) {
  const { theme } = useContext(DeckColors);
  const [stop, setStop] = useState(0);
  const kind = value?.type ?? 'none';
  const gradient = value && (value.type === 'linear' || value.type === 'radial') ? value : null;
  const index = gradient ? Math.min(stop, gradient.stops.length - 1) : 0;
  const setStops = (stops: GradientStop[]) => gradient && onChange({ ...gradient, stops });
  const first = value?.type === 'solid' ? value.color : gradient?.stops[0].color ?? '@accent1';
  const setKind = (next: string) => {
    if (next === kind) return;
    if (next === 'none') onChange({ type: 'none' });
    if (next === 'solid') onChange({ type: 'solid', color: first });
    if (next === 'linear') onChange({ type: 'linear', angle: 90, stops: gradient?.stops ?? [{ at: 0, color: first }, { at: 1, color: '@accent5' }] });
    if (next === 'radial') onChange({ type: 'radial', cx: 0.5, cy: 0.5, r: 0.7, stops: gradient?.stops ?? [{ at: 0, color: first }, { at: 1, color: '@accent5' }] });
    if (next === 'image') onPickImage?.();
  };
  return (
    <Popover className="ui-paint-popover" trigger={
      <button type="button" className="ui-color-button is-wide" aria-label={label} title={label}><span style={{ background: paintCss(theme, value) }} className={kind === 'none' ? 'is-none' : ''} /></button>}>
      <Segmented block label={label} value={kind as string} onChange={setKind} options={[
        ...(allowNone ? [{ value: 'none', label: t('None', 'ไม่มี') }] : []),
        { value: 'solid', label: t('Colour', 'สี') }, { value: 'linear', label: t('Gradient', 'ไล่สี') }, { value: 'radial', label: t('Radial', 'วงกลม') },
        ...(onPickImage ? [{ value: 'image', label: t('Picture', 'รูปภาพ') }] : []),
      ]} />
      {value?.type === 'solid' && <ColorPanel value={value.color} onChange={color => onChange({ type: 'solid', color })} />}
      {value?.type === 'image' && <div className="ui-stack">
        <Segmented block label={t('Fit', 'การจัดวาง')} value={value.fit} onChange={fit => onChange({ ...value, fit })} options={[
          { value: 'cover', label: t('Fill', 'เต็ม') }, { value: 'contain', label: t('Fit', 'พอดี') }, { value: 'stretch', label: t('Stretch', 'ยืด') }, { value: 'tile', label: t('Tile', 'เรียงซ้ำ') }]} />
        <SliderField label={t('Opacity', 'ความทึบ')} min={0} max={1} step={0.01} format={{ scale: 100, unit: '%' }} value={value.opacity} onChange={opacity => onChange({ ...value, opacity })} />
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-m" onClick={onPickImage}>{t('Change picture', 'เปลี่ยนรูป')}</button>
      </div>}
      {gradient && <div className="ui-stack">
        <div className="ui-swatches">{GRADIENTS.map(([a, b]) => (
          <button key={a + b} type="button" className="ui-swatch" aria-label={`${a} ${b}`} onClick={() => setStops([{ at: 0, color: a }, { at: 1, color: b }])}><span style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} /></button>))}
        </div>
        <div className="ui-gradient-bar" style={{ background: paintCss(theme, { type: 'linear', angle: 0, stops: gradient.stops }) }}
          onDoubleClick={e => {
            if (gradient.stops.length >= 8) return;
            const box = e.currentTarget.getBoundingClientRect();
            setStops([...gradient.stops, { at: (e.clientX - box.left) / box.width, color: gradient.stops[index].color }]);
            setStop(gradient.stops.length);
          }}>
          {gradient.stops.map((s, i) => (
            <button key={i} type="button" className={`ui-gradient-stop${i === index ? ' is-selected' : ''}`} style={{ left: `${s.at * 100}%`, background: resolveColor(theme, s.color) }}
              aria-label={t('Colour stop {n}', 'จุดสีที่ {n}', { n: i + 1 })}
              onPointerDown={e => { setStop(i); e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={e => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const box = e.currentTarget.parentElement!.getBoundingClientRect();
                const at = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
                if (Math.abs(at - s.at) > 0.004) setStops(gradient.stops.map((x, j) => (j === i ? { ...x, at } : x)));
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const d = e.key === 'ArrowLeft' ? -0.02 : 0.02; setStops(gradient.stops.map((x, j) => (j === i ? { ...x, at: Math.min(1, Math.max(0, x.at + d)) } : x))); }
                if ((e.key === 'Delete' || e.key === 'Backspace') && gradient.stops.length > 2) { setStops(gradient.stops.filter((_, j) => j !== i)); setStop(0); }
                e.stopPropagation();
              }} />))}
        </div>
        <p className="ui-hint">{t('Double-click the bar to add a colour. Press Delete to remove one.', 'ดับเบิลคลิกแถบเพื่อเพิ่มสี กด Delete เพื่อลบ')}</p>
        {gradient.type === 'linear'
          ? <SliderField label={t('Angle', 'มุม')} min={0} max={360} unit="°" value={gradient.angle} onChange={angle => onChange({ ...gradient, angle })} />
          : <SliderField label={t('Size', 'ขนาด')} min={0.1} max={1.5} step={0.01} format={{ scale: 100, unit: '%' }} value={gradient.r} onChange={r => onChange({ ...gradient, r })} />}
        <ColorPanel value={gradient.stops[index].color} onChange={color => setStops(gradient.stops.map((s, i) => (i === index ? { ...s, color } : s)))} />
      </div>}
    </Popover>
  );
}
