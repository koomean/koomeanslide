import { navigate } from 'wouter/use-browser-location';
import type { Id } from '../model/types';
import { audienceStatus, openAudience, opensAudience, setAudienceStatus } from './audienceWindow';
import { forgetConsole } from './consoleMemory';
import { canFullscreen, enterFullscreen, isFullscreen } from './fullscreen';

/** Left in the history entry, so ending a show goes back to where it was started. */
interface ShowState { startedHere?: boolean }
const here = { state: { startedHere: true } satisfies ShowState };

/** Starts a show. Call it from a click or key press: full screen and a second window are only allowed then. `slide` is an index. */
export function present({ deckId, slide, console: withConsole }: { deckId: Id; slide: number; console: boolean }): void {
  const query = slide > 0 ? `?slide=${slide + 1}` : '';
  if (withConsole) {
    forgetConsole(deckId);
    if (audienceStatus() === 'blocked') setAudienceStatus('closed');
    if (opensAudience()) void openAudience(deckId, slide);
    navigate(`/console/${deckId}${query}`, here);
    return;
  }
  if (canFullscreen() && !isFullscreen()) void enterFullscreen();
  navigate(`/play/${deckId}${query}`, here);
}

let leaving = false;
/**
 * Leaves a show for the page it was started from, or the editor when it was opened by its address. Going back takes a
 * moment, and one end of a show can arrive here twice in it (Escape, then full screen closing), so only the first counts.
 */
export function leaveShow(deckId: Id): void {
  if (leaving) return;
  if (!(history.state as ShowState | null)?.startedHere) { navigate(`/edit/${deckId}`, { replace: true }); return; }
  leaving = true;
  window.addEventListener('popstate', () => { leaving = false; }, { once: true });
  history.back();
}
