/** Keyboard and clipboard for the whole editor page. Keys typed into fields, menus and dialogs are left alone. */
import { useEffect } from 'react';
import { useEditor } from '../store';
import { useCanvas } from './canvasStore';
import { onCopy, pasteData, pasteMemory } from './clipboard';
import { letterOf, redoAny, runKey, undoAny } from './keyCommands';
import { stageRoot } from './onScreen';

export { SHORTCUTS, type Shortcut } from './shortcutList';

const el = (t: EventTarget | null): Element | null => (t instanceof Element ? t : null);
const NO_TEXT = /^(button|checkbox|radio|range|color|file|submit|reset|image)$/;
const isField = (t: Element | null): boolean => !!t && (t.matches('textarea, select') || (t instanceof HTMLInputElement && !NO_TEXT.test(t.type)) || (t as HTMLElement).isContentEditable);
/** Popovers, menus and dialogs, which use keys in their own way. */
const isFloating = (t: Element | null): boolean => !!t?.closest('[data-radix-popper-content-wrapper], [role=dialog], [role=alertdialog], [role=menu]');
/** Controls that move with the arrow keys. */
const usesArrows = (t: Element | null): boolean => !!t?.closest('[role=slider], [role=radio], [role=radiogroup], [role=tab], [role=option], [role=treeitem], [role=separator], input[type=range]');
const onStage = (t: Element | null): boolean => !t || t === document.body || t === document.documentElement || t === stageRoot();

let inPlace = 0;

export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = el(e.target), mod = e.ctrlKey || e.metaKey;
      if (e.defaultPrevented || e.isComposing || !useEditor.getState().deck || isField(target)) return;
      if (isFloating(target)) {
        // A colour chosen in a popover can still be undone from there.
        const letter = mod && !e.altKey ? letterOf(e) : '';
        if (letter !== 'z' && letter !== 'y') return;
        e.preventDefault();
        if (letter === 'y' || e.shiftKey) redoAny(); else undoAny();
        return;
      }
      if (e.key.startsWith('Arrow') && usesArrows(target)) return;
      if (mod && e.shiftKey && letterOf(e) === 'v') {
        // The browser follows with a paste event, unless its clipboard holds no plain text.
        inPlace = Date.now();
        const mark = inPlace;
        setTimeout(() => { if (inPlace === mark) { inPlace = 0; void pasteMemory(''); } }, 150);
        return;
      }
      if (runKey(e, onStage(target))) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === ' ') useCanvas.setState({ space: false }); };
    const onBlur = () => useCanvas.setState({ space: false });

    /** Copy, cut and paste belong to the canvas unless a field, a dialog or marked text on the page wants them. */
    const mine = (e: Event) => !e.defaultPrevented && !!useEditor.getState().deck && !isField(el(e.target)) && !isField(document.activeElement) && !isFloating(document.activeElement?.closest('[role=dialog]') ?? null);
    const marked = () => { const s = window.getSelection(); return !!s && !s.isCollapsed && s.toString() !== '' && !stageRoot()?.contains(s.anchorNode); };
    const copy = (e: ClipboardEvent) => { if (mine(e) && !marked()) onCopy(e, false); };
    const cut = (e: ClipboardEvent) => { if (mine(e) && !marked()) onCopy(e, true); };
    const paste = (e: ClipboardEvent) => {
      if (!mine(e) || !e.clipboardData) return;
      const exact = Date.now() - inPlace < 1000;
      inPlace = 0;
      e.preventDefault();
      void pasteData(e.clipboardData, exact);
    };
    // Safari offers copy and cut without marked text only when a page asks for it here.
    const offer = (e: Event) => { if (mine(e) && useEditor.getState().selection.length) e.preventDefault(); };

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', copy);
    document.addEventListener('cut', cut);
    document.addEventListener('paste', paste);
    for (const type of ['beforecopy', 'beforecut']) document.addEventListener(type, offer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', copy);
      document.removeEventListener('cut', cut);
      document.removeEventListener('paste', paste);
      for (const type of ['beforecopy', 'beforecut']) document.removeEventListener(type, offer);
    };
  }, []);
}
