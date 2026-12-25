import { GalleryVerticalEnd } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../ui';
import { coverRight, Stage } from '../canvas';
import { Inspector } from '../inspector/Inspector';
import { useEditor } from '../store';
import { BottomDock } from './BottomDock';
import { InsertPanel, insertTabs } from './insert/InsertPanel';
import { SlideRail } from './rail/SlideRail';
import { Splitter } from './Splitter';
import { TopBar } from './topbar/TopBar';
import { fitSides, openInsert, PANEL_LIMITS, toggleInsert, useLayout, useUi } from './uiStore';

const STRIP = 76, INSERT = 296, WIDE = 1500, ROOMY = 900, THUMB_MARGIN = 46;

/** Tools on the left, slide in the middle, inspector on the right. A tablet shows one panel at a time, and a narrow one shows it over the canvas. */
export function DesktopLayout({ compact }: { compact: boolean }) {
  const { w, h } = useWindowSize();
  const insert = useEditor(s => s.insertPanel), layout = useLayout(), overlay = useUi(s => s.overlay);
  const over = compact && w < ROOMY, wide = w >= WIDE, showRail = layout.rail && (over || wide || !insert);
  const inspectorOpen = compact ? overlay : layout.inspector;
  const sides = fitSides(w, STRIP + (insert && !over ? INSERT : 0), !showRail ? 0 : compact ? PANEL_LIMITS.railW.min : layout.railW, over || !inspectorOpen ? 0 : layout.inspectorW);
  const railW = sides.left, cover = over && inspectorOpen ? Math.min(320, w * 0.6) : 0;
  useLayoutEffect(() => (cover ? coverRight(cover) : undefined), [cover]);
  // Two panels would leave a tablet's slide no room, so the one opened last stays.
  useEffect(() => { if (compact && insert) useUi.setState({ overlay: false }); }, [compact, insert]);
  useEffect(() => { if (compact && overlay && useEditor.getState().insertPanel) openInsert(null); }, [overlay]);
  return (
    <div className={`ed-root${over ? ' is-over' : ''}`}>
      <TopBar compact={compact} />
      <div className="ed-main">
        <ToolStrip railOpen={showRail && !(over && insert)} />
        {insert && <div className="ed-insert-slot" style={{ width: INSERT }}><InsertPanel panel={insert} /></div>}
        {showRail && <div className="ed-rail-slot" style={{ width: railW }}>
          <SlideRail thumbW={railW - THUMB_MARGIN} />
          {!compact && <Splitter size="railW" side="left" shown={railW} label={t('Width of the slide list', 'ความกว้างของรายการสไลด์')} />}
        </div>}
        <div className="ed-center">
          <main className="ed-canvas" aria-label={t('Slide', 'สไลด์')}><Stage /></main>
          <BottomDock room={Math.max(132, Math.round((h - 90) * 0.62))} />
        </div>
        {inspectorOpen && <aside className="ed-inspector-slot" style={{ width: cover || sides.right }} aria-label={t('Design and animation', 'ออกแบบและเคลื่อนไหว')}>
          {!compact && <Splitter size="inspectorW" side="right" shown={sides.right} label={t('Width of the inspector', 'ความกว้างของแผงออกแบบ')} />}
          <Inspector onClose={() => (compact ? useUi.setState({ overlay: false }) : useLayout.setState({ inspector: false }))} />
        </aside>}
      </div>
    </div>
  );
}

function ToolStrip({ railOpen }: { railOpen: boolean }) {
  const open = useEditor(s => s.insertPanel);
  return (
    <nav className="ed-strip" aria-label={t('Slides and things to add', 'สไลด์และสิ่งที่เพิ่มได้')}>
      <button type="button" aria-pressed={railOpen} onClick={() => {
        // When a panel covers the list, the first press brings the list back instead of hiding it.
        useLayout.setState({ rail: !railOpen });
        if (!railOpen && open && window.innerWidth < WIDE) openInsert(null);
      }}><GalleryVerticalEnd size={20} strokeWidth={1.7} aria-hidden /><span>{t('Slides', 'สไลด์')}</span></button>
      <hr />
      {insertTabs().map(tab => (
        <button key={tab.id} type="button" aria-pressed={open === tab.id} onClick={() => toggleInsert(tab.id)}><tab.icon size={20} strokeWidth={1.7} aria-hidden /><span>{tab.label}</span></button>
      ))}
    </nav>
  );
}

function useWindowSize(): { w: number; h: number } {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight })), frame = useRef(0);
  useEffect(() => {
    const read = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => setSize({ w: window.innerWidth, h: window.innerHeight })); };
    window.addEventListener('resize', read);
    return () => { window.removeEventListener('resize', read); cancelAnimationFrame(frame.current); };
  }, []);
  return size;
}
