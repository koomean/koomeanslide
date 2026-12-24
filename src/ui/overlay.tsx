import { ContextMenu as RContext, Dialog as RDialog, DropdownMenu as RMenu, Popover as RPopover } from 'radix-ui';
import { Check, ChevronRight, X } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Button, type IconType } from './controls';
import { t } from './i18n';

/* ------------------------------------------------------------------ menu */

export type MenuItem =
  | { type?: 'item'; label: string; icon?: IconType; shortcut?: string; danger?: boolean; disabled?: boolean; checked?: boolean; onSelect(): void }
  | { type: 'separator' }
  | { type: 'label'; label: string }
  | { type: 'sub'; label: string; icon?: IconType; disabled?: boolean; items: MenuItem[] };

/** Same item list for dropdown and context menus. */
function renderItems(items: MenuItem[], M: typeof RMenu | typeof RContext): ReactNode {
  return items.map((item, i) => {
    if (item.type === 'separator') return <M.Separator key={i} className="ui-menu-sep" />;
    if (item.type === 'label') return <M.Label key={i} className="ui-menu-label">{item.label}</M.Label>;
    const Icon = item.icon;
    if (item.type === 'sub') {
      return (
        <M.Sub key={i}>
          <M.SubTrigger className="ui-menu-item" disabled={item.disabled}>
            <span className="ui-menu-icon">{Icon && <Icon size={16} strokeWidth={1.8} />}</span>{item.label}<ChevronRight size={15} className="ui-menu-chevron" />
          </M.SubTrigger>
          <M.Portal><M.SubContent className="ui-menu ui-motion" collisionPadding={8} sideOffset={4}>{renderItems(item.items, M)}</M.SubContent></M.Portal>
        </M.Sub>
      );
    }
    return (
      <M.Item key={i} className={`ui-menu-item${item.danger ? ' is-danger' : ''}`} disabled={item.disabled} onSelect={item.onSelect}>
        <span className="ui-menu-icon">{item.checked ? <Check size={16} /> : Icon && <Icon size={16} strokeWidth={1.8} />}</span>
        {item.label}{item.shortcut && <kbd>{item.shortcut}</kbd>}
      </M.Item>
    );
  });
}

export function Menu({ trigger, items, align = 'start', side = 'bottom' }: { trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <RMenu.Root modal={false}>
      <RMenu.Trigger asChild>{trigger}</RMenu.Trigger>
      <RMenu.Portal><RMenu.Content className="ui-menu ui-motion" align={align} side={side} sideOffset={6} collisionPadding={8}>{renderItems(items, RMenu)}</RMenu.Content></RMenu.Portal>
    </RMenu.Root>
  );
}

/** Right click, or press and hold on touch. items is a function so it can read the state at the moment of opening. */
export function ContextMenu({ children, items, onOpen }: { children: ReactNode; items: MenuItem[]; onOpen?(): void }) {
  return (
    <RContext.Root modal={false} onOpenChange={open => { if (open) onOpen?.(); }}>
      <RContext.Trigger asChild>{children}</RContext.Trigger>
      <RContext.Portal><RContext.Content className="ui-menu ui-motion" collisionPadding={8}>{renderItems(items, RContext)}</RContext.Content></RContext.Portal>
    </RContext.Root>
  );
}

/* --------------------------------------------------------------- popover */

export function Popover({ trigger, children, open, onOpenChange, align = 'start', side = 'bottom', className }: {
  trigger: ReactNode; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void;
  align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom' | 'left' | 'right'; className?: string;
}) {
  return (
    <RPopover.Root open={open} onOpenChange={onOpenChange}>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content className={`ui-popover ui-motion ${className ?? ''}`} align={align} side={side} sideOffset={8} collisionPadding={10}>{children}</RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

/* ---------------------------------------------------------------- dialog */

/** Centred on large screens, a bottom sheet on phones. */
export function Dialog({ open, onClose, title, description, children, footer, width = 480 }: {
  open: boolean; onClose(): void; title: string; description?: string; children?: ReactNode; footer?: ReactNode; width?: number;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <RDialog.Portal>
        <RDialog.Overlay className="ui-overlay ui-motion" />
        <RDialog.Content className="ui-dialog ui-motion" style={{ '--dialog-w': `${width}px` } as React.CSSProperties} {...(description ? {} : { 'aria-describedby': undefined })}>
          <header className="ui-dialog-head">
            <RDialog.Title>{title}</RDialog.Title>
            <RDialog.Close className="ui-icon-btn ui-icon-btn-m" aria-label={t('Close', 'ปิด')}><X size={18} /></RDialog.Close>
          </header>
          {description && <RDialog.Description className="ui-dialog-desc">{description}</RDialog.Description>}
          <div className="ui-dialog-body">{children}</div>
          {footer && <footer className="ui-dialog-foot">{footer}</footer>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Non-blocking bottom panel for phones: the slide above stays usable. */
export function Sheet({ open, onClose, title, children, tall }: { open: boolean; onClose(): void; title: string; children: ReactNode; tall?: boolean }) {
  if (!open) return null;
  return (
    <section className={`ui-sheet ui-motion${tall ? ' is-tall' : ''}`} aria-label={title}>
      <header className="ui-sheet-head">
        <h2>{title}</h2>
        <button type="button" className="ui-icon-btn ui-icon-btn-m" aria-label={t('Close', 'ปิด')} onClick={onClose}><X size={18} /></button>
      </header>
      <div className="ui-sheet-body">{children}</div>
    </section>
  );
}

/* --------------------------------------------------------------- confirm */

interface Ask { title: string; body: string; action: string; danger?: boolean; resolve(ok: boolean): void }
let ask: Ask | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(cb => cb());

export function confirm(options: Omit<Ask, 'resolve'>): Promise<boolean> {
  return new Promise(resolve => {
    ask?.resolve(false);
    ask = { ...options, resolve };
    emit();
  });
}
const finish = (ok: boolean) => { ask?.resolve(ok); ask = null; emit(); };

/** Mounted once in App. */
export function ConfirmHost() {
  const current = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => ask);
  return (
    <Dialog open={!!current} onClose={() => finish(false)} title={current?.title ?? ''} description={current?.body} width={420}
      footer={<>
        <Button onClick={() => finish(false)}>{t('Cancel', 'ยกเลิก')}</Button>
        <Button variant={current?.danger ? 'danger' : 'primary'} onClick={() => finish(true)} autoFocus>{current?.action}</Button>
      </>} />
  );
}
