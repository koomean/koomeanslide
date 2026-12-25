import { useCallback, useState, type ReactNode } from 'react';
import { ContextMenu, type MenuItem } from '../../../ui';
import { menuItems } from './items';

/** The menu holds its own entries, so opening it does not redraw the canvas it wraps. */
export function CanvasMenu({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<MenuItem[]>([]), open = useCallback(() => setItems(menuItems()), []);
  return <ContextMenu items={items} onOpen={open}>{children}</ContextMenu>;
}
