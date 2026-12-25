import { ChevronDown, ChevronUp } from 'lucide-react';
import { IconButton, t } from '../../ui';
import { TimelinePanel } from '../animate';
import { setPanel, useEditor } from '../store';
import { NotesPanel } from './NotesPanel';
import { Splitter } from './Splitter';
import { useLayout } from './uiStore';

type Tab = 'timeline' | 'notes';

/** Timeline or notes under the canvas. Its tabs stay in view, so closed panels are one click away. */
export function BottomDock({ room }: { /** the most height it may take */ room: number }) {
  const tab = useEditor(s => s.bottom), saved = useLayout(s => s.bottomH), height = Math.min(saved, room);
  const at = useEditor(s => (s.deck?.slides.findIndex(x => x.id === s.slideId) ?? 0) + 1), count = useEditor(s => s.deck?.slides.length ?? 0);
  const button = (id: Tab, label: string) => <button type="button" aria-expanded={tab === id} onClick={() => setPanel({ bottom: tab === id ? null : id })}>{label}</button>;
  return (
    <section className="ed-dock" aria-label={t('Timeline and notes', 'ไทม์ไลน์และโน้ต')} style={tab ? { height } : undefined}>
      {tab && <Splitter size="bottomH" side="below" shown={height} label={t('Height of the bottom panel', 'ความสูงของแผงด้านล่าง')} />}
      <div className="ed-dock-head">
        {button('timeline', t('Timeline', 'ไทม์ไลน์'))}
        {button('notes', t('Notes', 'โน้ต'))}
        <span className="ed-dock-count">{t('Slide {n} of {all}', 'สไลด์ {n} จาก {all}', { n: at, all: count })}</span>
        <IconButton icon={tab ? ChevronDown : ChevronUp} size="s" label={tab ? t('Close the bottom panel', 'ปิดแผงด้านล่าง') : t('Open the timeline', 'เปิดไทม์ไลน์')} side="top" onClick={() => setPanel({ bottom: tab ? null : 'timeline' })} />
      </div>
      {tab && <div className="ed-dock-body">{tab === 'timeline' ? <TimelinePanel /> : <NotesPanel autoFocus />}</div>}
    </section>
  );
}
