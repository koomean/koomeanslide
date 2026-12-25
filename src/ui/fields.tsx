import { Select as RSelect, Slider as RSlider } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t } from './i18n';

const clamp = (v: number, min = -Infinity, max = Infinity) => Math.min(max, Math.max(min, v));
const round = (v: number, step: number) => {
  const digits = Math.max(0, -Math.floor(Math.log10(step)));
  return +(Math.round(v / step) * step).toFixed(digits + 1);
};

/** A labelled row in the inspector. */
export function Row({ label, children, htmlFor, stack }: { label: string; children: ReactNode; htmlFor?: string; stack?: boolean }) {
  return <div className={`ui-row${stack ? ' is-stack' : ''}`}><label htmlFor={htmlFor}>{label}</label><div className="ui-row-control">{children}</div></div>;
}

/** Sections that were folded or unfolded by hand, by title. They stay so when another element is selected. */
const folds = new Map<string, boolean>();

export function Section({ title, children, actions, collapsible, defaultOpen = true }: { title: string; children: ReactNode; actions?: ReactNode; collapsible?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(() => (collapsible && folds.get(title)) ?? defaultOpen);
  const id = useId();
  return (
    <section className="ui-section">
      <header>
        {collapsible
          ? <h3><button type="button" className="ui-section-toggle" aria-expanded={open} aria-controls={id} onClick={() => { folds.set(title, !open); setOpen(!open); }}>{title}<ChevronDown size={15} aria-hidden /></button></h3>
          : <h3>{title}</h3>}
        {actions}
      </header>
      {open && <div id={id} className="ui-section-body">{children}</div>}
    </section>
  );
}

export interface NumberFieldProps {
  /** undefined shows a dash, for mixed selections */
  value: number | undefined;
  onChange(value: number): void;
  label: string;
  min?: number; max?: number; step?: number; unit?: string;
  /** short visible text inside the field, such as X or W; drag it sideways to change the value */
  prefix?: ReactNode;
  disabled?: boolean;
}
/** Type a value or simple sum (12+4), use arrow keys (Shift for ten steps), or drag the prefix. */
export function NumberField({ value, onChange, label, min, max, step = 1, unit, prefix, disabled }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const shown = draft ?? (value === undefined || Number.isNaN(value) ? '' : String(round(value, step)));
  const commit = (raw: string) => {
    setDraft(null);
    const v = evaluateSum(raw);
    if (v !== null) onChange(clamp(v, min, max));
  };
  const nudge = (dir: number, big: boolean) => onChange(clamp(round((value ?? 0) + dir * step * (big ? 10 : 1), step), min, max));
  return (
    <div className={`ui-number${disabled ? ' is-disabled' : ''}`}>
      {prefix !== undefined && (
        <span className="ui-number-prefix" aria-hidden
          onPointerDown={e => { if (disabled || value === undefined) return; drag.current = { x: e.clientX, start: value }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (drag.current) onChange(clamp(round(drag.current.start + (e.clientX - drag.current.x) * step, step), min, max)); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>{prefix}</span>
      )}
      <input aria-label={label} inputMode="decimal" disabled={disabled} value={shown} placeholder={value === undefined ? '–' : ''}
        onFocus={e => { setDraft(shown); e.currentTarget.select(); }}
        onChange={e => setDraft(e.target.value)}
        onBlur={e => { if (draft !== null && draft !== String(round(value ?? NaN, step))) commit(e.target.value); else setDraft(null); }}
        onKeyDown={e => {
          if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.blur(); }
          else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); }
          e.stopPropagation();
        }} />
      {unit && <span className="ui-number-unit" aria-hidden>{unit}</span>}
    </div>
  );
}

