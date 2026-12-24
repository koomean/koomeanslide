import { makeAnimation } from '../model/factory';
import type { AnimClass, Animation, Id, MotionPath, PathNode, Track } from '../model/types';
import { EMPHASES } from './effects/emphasis';
import { ENTRANCES } from './effects/entrance';
import { EXIT_OF, EXITS } from './effects/exit';
import { OPTION_LABELS } from './effects/options';
import { PATH_PRESETS } from './effects/paths';
import type { EffectDef } from './effects/types';

export type { EffectCtx, EffectDef, EffectOption, Label } from './effects/types';
export { EXIT_OF, OPTION_LABELS, PATH_PRESETS };
export type { PathPreset } from './effects/paths';

export const EFFECTS: Record<string, EffectDef> = Object.fromEntries([...ENTRANCES, ...EMPHASES, ...EXITS].map(e => [e.id, e]));

const LISTS: Partial<Record<AnimClass, EffectDef[]>> = { entrance: ENTRANCES, emphasis: EMPHASES, exit: EXITS };
const FALLBACK = { entrance: 'fade', emphasis: 'pulse', exit: 'fadeOut' } as const;

/** Effects of one kind in menu order. Paths and keyframes have no effect list; see PATH_PRESETS. */
export const effectsFor = (cls: AnimClass): EffectDef[] => LISTS[cls] ?? [];

/**
 * The effect an animation plays. An exit may name the entrance it reverses ('flyIn' plays 'flyOut'),
 * and an unknown name plays a plain effect of the same kind. Undefined for paths and keyframes.
 */
export function effectOf(anim: Pick<Animation, 'cls' | 'effect'>): EffectDef | undefined {
  const { cls, effect } = anim;
  if (cls === 'path' || cls === 'keyframes') return undefined;
  const def = Object.hasOwn(EFFECTS, effect) ? EFFECTS[effect] : undefined;
  if (def?.cls === cls) return def;
  if (cls === 'exit' && Object.hasOwn(EXIT_OF, effect)) return EFFECTS[EXIT_OF[effect]];
  return EFFECTS[FALLBACK[cls]];
}

const copyNodes = (nodes: PathNode[]): PathNode[] => structuredClone(nodes);

const hop = (): Track[] => [{
  prop: 'y',
  keys: [{ at: 0, value: 0 }, { at: 0.5, value: -60, easing: 'sineOut' }, { at: 1, value: 0, easing: 'sineIn' }],
}];

/** A new animation with the effect's own timing and options. For a path, effectId may be the id of a path preset. */
export function createEffect(cls: AnimClass, effectId: string, target: Id): Animation {
  if (cls === 'path') {
    const shape = PATH_PRESETS.find(p => p.id === effectId) ?? PATH_PRESETS[0];
    const path: MotionPath = { nodes: copyNodes(shape.nodes), closed: shape.closed, orient: false };
    return makeAnimation(target, { cls, effect: 'path', duration: shape.closed ? 2400 : 1600, easing: 'sineInOut', path });
  }
  if (cls === 'keyframes') {
    return makeAnimation(target, { cls, effect: 'keyframes', duration: 1500, easing: 'linear', tracks: hop() });
  }
  const def = effectOf({ cls, effect: effectId })!;
  const options = Object.fromEntries(def.options.map(o => [o.key, o.default]));
  return makeAnimation(target, { ...structuredClone(def.defaults), cls, effect: def.id, options });
}

const SIDE_OPTION = new Set(['left', 'right', 'up', 'down', 'upLeft', 'upRight', 'downLeft', 'downRight']);

/** Short text for lists, such as "Fly in from left". */
export function describeAnimation(anim: Animation, lang: 'en' | 'th'): string {
  if (anim.cls === 'path') return lang === 'th' ? 'เคลื่อนที่ตามเส้นทาง' : 'Motion path';
  if (anim.cls === 'keyframes') return lang === 'th' ? 'คีย์เฟรม' : 'Keyframes';
  const def = effectOf(anim)!, name = def.label[lang];
  const option = def.options.find(o => o.kind === 'direction');
  const side = option && String(anim.options[option.key] ?? option.default);
  if (!side || !SIDE_OPTION.has(side)) return name;
  const label = OPTION_LABELS[side][lang];
  if (lang === 'th') return `${name} ${anim.cls === 'exit' ? 'ไปทาง' : 'จาก'}${label}`;
  return `${name} ${anim.cls === 'exit' ? 'to' : 'from'} ${label.toLowerCase()}`;
}
