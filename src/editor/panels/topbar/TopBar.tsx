import { House, Menu as MenuIcon, PanelRight, Redo2, Share2, Undo2 } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button, IconButton, Menu, t, useAppearance, useCoarse } from '../../../ui';
import { redo, undo, useEditor } from '../../store';
import { openDialog, useLayout, useUi } from '../uiStore';
import { fileItems } from './fileMenu';
import { PresentButton } from './PresentButton';
import { SaveStatus } from './SaveStatus';
import { TitleField } from './TitleField';
import { ToolButtons } from './ToolButtons';
import { ZoomControl } from './ZoomControl';
import './topbar.css';

const MOD = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform) ? '⌘' : 'Ctrl+';

export function UndoRedo() {
  const canUndo = useEditor(s => s.past.length > 0), canRedo = useEditor(s => s.future.length > 0);
  return (
    <>
      <IconButton icon={Undo2} label={t('Undo', 'เลิกทำ')} shortcut={`${MOD}Z`} disabled={!canUndo} onClick={undo} />
      <IconButton icon={Redo2} label={t('Redo', 'ทำอีกครั้ง')} shortcut={MOD === '⌘' ? '⇧⌘Z' : 'Ctrl+Y'} disabled={!canRedo} onClick={redo} />
    </>
  );
}

export function TopBar({ compact }: { compact: boolean }) {
  const [, go] = useLocation();
  const appearance = useAppearance(), coarse = useCoarse();
  return (
    <header className="ed-top">
      <div className="ed-top-side">
        <IconButton icon={House} label={t('All decks', 'งานทั้งหมด')} onClick={() => go('/')} />
        <Menu items={fileItems(id => go(`/edit/${id}`), appearance, !coarse)} trigger={compact
          ? <IconButton icon={MenuIcon} label={t('File', 'ไฟล์')} />
          : <Button variant="ghost">{t('File', 'ไฟล์')}</Button>} />
        <TitleField />
        <SaveStatus />
      </div>
      <div className="ed-top-mid">
        <UndoRedo />
        <span className="ed-top-gap" />
        <ToolButtons />
      </div>
      <div className="ed-top-side is-end">
        <ZoomControl />
        <InspectorToggle compact={compact} />
        {compact
          ? <IconButton icon={Share2} label={t('Share', 'แชร์')} onClick={() => openDialog('share')} />
          : <Button icon={Share2} onClick={() => openDialog('share')}>{t('Share', 'แชร์')}</Button>}
        <PresentButton compact={compact} />
      </div>
    </header>
  );
}

/** On tablets the inspector is a panel over the canvas, which is not remembered. */
function InspectorToggle({ compact }: { compact: boolean }) {
  const overlay = useUi(s => s.overlay), docked = useLayout(s => s.inspector), open = compact ? overlay : docked;
  return <IconButton icon={PanelRight} label={t('Design and animation', 'ออกแบบและเคลื่อนไหว')} active={open} onClick={() => (compact ? useUi.setState({ overlay: !open }) : useLayout.setState({ inspector: !open }))} />;
}
