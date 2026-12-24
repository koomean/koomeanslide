import { createTransition } from '../../engine/transition';
import { NO_TRANSITION } from '../../model/factory';
import type { Transition, TransitionType } from '../../model/types';
import { note, type Ctx } from './context';
import { attr, bool, children, local, num } from './xml';

type Direction = Transition['direction'];
const DIRECTIONS: Record<string, Direction> = {
  l: 'left', r: 'right', u: 'up', d: 'down', lu: 'left', ld: 'left', ru: 'right', rd: 'right', in: 'in', out: 'out',
};

/** Element name (or p15 preset name) to type. `true` marks an effect that only resembles ours. */
const TYPES: Record<string, [type: TransitionType, rough?: boolean]> = {
  fade: ['fade'], cut: ['none'], push: ['push'], cover: ['cover'], pull: ['uncover'], wipe: ['wipe'], split: ['split'], circle: ['iris'], wheel: ['clock'], wedge: ['clock'],
  blinds: ['blinds'], dissolve: ['dissolve'], morph: ['morph'], flip: ['flip'], prism: ['cube'], flythrough: ['zoom'], wheelReverse: ['clock'], pan: ['push'], reveal: ['fade'],
  diamond: ['iris', true], plus: ['iris', true], zoom: ['zoom', true], newsflash: ['zoom', true], checker: ['blinds', true], comb: ['blinds', true], randomBar: ['blinds', true],
  strips: ['wipe', true], random: ['fade', true], doors: ['split', true], window: ['swing', true], ferris: ['push', true], gallery: ['push', true], conveyor: ['push', true],
  vortex: ['dissolve', true], ripple: ['iris', true], honeycomb: ['dissolve', true], glitter: ['dissolve', true], shred: ['dissolve', true], switch: ['flip', true],
  warp: ['zoom', true], flash: ['fade', true],
  fallOver: ['swing', true], drape: ['uncover', true], curtains: ['split', true], wind: ['wipe', true], prestige: ['fade', true], fracture: ['dissolve', true],
  crush: ['zoom', true], peelOff: ['uncover', true], pageCurlDouble: ['flip', true], pageCurlSingle: ['swing', true], airplane: ['uncover', true], origami: ['flip', true],
};

const SPEED: Record<string, number> = { slow: 1500, med: 800, fast: 500 };

/** Reads p:transition; children() has already picked the newest branch we know of an AlternateContent. */
export function readTransition(ctx: Ctx, el: Element | undefined): Transition {
  if (!el) return { ...NO_TRANSITION };
  const after = num(el, 'advTm');
  const autoAdvance = after === undefined || after < 0 ? null : Math.min(after, 86_400_000);
  const kind = children(el).find(c => !['sndAc', 'extLst'].includes(local(c)));
  if (children(el).some(c => local(c) === 'sndAc')) note(ctx, 'media');
  if (!kind) return { ...NO_TRANSITION, autoAdvance };

  const name = local(kind) === 'prstTrans' ? attr(kind, 'prst') ?? '' : local(kind);
  const [type, rough] = TYPES[name] ?? ['fade', true];
  if (type === 'none') return { ...NO_TRANSITION, autoAdvance };
  const tr = createTransition(name === 'fade' && bool(kind, 'thruBlk') ? 'fadeBlack' : type, autoAdvance);
  const speed = attr(el, 'spd');
  tr.duration = Math.min(20_000, num(el, 'p14:dur') ?? (speed ? SPEED[speed] ?? tr.duration : tr.duration));
  const dir = DIRECTIONS[attr(kind, 'dir') ?? ''];
  if (type === 'split') {
    // orient tells which way the gap lies, dir whether it opens or closes.
    tr.direction = attr(kind, 'dir') === 'in' ? 'in' : attr(kind, 'orient') === 'vert' ? 'left' : 'up';
  } else if (type === 'blinds') tr.direction = attr(kind, 'dir') === 'vert' || attr(kind, 'orient') === 'vert' ? 'left' : 'down';
  else if (type === 'clock') tr.direction = name === 'wheelReverse' ? 'left' : 'right';
  else if (type === 'zoom') tr.direction = attr(kind, 'dir') === 'out' ? 'out' : 'in';
  else if (type === 'iris') tr.direction = attr(kind, 'dir') === 'in' ? 'in' : 'out';
  else tr.direction = dir && dir !== 'in' && dir !== 'out' ? dir : 'left';
  if (rough) note(ctx, 'transition-replaced', name);
  return tr;
}
