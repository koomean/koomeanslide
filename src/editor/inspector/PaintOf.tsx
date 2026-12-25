import type { Paint } from '../../model/types';
import { PaintField, t } from '../../ui';
import { pictureFill, withPicture } from '../panels/pictures';
import { common, isMixed } from './common';

/** Paint of one or several things. When they differ the button says so, and the panel starts from the first one. */
export function PaintOf<T>({ items, read, label, onChange, allowNone, pictures }: { items: T[]; read(item: T): Paint | undefined; label: string; onChange(p: Paint): void; allowNone?: boolean; pictures?: boolean }) {
  const mixed = isMixed(items, read);
  return (
    <span className={mixed ? 'in-paint is-mixed' : 'in-paint'}>
      <PaintField label={mixed ? `${label} (${t('mixed', 'หลายแบบ')})` : label} value={common(items, read) ?? read(items[0])} onChange={onChange} allowNone={allowNone}
        onPickImage={pictures ? () => { void withPicture(meta => onChange(pictureFill(meta.id))); } : undefined} />
    </span>
  );
}