/** Plain arithmetic only: numbers and + - * /, left to right with the usual precedence. */
function evaluateSum(raw: string): number | null {
  const s = raw.replace(/,/g, '.').replace(/\s+/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([-+*/][-+]?(\d+\.?\d*|\.\d+))*$/.test(s)) return null;
  const tokens = s.match(/(?:^[-+]|(?<=[-+*/])[-+])?(?:\d+\.?\d*|\.\d+)|[-+*/]/g)!;
  const out: number[] = [parseFloat(tokens[0])];
  const signs: string[] = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const n = parseFloat(tokens[i + 1]);
    if (tokens[i] === '*') out.push(out.pop()! * n);
    else if (tokens[i] === '/') out.push(out.pop()! / n);
    else { signs.push(tokens[i]); out.push(n); }
  }
  const total = out.slice(1).reduce((sum, n, i) => (signs[i] === '+' ? sum + n : sum - n), out[0]);
  return Number.isFinite(total) ? total : null;
}

export function SliderField({ label, value, onChange, min, max, step = 1, unit, format, disabled }: {
  label: string; value: number | undefined; onChange(v: number): void; min: number; max: number; step?: number; unit?: string;
  /** shows a scaled value, for example 0..1 as percent: { scale: 100, unit: '%' } */
  format?: { scale: number; unit: string }; disabled?: boolean;
}) {
  const scale = format?.scale ?? 1;
  return (
    <div className="ui-slider-field" onKeyDown={e => e.stopPropagation()}>
      <span className="ui-slider-label">{label}</span>
      <RSlider.Root className="ui-slider" min={min} max={max} step={step} value={[clamp(value ?? min, min, max)]} disabled={disabled} onValueChange={([v]) => onChange(v)}>
        <RSlider.Track className="ui-slider-track"><RSlider.Range className="ui-slider-range" /></RSlider.Track>
        <RSlider.Thumb className="ui-slider-thumb" aria-label={label} />
      </RSlider.Root>
      <NumberField label={label} value={value === undefined ? undefined : value * scale} min={min * scale} max={max * scale} step={step * scale}
        unit={format?.unit ?? unit} disabled={disabled} onChange={v => onChange(v / scale)} />
    </div>
  );
}

export interface SelectOption<T extends string> { value: T; label: string; style?: React.CSSProperties; group?: string }
export function Select<T extends string>({ value, options, onChange, label, id, disabled }: {
  value: T | undefined; options: SelectOption<T>[]; onChange(v: T): void; label: string; id?: string; disabled?: boolean;
}) {
  const groups = [...new Set(options.map(o => o.group))];
  return (
    <RSelect.Root value={value ?? ''} onValueChange={v => { if (v) onChange(v as T); }} disabled={disabled}>
      <RSelect.Trigger id={id} className="ui-select" aria-label={label}>
        <span className="ui-select-value"><RSelect.Value placeholder={t('Mixed', 'หลายค่า')} /></span>
        <RSelect.Icon><ChevronDown size={15} /></RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content className="ui-menu ui-select-menu" position="popper" sideOffset={4} collisionPadding={8}>
          <RSelect.Viewport>
            {groups.map((g, i) => (
              <RSelect.Group key={g ?? i}>
                {g && <RSelect.Label className="ui-menu-label">{g}</RSelect.Label>}
                {options.filter(o => o.group === g).map(o => (
                  <RSelect.Item key={o.value} value={o.value} className="ui-menu-item">
                    <span className="ui-menu-icon"><RSelect.ItemIndicator><Check size={15} /></RSelect.ItemIndicator></span>
                    <RSelect.ItemText><span style={o.style}>{o.label}</span></RSelect.ItemText>
                  </RSelect.Item>
                ))}
              </RSelect.Group>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

/** Commits on blur or Enter, so typing makes one undo step. */
export function TextField({ value, onCommit, label, placeholder, maxLength = 200, className, autoFocus }: {
  value: string; onCommit(v: string): void; label: string; placeholder?: string; maxLength?: number; className?: string; autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const skip = useRef(false);
  useEffect(() => setDraft(value), [value]);
  return (
    <input className={`ui-text ${className ?? ''}`} aria-label={label} placeholder={placeholder} maxLength={maxLength} value={draft} autoFocus={autoFocus}
      onChange={e => setDraft(e.target.value)}
      onBlur={() => { if (!skip.current && draft !== value) onCommit(draft.trim()); skip.current = false; }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        if (e.key === 'Escape') { skip.current = true; setDraft(value); e.currentTarget.blur(); }
      }} />
  );
}
