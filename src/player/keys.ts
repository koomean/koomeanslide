import type { Command } from './commands';

/** Things the keyboard can ask of the page itself rather than of the show. */
export type KeyAction = 'fullscreen' | 'grid' | 'pen' | 'highlighter' | 'laser' | 'clear' | 'undo' | 'exit';
export type KeyResult = { command: Command } | { action: KeyAction } | { digits: string } | null;

type KeyInput = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Spacebar', 'MediaTrackNext']);
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious']);
/** By place on the keyboard, because the same key types another letter when the layout is Thai. */
const LETTERS: Record<string, KeyResult> = {
  KeyN: { command: { do: 'next' } }, KeyB: { command: { do: 'black' } }, KeyW: { command: { do: 'white' } },
  KeyF: { action: 'fullscreen' }, KeyG: { action: 'grid' }, KeyP: { action: 'pen' }, KeyH: { action: 'highlighter' }, KeyL: { action: 'laser' }, KeyE: { action: 'clear' },
};

/**
 * Reads presenter keys. Typing a slide number and Enter jumps there, so it remembers digits for a while.
 * One reader per page; `slides` is the number of slides in the deck.
 */
export function keyReader(slides: () => number, now: () => number = () => performance.now()): (e: KeyInput) => KeyResult {
  let digits = '', typedAt = 0;
  const PAUSE = 4000;
  return e => {
    if (now() - typedAt > PAUSE) digits = '';
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyZ') return { action: 'undo' };
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? (/^\d$/.test(e.key) ? e.key : undefined);
    if (digit !== undefined && !(e.shiftKey && e.code.startsWith('Digit'))) {
      digits = (digits + digit).slice(-4);
      typedAt = now();
      return { digits };
    }
    if (e.key === 'Enter') {
      const wanted = Number(digits);
      digits = '';
      if (!wanted) return { command: { do: 'next' } };
      return { command: { do: 'goTo', index: Math.min(wanted, slides()) - 1 } };
    }
    if (digits && (e.key === 'Escape' || e.key === 'Backspace')) { digits = ''; return { digits }; }
    digits = '';
    if (NEXT.has(e.key)) return { command: { do: 'next' } };
    if (BACK.has(e.key)) return { command: { do: 'previous' } };
    if (e.key === 'Home') return { command: { do: 'first' } };
    if (e.key === 'End') return { command: { do: 'last' } };
    if (e.key === 'Escape') return { action: 'exit' };
    // Remote controls send a full stop for the black screen.
    if (e.key === '.' || e.code === 'Period') return { command: { do: 'black' } };
    if (e.key === ',' || e.code === 'Comma') return { command: { do: 'white' } };
    return LETTERS[e.code] ?? null;
  };
}
