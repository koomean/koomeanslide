import type { Animation } from '../../model/types';

const times = new WeakMap<Animation, number>();
/** The animation begins `ms` after its step does, whatever stands before it in the list. */
export const startsAt = (anim: Animation, ms: number): void => { times.set(anim, ms); };

const leads = (a: Animation): boolean => a.start.on === 'click' || a.start.on === 'object';

/**
 * An animation that runs "with" another begins when that one begins, its delay included, so delays add up along the list.
 * This puts the ones that were given a time in the order of their times, each with the difference to the one before.
 */
export function settle(list: Animation[]): Animation[] {
  const steps: Animation[][] = [[]];
  for (const a of list) if (leads(a)) steps.push([a]); else steps[steps.length - 1].push(a);
  return steps.flatMap(step => {
    if (!step.some(a => times.has(a))) return step;
    const lead = leads(step[0]) ? step[0] : undefined;
    if (!lead && !times.has(step[0])) times.set(step[0], step[0].delay);
    let before = lead, clock = lead?.delay ?? 0;
    const timed = step.filter(a => times.has(a)).sort((a, b) => times.get(a)! - times.get(b)!).map(a => {
      const made: Animation = { ...a, start: { on: 'with', ...(before && { ref: before.id }) }, delay: Math.max(0, times.get(a)! - clock) };
      before = made; clock += made.delay;
      return made;
    });
    // The others go on following the one they were written after.
    const rest = step.flatMap((a, i) => {
      if (a === lead || times.has(a)) return [];
      const { start } = a;
      return [(start.on === 'with' || start.on === 'after') && !start.ref ? { ...a, start: { on: start.on, ref: step[i - 1].id } } : a];
    });
    return [...(lead ? [lead] : []), ...timed, ...rest];
  });
}
