/** False once the person has clicked or tapped somewhere, true again after Tab. */
let byKeyboard = true;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
  window.addEventListener('keydown', e => { if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey) byKeyboard = true; }, true);
}

/** The element that was reached with Tab and now has the keyboard, or null when a click left the focus where it is. */
export const focusedByKeyboard = (target: EventTarget | null): HTMLElement | null => (byKeyboard && target instanceof HTMLElement ? target : null);

/**
 * True when Space or Enter belongs to the button that has the focus. After a click it does not: a clicked button keeps the
 * focus, and so does one that opened a menu, but the next Space is meant for the show. The button lets go of the focus then,
 * because some browsers press it when the key comes up. `:focus-visible` cannot tell, Chrome turns it on at any key.
 */
export function keyIsForButton(e: KeyboardEvent): boolean {
  if (e.key !== ' ' && e.key !== 'Enter') return false;
  const button = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('button, a') : null;
  if (!button) return false;
  if (focusedByKeyboard(button)) return true;
  button.blur();
  return false;
}
