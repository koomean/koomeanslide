import { isMac, SHORTCUTS, type Shortcut } from '../../canvas/shortcutList';
import { Dialog, t, tl } from '../../../ui';
import './dialogs.css';

/** Every key the editor knows, by group. */
export default function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const groups = new Map<string, Shortcut[]>();
  for (const s of SHORTCUTS) groups.set(s.group.en, [...(groups.get(s.group.en) ?? []), s]);
  return (
    <Dialog open onClose={onClose} width={720} title={t('Keyboard shortcuts', 'คีย์ลัด')}>
      <div className="ed-keys">
        {[...groups.values()].map(list => (
          <section key={list[0].group.en}>
            <h3>{tl(list[0].group)}</h3>
            <dl>{list.map(s => <div key={s.keys + s.label.en}><dt>{tl(s.label)}</dt><dd><kbd>{isMac ? s.mac : s.keys}</kbd></dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
