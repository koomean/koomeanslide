import type { Id } from '../model/types';
import type { PlaySnapshot } from './snapshot';
import type { ShowTimer } from './timer';

/** What the console needs to go on after its page was reloaded in the middle of a talk. */
export interface ConsoleMemory { snapshot: PlaySnapshot; timer: ShowTimer }

const key = (deckId: Id): string => `ks-console-${deckId}`;
export function recallConsole(deckId: Id): ConsoleMemory | null {
  try { return JSON.parse(sessionStorage.getItem(key(deckId)) ?? 'null') as ConsoleMemory | null; } catch { return null; }
}
export function rememberConsole(deckId: Id, memory: ConsoleMemory): void {
  try { sessionStorage.setItem(key(deckId), JSON.stringify(memory)); } catch { /* full: only the reload would suffer */ }
}
export function forgetConsole(deckId: Id): void { sessionStorage.removeItem(key(deckId)); }

const NOTES = 'ks-notes-size';
export const NOTE_SIZES = [14, 16, 18, 21, 25, 30, 36, 44];
export const recallNotesSize = (): number => { const v = Number(localStorage.getItem(NOTES)); return NOTE_SIZES.includes(v) ? v : 18; };
export const rememberNotesSize = (size: number): void => localStorage.setItem(NOTES, String(size));
