import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ease } from '../../engine';
import type { Easing, EasingName } from '../../model/types';
import { NumberField, Popover, Row, Segmented, SliderField, t } from '../../ui';
import { easingName } from './labels';

const same = (a: Easing, b: Easing): boolean => JSON.stringify(a) === JSON.stringify(b);
type Bezier = [number, number, number, number];

/** The usual curves as handles, so a preset can be bent further. */
const HANDLES: Partial<Record<EasingName, Bezier>> = {
  linear: [0.25, 0.25, 0.75, 0.75], ease: [0.25, 0.1, 0.25, 1], easeIn: [0.42, 0, 1, 1], easeOut: [0, 0, 0.58, 1], easeInOut: [0.42, 0, 0.58, 1],
  sineIn: [0.12, 0, 0.39, 0], sineOut: [0.61, 1, 0.88, 1], sineInOut: [0.37, 0, 0.63, 1], quadIn: [0.11, 0, 0.5, 0], quadOut: [0.5, 1, 0.89, 1], quadInOut: [0.45, 0, 0.55, 1],
  cubicIn: [0.32, 0, 0.67, 0], cubicOut: [0.33, 1, 0.68, 1], cubicInOut: [0.65, 0, 0.35, 1], expoIn: [0.7, 0, 0.84, 0], expoOut: [0.16, 1, 0.3, 1], expoInOut: [0.87, 0, 0.13, 1],
  backIn: [0.36, 0, 0.66, -0.56], backOut: [0.34, 1.56, 0.64, 1], backInOut: [0.68, -0.6, 0.32, 1.6],
};
const GROUPS: { label(): string; names: EasingName[] }[] = [
  { label: () => t('Even and gentle', 'สม่ำเสมอและนุ่ม'), names: ['linear', 'sineInOut', 'cubicInOut', 'expoInOut'] },
  { label: () => t('Ends slowly', 'จบช้า'), names: ['easeOut', 'cubicOut', 'expoOut', 'backOut'] },
  { label: () => t('Starts slowly', 'เริ่มช้า'), names: ['easeIn', 'cubicIn', 'expoIn', 'backIn'] },
  { label: () => t('Playful', 'สนุก'), names: ['bounceOut', 'elasticOut', 'backInOut', 'bounceInOut'] },
];
const SHOWN = new Set(GROUPS.flatMap(g => g.names));

export function describeEasing(e: Easing): string {
  if (typeof e === 'string') return easingName(e);
  if (e.type === 'bezier') return t('Own curve', 'เส้นโค้งเอง');
  if (e.type === 'steps') return t('{n} steps', '{n} ขั้น', { n: e.count });
  return t('Spring', 'สปริง');
}

/** The curve as a line in a w x h box with room above and below for overshoot. */
export function curvePath(e: Easing, w: number, h: number, pad: number): string {
  const n = 48, points: string[] = [];
  for (let i = 0; i <= n; i++) points.push(`${((i / n) * w).toFixed(1)} ${(h - pad - ease(e, i / n) * (h - 2 * pad)).toFixed(1)}`);
  return `M${points.join('L')}`;
}
export const Curve = ({ easing, w = 40, h = 26 }: { easing: Easing; w?: number; h?: number }) => {
  const d = useMemo(() => curvePath(easing, w, h, h * 0.2), [easing, w, h]);
  return <svg className="an-curve" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><path d={d} /></svg>;
};

/** How speed changes along the way: named curves, a curve to bend by hand, a spring or steps. */
export function EasingField({ value, onChange, label = t('Speed curve', 'จังหวะ'), extra }: {
  value: Easing | undefined; onChange(e: Easing): void; label?: string; extra?: { label: string; active: boolean; pick(): void };
}) {
  const kind = value === undefined || typeof value === 'string' ? 'named' : value.type;
  const setKind = (next: string) => {
    if (next === kind) return;
    if (next === 'named') onChange('easeOut');
    if (next === 'bezier') onChange({ type: 'bezier', p: (typeof value === 'string' ? HANDLES[value] : undefined) ?? [0.33, 1, 0.68, 1] });
    if (next === 'spring') onChange({ type: 'spring', bounce: 0.45 });
    if (next === 'steps') onChange({ type: 'steps', count: 6 });
  };
  return (
    <Row label={label}>
      <Popover className="an-easing" align="end" trigger={
        <button type="button" className="ui-select an-easing-button" aria-label={label}>
          {extra?.active ? <span className="ui-select-value">{extra.label}</span> : value === undefined ? <span className="ui-select-value">{t('Mixed', 'หลายค่า')}</span> : <><Curve easing={value} /><span className="ui-select-value">{describeEasing(value)}</span></>}
          <ChevronDown size={15} aria-hidden />
        </button>}>
        <Segmented block label={label} value={kind} onChange={setKind} options={[
          { value: 'named', label: t('Presets', 'สำเร็จรูป') }, { value: 'bezier', label: t('Curve', 'เส้นโค้ง') }, { value: 'spring', label: t('Spring', 'สปริง') }, { value: 'steps', label: t('Steps', 'เป็นขั้น') }]} />
        {extra && <button type="button" className={`an-ease-extra${extra.active ? ' is-picked' : ''}`} onClick={extra.pick}>{extra.label}</button>}
        {kind === 'named' && GROUPS.map(g => (
          <div key={g.names[0]}>
            <h4>{g.label()}</h4>
            <div className="an-ease-grid">{g.names.map(n => (
              <button key={n} type="button" className={value === n ? 'is-picked' : ''} aria-pressed={value === n} onClick={() => onChange(n)}><Curve easing={n} w={44} h={30} /><span>{easingName(n)}</span></button>))}
            </div>
          </div>
        ))}
        {typeof value === 'string' && !SHOWN.has(value) && <p className="ui-hint">{t('Now: {name}', 'ตอนนี้: {name}', { name: easingName(value) })}</p>}
        {typeof value === 'object' && value.type === 'bezier' && <CurveEditor p={value.p} onChange={p => onChange({ type: 'bezier', p })} />}
        {typeof value === 'object' && value.type === 'spring' && <div className="ui-stack an-ease-body">
          <BigCurve easing={value} />
          <SliderField label={t('Bounce', 'ความเด้ง')} min={0} max={1} step={0.01} format={{ scale: 100, unit: '%' }} value={value.bounce} onChange={bounce => onChange({ type: 'spring', bounce })} /></div>}
        {typeof value === 'object' && value.type === 'steps' && <div className="ui-stack an-ease-body">
          <BigCurve easing={value} />
          <SliderField label={t('Steps', 'จำนวนขั้น')} min={1} max={30} value={value.count} onChange={count => onChange({ type: 'steps', count: Math.round(count) })} /></div>}
        {value !== undefined && !extra?.active && <Runner easing={value} />}
      </Popover>
    </Row>
  );
}

