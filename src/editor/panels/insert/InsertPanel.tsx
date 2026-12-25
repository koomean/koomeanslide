import { Image, LayoutTemplate, PaintBucket, Palette, Shapes, Type, X } from 'lucide-react';
import { t, type IconType } from '../../../ui';
import { IconButton } from '../../../ui';
import type { InsertPanel as PanelName } from '../../store';
import { openInsert } from '../uiStore';
import { BackgroundPanel } from './BackgroundPanel';
import { ElementsPanel } from './ElementsPanel';
import { PicturesPanel } from './PicturesPanel';
import { TemplatesPanel } from './TemplatesPanel';
import { TextPanel } from './TextPanel';
import { ThemePanel } from './ThemePanel';
import './insert.css';

export const insertTabs = (): { id: PanelName; label: string; icon: IconType }[] => [
  { id: 'elements', label: t('Elements', 'องค์ประกอบ'), icon: Shapes },
  { id: 'text', label: t('Text', 'ข้อความ'), icon: Type },
  { id: 'pictures', label: t('Pictures', 'รูปภาพ'), icon: Image },
  { id: 'templates', label: t('Templates', 'เทมเพลต'), icon: LayoutTemplate },
  { id: 'background', label: t('Background', 'พื้นหลัง'), icon: PaintBucket },
  { id: 'theme', label: t('Theme', 'ธีม'), icon: Palette },
];

/** What a panel holds, without a frame. onDone runs after something was added, so phones can uncover the slide. */
export function InsertContent({ panel, onDone }: { panel: PanelName; onDone(): void }) {
  return (
    <div className="ip-body">
      {panel === 'elements' && <ElementsPanel onDone={onDone} />}
      {panel === 'text' && <TextPanel onDone={onDone} />}
      {panel === 'pictures' && <PicturesPanel onDone={onDone} />}
      {panel === 'templates' && <TemplatesPanel onDone={onDone} />}
      {panel === 'background' && <BackgroundPanel />}
      {panel === 'theme' && <ThemePanel />}
    </div>
  );
}

const stay = () => undefined;

export function InsertPanel({ panel }: { panel: PanelName }) {
  const label = insertTabs().find(x => x.id === panel)?.label ?? '';
  return (
    <section className="ed-insert" aria-label={label} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); openInsert(null); } }}>
      <header><h2>{label}</h2><IconButton icon={X} label={t('Close', 'ปิด')} onClick={() => openInsert(null)} /></header>
      <div className="ed-insert-scroll"><InsertContent key={panel} panel={panel} onDone={stay} /></div>
    </section>
  );
}
