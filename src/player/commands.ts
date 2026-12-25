import type { Id } from '../model/types';
import type { Outcome, PlayController } from './controller';

/** What a click, key or button asks for. Plain data, so an audience window can send it to the presenter's window. */
export type Command =
  | { do: 'next' } | { do: 'previous' } | { do: 'first' } | { do: 'last' }
  | { do: 'goTo'; index: number }
  | { do: 'press'; ids: Id[] }
  | { do: 'black' } | { do: 'white' };

/** Carries a command out. `press` on something without an action goes on to the next step, like a click beside it. */
export function run(controller: PlayController, command: Command): Outcome {
  switch (command.do) {
    case 'next': return controller.next();
    case 'previous': return controller.previous();
    case 'first': return controller.first();
    case 'last': return controller.last();
    case 'goTo': return controller.goTo(command.index);
    case 'black': case 'white': controller.setScreen(command.do); return 'screen';
    case 'press': {
      const { screen, ended } = controller.getState(), hit = screen === 'slide' && !ended ? controller.hit(command.ids) : null;
      if (!hit) return controller.next();
      return hit.kind === 'sequence' ? controller.trigger(hit.id) : controller.followLink(hit.link);
    }
  }
}

/** Opens a web address from a click. Returns true when the click was used for that. */
export function openWebLink(controller: PlayController, ids: Id[]): boolean {
  const { screen, ended } = controller.getState();
  if (screen !== 'slide' || ended) return false;
  for (const id of ids) {
    const hit = controller.hit([id]);
    if (!hit) continue;
    if (hit.kind === 'link' && hit.link.type === 'url') { window.open(hit.link.url, '_blank', 'noopener,noreferrer'); return true; }
    return false;
  }
  return false;
}
