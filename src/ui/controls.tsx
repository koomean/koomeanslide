import { ToggleGroup, Tooltip as RTooltip, Switch as RSwitch } from 'radix-ui';
import { forwardRef, type ButtonHTMLAttributes, type ComponentType, type ReactNode } from 'react';

export type IconType = ComponentType<{ size?: number | string; strokeWidth?: number | string; className?: string; 'aria-hidden'?: boolean }>;
const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 's' | 'm' | 'l';
  icon?: IconType;
  block?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'm', icon: Icon, block, className, children, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} className={cx('ui-btn', `ui-btn-${variant}`, `ui-btn-${size}`, block && 'ui-btn-block', className)} {...rest}>
      {Icon && <Icon size={size === 's' ? 15 : 17} strokeWidth={1.9} aria-hidden />}
      {children}
    </button>
  );
});

/** Wrap the app once in TooltipProvider. Tooltips stay out of the way on touch, where Radix does not open them. */
export const TooltipProvider = ({ children }: { children: ReactNode }) =>
  <RTooltip.Provider delayDuration={450} skipDelayDuration={200}>{children}</RTooltip.Provider>;

export function Tooltip({ label, shortcut, side = 'bottom', children }: { label: string; shortcut?: string; side?: 'top' | 'bottom' | 'left' | 'right'; children: ReactNode }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content className="ui-tooltip" side={side} sideOffset={6} collisionPadding={8}>
          {label}{shortcut && <kbd>{shortcut}</kbd>}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  icon: IconType;
  label: string;
  shortcut?: string;
  active?: boolean;
  size?: 's' | 'm' | 'l';
  side?: 'top' | 'bottom' | 'left' | 'right';
  tone?: 'default' | 'danger' | 'primary';
}
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, shortcut, active, size = 'm', side, tone = 'default', className, type = 'button', ...rest }, ref) {
  return (
    <Tooltip label={label} shortcut={shortcut} side={side}>
      <button ref={ref} type={type} aria-label={label} aria-pressed={active === undefined ? undefined : active}
        className={cx('ui-icon-btn', `ui-icon-btn-${size}`, active && 'is-active', tone !== 'default' && `ui-icon-btn-${tone}`, className)} {...rest}>
        <Icon size={size === 's' ? 15 : size === 'l' ? 22 : 18} strokeWidth={1.8} aria-hidden />
      </button>
    </Tooltip>
  );
});

export interface SegmentOption<T extends string> { value: T; label: string; icon?: IconType }
/** One choice out of a few. With icons the label becomes the accessible name and tooltip. */
export function Segmented<T extends string>({ value, options, onChange, label, block }: {
  value: T | undefined; options: SegmentOption<T>[]; onChange(value: T): void; label: string; block?: boolean;
}) {
  return (
    <ToggleGroup.Root type="single" className={cx('ui-segmented', block && 'ui-segmented-block')} aria-label={label}
      value={value ?? ''} onValueChange={v => { if (v) onChange(v as T); }}>
      {options.map(({ value: v, label: l, icon: Icon }) => Icon
        ? <Tooltip key={v} label={l}><ToggleGroup.Item value={v} aria-label={l} className="ui-segment is-icon"><Icon size={17} strokeWidth={1.8} aria-hidden /></ToggleGroup.Item></Tooltip>
        : <ToggleGroup.Item key={v} value={v} className="ui-segment">{l}</ToggleGroup.Item>)}
    </ToggleGroup.Root>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange(v: boolean): void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={cx('ui-switch-row', disabled && 'is-disabled')}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <RSwitch.Root className="ui-switch" checked={checked} onCheckedChange={onChange} disabled={disabled}><RSwitch.Thumb className="ui-switch-thumb" /></RSwitch.Root>
    </label>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <span className="ui-spinner" role="status">{label && <span>{label}</span>}</span>;
}

export function EmptyState({ icon: Icon, title, children, action }: { icon?: IconType; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="ui-empty">
      {Icon && <Icon size={26} strokeWidth={1.5} aria-hidden />}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
