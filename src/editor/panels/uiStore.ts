/** Interface state that is not part of the deck: which panels are open, how big they are, and which dialog shows. */
import { create } from 'zustand';
import { setPanel, useEditor, type InsertPanel } from '../store';

export type DialogName = 'share' | 'export' | 'size' | 'versions' | 'import' | 'shortcuts' | 'template';

/** Bottom sheets on phones. Insert panels use the editor store's insertPanel instead. */
export type SheetName =
  | 'font' | 'text' | 'textEffects' | 'spacing' | 'fill' | 'effects' | 'shape' | 'picture' | 'looks' | 'line' | 'arrange' | 'combine'
  | 'position' | 'link' | 'animate' | 'timeline' | 'notes' | 'slide' | 'layouts';

export interface PanelLayout { rail: boolean; inspector: boolean; railW: number; inspectorW: number; bottomH: number }

export const PANEL_LIMITS = {
  railW: { min: 116, max: 300, start: 164 },
  inspectorW: { min: 264, max: 420, start: 292 },
  bottomH: { min: 132, max: 560, start: 300 },
} as const;
export type PanelSize = keyof typeof PANEL_LIMITS;

const DEFAULTS: PanelLayout = { rail: true, inspector: true, railW: PANEL_LIMITS.railW.start, inspectorW: PANEL_LIMITS.inspectorW.start, bottomH: PANEL_LIMITS.bottomH.start };

/** Width the canvas keeps whatever the panels ask for. */
const CANVAS_MIN = 420;

export const clampSize = (key: PanelSize, value: number): number =>
  Math.round(Math.min(PANEL_LIMITS[key].max, Math.max(PANEL_LIMITS[key].min, Number.isFinite(value) ? value : PANEL_LIMITS[key].start)));

/** Reads saved sizes. Anything odd falls back to the default, so an old or damaged entry cannot break the page. */
export function readLayout(raw: string | null): PanelLayout {
  let saved: Partial<Record<keyof PanelLayout, unknown>> = {};
  try { const v: unknown = JSON.parse(raw ?? '{}'); if (v && typeof v === 'object') saved = v; } catch { /* use the defaults */ }
  const size = (key: PanelSize) => (typeof saved[key] === 'number' ? clampSize(key, saved[key]) : DEFAULTS[key]);
  return {
    rail: typeof saved.rail === 'boolean' ? saved.rail : DEFAULTS.rail,
    inspector: typeof saved.inspector === 'boolean' ? saved.inspector : DEFAULTS.inspector,
    railW: size('railW'), inspectorW: size('inspectorW'), bottomH: size('bottomH'),
  };
}

/**
 * Side widths that fit a window. Sizes the person chose are used as they are while the canvas keeps its room; below
 * that both sides give way in proportion, down to their minimum. The saved sizes stay untouched.
 */
export function fitSides(windowW: number, strip: number, left: number, right: number): { left: number; right: number } {
  const over = left + right + strip + CANVAS_MIN - windowW;
  if (over <= 0) return { left, right };
  const minLeft = Math.min(left, PANEL_LIMITS.railW.min), minRight = Math.min(right, PANEL_LIMITS.inspectorW.min);
  const giveLeft = left - minLeft, giveRight = right - minRight, give = giveLeft + giveRight;
  const share = give ? Math.min(1, over / give) : 0;
  return { left: Math.round(left - giveLeft * share), right: Math.round(right - giveRight * share) };
}

const KEY = 'ks-panels';
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);

export const useLayout = create<PanelLayout>(() => readLayout(stored));
useLayout.subscribe(s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window: sizes last until it closes */ } });
export const setSize = (key: PanelSize, value: number): void => useLayout.setState({ [key]: clampSize(key, value) });

interface UiState {
  dialog: DialogName | null;
  sheet: SheetName | null;
  /** the inspector over the canvas on tablets */
  overlay: boolean;
}
export const useUi = create<UiState>(() => ({ dialog: null, sheet: null, overlay: false }));

export const openDialog = (dialog: DialogName | null): void => useUi.setState({ dialog });

/** One sheet at a time: opening a tool sheet closes the insert sheet and the other way round. */
export function openSheet(sheet: SheetName | null): void {
  if (sheet && useEditor.getState().insertPanel) setPanel({ insertPanel: null });
  useUi.setState({ sheet });
}
export function openInsert(insertPanel: InsertPanel | null): void {
  useUi.setState({ sheet: null });
  setPanel({ insertPanel });
}
export const toggleInsert = (panel: InsertPanel): void => openInsert(useEditor.getState().insertPanel === panel ? null : panel);

/** Shows an inspector tab wherever the inspector lives at this window size. */
export function showInspector(tab: 'design' | 'animate'): void {
  setPanel({ inspector: tab });
  useLayout.setState({ inspector: true });
  useUi.setState({ overlay: true });
}
