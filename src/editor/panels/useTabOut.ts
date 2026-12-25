import { useEffect } from 'react';
import { useEditor } from '../store';

/**
 * The canvas takes Tab to step through the elements, also while nothing on the page has the focus. Without a way out
 * the tools could not be reached by keyboard. So with nothing selected and nothing focused, Tab goes to the next control
 * as on any page; the canvas is one of them and steps through its elements from there.
 */
export function useTabOut(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = document.activeElement, { selection, tool } = useEditor.getState();
      if (e.key === 'Tab' && (!at || at === document.body) && !selection.length && tool.id === 'select') e.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
}