const W = 248, H = 190, PAD = 46;
const BigCurve = ({ easing }: { easing: Easing }) => (
  <svg className="an-curve-big" viewBox={`0 0 ${W} ${H}`} aria-hidden>
    <path className="an-curve-frame" d={`M0 ${H - PAD}H${W}M0 ${PAD}H${W}`} /><path className="an-curve-line" d={curvePath(easing, W, H, PAD)} />
  </svg>
);

function CurveEditor({ p, onChange }: { p: Bezier; onChange(p: Bezier): void }) {
  const svg = useRef<SVGSVGElement>(null), easing: Easing = { type: 'bezier', p };
  const at = (x: number, y: number) => ({ x: x * W, y: H - PAD - y * (H - 2 * PAD) });
  const round = (v: number) => Math.round(v * 100) / 100, a = at(p[0], p[1]), b = at(p[2], p[3]);
  const put = (i: 0 | 2, x: number, y: number) => { const next: Bezier = [...p]; next[i] = round(Math.min(1, Math.max(0, x))); next[i + 1] = round(Math.min(2.5, Math.max(-1.5, y))); if (!same({ type: 'bezier', p: next }, easing)) onChange(next); };
  const handle = (i: 0 | 2, name: string) => {
    const c = i ? b : a;
    return (
      <circle cx={c.x} cy={c.y} r={8} tabIndex={0} role="slider" aria-label={name} aria-valuetext={`${p[i]}, ${p[i + 1]}`} aria-valuenow={p[i]} className="an-curve-handle"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || !svg.current) return;
          const box = svg.current.getBoundingClientRect(), k = W / box.width;
          put(i, ((e.clientX - box.left) * k) / W, (H - PAD - (e.clientY - box.top) * k) / (H - 2 * PAD));
        }}
        onKeyDown={e => {
          const by = e.shiftKey ? 0.1 : 0.02, d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key];
          if (!d) return;
          e.preventDefault(); e.stopPropagation();
          put(i, p[i] + d[0], p[i + 1] + d[1]);
        }} />
    );
  };
  return (
    <div className="ui-stack an-ease-body">
      <svg ref={svg} className="an-curve-big is-editable" viewBox={`0 0 ${W} ${H}`}>
        <path className="an-curve-frame" d={`M0 ${H - PAD}H${W}M0 ${PAD}H${W}`} />
        <path className="an-curve-arm" d={`M0 ${H - PAD}L${a.x} ${a.y}M${W} ${PAD}L${b.x} ${b.y}`} />
        <path className="an-curve-line" d={curvePath(easing, W, H, PAD)} />
        {handle(0, t('First handle', 'จุดดึงแรก'))}{handle(2, t('Second handle', 'จุดดึงที่สอง'))}
      </svg>
      <div className="an-curve-numbers">{p.map((v, i) => (
        <NumberField key={i} label={`${i % 2 ? 'Y' : 'X'}${i < 2 ? 1 : 2}`} value={v} step={0.01} min={i % 2 ? -1.5 : 0} max={i % 2 ? 2.5 : 1} onChange={n => { const next: Bezier = [...p]; next[i] = n; onChange(next); }} />))}
      </div>
    </div>
  );
}

/** A dot that runs once with the curve, whenever it changes. */
function Runner({ easing }: { easing: Easing }) {
  const dot = useRef<HTMLSpanElement>(null), [turn, setTurn] = useState(0), key = JSON.stringify(easing);
  useEffect(() => {
    let frame = 0;
    const from = performance.now(), e = JSON.parse(key) as Easing;
    const tick = (now: number) => {
      const at = Math.min(1, Math.max(0, (now - from - 120) / 1000));
      if (dot.current) dot.current.style.left = `${10 + ease(e, at) * 80}%`;
      if (at < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, turn]);
  return <button type="button" className="an-runner" aria-label={t('Play the curve', 'ลองเล่นจังหวะ')} onClick={() => setTurn(turn + 1)}><span ref={dot} /></button>;
}
