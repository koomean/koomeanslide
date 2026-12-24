import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { t } from './i18n';

export interface ToastOptions { tone?: 'info' | 'success' | 'error'; action?: { label: string; onClick(): void }; duration?: number }
interface Item extends ToastOptions { id: number; text: string }
let items: Item[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(cb => cb());

export function dismissToast(id: number): void { items = items.filter(i => i.id !== id); emit(); }

/** Errors stay until closed, because they usually need reading. */
export function toast(text: string, options: ToastOptions = {}): number {
  const id = next++;
  items = [...items.slice(-2), { id, text, ...options }];
  emit();
  const duration = options.duration ?? (options.tone === 'error' ? 0 : options.action ? 7000 : 3500);
  if (duration) setTimeout(() => dismissToast(id), duration);
  return id;
}

/** Mounted once in App. */
export function ToastHost() {
  const list = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => items);
  return (
    <div className="ui-toasts" role="region" aria-label={t('Messages', 'ข้อความ')}>
      {list.map(i => (
        <div key={i.id} className={`ui-toast ui-motion is-${i.tone ?? 'info'}`} role={i.tone === 'error' ? 'alert' : 'status'}>
          {i.tone === 'error' ? <CircleAlert size={18} aria-hidden /> : i.tone === 'success' ? <CircleCheck size={18} aria-hidden /> : null}
          <span>{i.text}</span>
          {i.action && <button type="button" className="ui-toast-action" onClick={() => { i.action!.onClick(); dismissToast(i.id); }}>{i.action.label}</button>}
          <button type="button" className="ui-toast-close" aria-label={t('Close', 'ปิด')} onClick={() => dismissToast(i.id)}><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}
