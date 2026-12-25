import { Check, Ellipsis, FileDown, House, Play, Share2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useLocation } from 'wouter';
import { IconButton, Menu, t, useAppearance, useMedia } from '../../../ui';
import { Stage } from '../../canvas';
import { useSelected } from '../../inspector/useSelected';
import { select, setTool, useEditor } from '../../store';
import { SlideRail } from '../rail/SlideRail';
import { fileItems } from '../topbar/fileMenu';
import { presentItems, startPresenting } from '../topbar/PresentButton';
import { SaveStatus } from '../topbar/SaveStatus';
import { TitleField } from '../topbar/TitleField';
import { UndoRedo } from '../topbar/TopBar';
import { openDialog, openSheet, useUi } from '../uiStore';
import { elementActions, slideActions } from './phoneActions';
import { PhoneSheet, sheetFits } from './PhoneSheet';
import './phone.css';

export function PhoneLayout() {
  const elements = useSelected(), sheet = useUi(s => s.sheet), insert = useEditor(s => s.insertPanel), editing = useEditor(s => s.editingId !== null);
  const sideways = useMedia('(orientation: landscape) and (max-height: 480px)');
  const open = !!insert || (!!sheet && sheetFits(sheet, elements));
  // A sheet for something that is no longer selected must not come back with the next selection.
  useEffect(() => { if (sheet && !sheetFits(sheet, elements)) openSheet(null); }, [sheet, elements]);
  useKeyboardRoom();
  return (
    <div className={`ed-root ed-phone${open ? ' has-sheet' : ''}${sideways ? ' is-sideways' : ''}${editing ? ' is-editing' : ''}`}>
      <PhoneTop />
      <main className="ed-canvas" aria-label={t('Slide', 'สไลด์')}><Stage /></main>
      {!editing && <div className="ph-strip"><SlideRail across={!sideways} thumbW={sideways ? 84 : 92} /></div>}
      <PhoneBar />
      <PhoneSheet />
    </div>
  );
}

function PhoneTop() {
  const [, go] = useLocation(), appearance = useAppearance(), problem = useEditor(s => s.saveState === 'error' || s.saveState === 'full');
  return (
    <header className="ph-top">
      <IconButton icon={House} label={t('All decks', 'งานทั้งหมด')} onClick={() => go('/')} />
      {problem ? <SaveStatus /> : <TitleField />}
      <span className="ph-space" />
      <UndoRedo />
      <Menu align="end" trigger={<IconButton icon={Ellipsis} label={t('More', 'เพิ่มเติม')} />} items={[
        { label: t('Share…', 'แชร์…'), icon: Share2, onSelect: () => openDialog('share') },
        { label: t('Export pictures or PDF…', 'ส่งออกเป็นรูปหรือ PDF…'), icon: FileDown, onSelect: () => openDialog('export') },
        ...presentItems().slice(1), { type: 'separator' },
        ...fileItems(id => go(`/edit/${id}`), appearance, false).filter(i => !('icon' in i && i.icon === FileDown)),
      ]} />
      <IconButton icon={Play} className="ph-play" label={t('Present', 'นำเสนอ')} onClick={() => startPresenting('here', false)} />
    </header>
  );
}

/** The slide's tools, or the tools for what is selected. */
function PhoneBar() {
  const elements = useSelected(), tool = useEditor(s => s.tool), editing = useEditor(s => s.editingId !== null);
  const key = elements.map(e => `${e.id}${e.type}${'text' in e && e.text ? 1 : 0}`).join();
  const drawing = tool.id !== 'select' && tool.id !== 'hand';
  // Only what decides the buttons matters here, not every step of a drag.
  const actions = useMemo(() => (elements.length ? elementActions(elements) : slideActions()), [key]);
  if (drawing) {
    return (
      <div className="ph-bar is-tool"><p>{toolHint(tool.id)}</p><button type="button" className="ph-done" onClick={() => setTool({ id: 'select' })}><Check size={20} aria-hidden />{t('Done', 'เสร็จ')}</button></div>
    );
  }
  const shown = editing ? actions.filter(a => ['font', 'text', 'fill', 'textEffects', 'spacing'].includes(a.id)) : actions;
  return (
    <div className="ph-bar">
      {elements.length > 0 && <button type="button" className="ph-done" onClick={() => { openSheet(null); select([], null); }}><Check size={20} aria-hidden />{t('Done', 'เสร็จ')}</button>}
      <div className="ph-actions" key={elements.length ? 'some' : 'none'} role="toolbar" aria-label={elements.length ? t('Selection', 'สิ่งที่เลือก') : t('Add and change', 'เพิ่มและปรับ')}>
        {shown.map(a => <button key={a.id} type="button" className={a.danger ? 'is-danger' : undefined} onClick={a.run}><a.icon size={21} strokeWidth={1.7} aria-hidden /><span>{a.label}</span></button>)}
      </div>
    </div>
  );
}

function toolHint(id: string): string {
  switch (id) {
    case 'draw': return t('Draw with your finger or a pen', 'วาดด้วยนิ้วหรือปากกา');
    case 'pen': return t('Tap for corners, drag for curves', 'แตะเพื่อทำมุม ลากเพื่อทำเส้นโค้ง');
    case 'nodes': return t('Drag the points to reshape', 'ลากจุดเพื่อเปลี่ยนรูปทรง');
    case 'crop': return t('Drag the picture or its edges', 'ลากรูปหรือขอบเพื่อครอบตัด');
    case 'motion': return t('Tap to add points, drag to bend', 'แตะเพื่อเพิ่มจุด ลากเพื่อดัดโค้ง');
    default: return t('Tap or drag on the slide', 'แตะหรือลากบนสไลด์');
  }
}

/**
 * Phones that lay the keyboard over the page (iOS) report the free part here, so the bars stay above it. They also push
 * the page up to show the caret. The editor already fits into the free part, so that would only hide its top; it can be
 * taken back once the keyboard has stopped moving, not before.
 */
function useKeyboardRoom(): void {
  useEffect(() => {
    const view = window.visualViewport, root = document.documentElement;
    if (!view) return;
    let timer = 0;
    const read = () => {
      const covered = view.scale > 1.01 ? 0 : Math.max(0, root.clientHeight - view.height);
      root.style.setProperty('--ed-keyboard', `${covered > 60 ? Math.round(covered) : 0}px`);
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (view.scale <= 1.01 && (window.scrollY > 0 || view.offsetTop > 0)) window.scrollTo(0, 0); }, 120);
    };
    read();
    view.addEventListener('resize', read); view.addEventListener('scroll', read); window.addEventListener('scroll', read);
    return () => { clearTimeout(timer); window.removeEventListener('scroll', read); view.removeEventListener('resize', read); view.removeEventListener('scroll', read); root.style.removeProperty('--ed-keyboard'); };
  }, []);
}
