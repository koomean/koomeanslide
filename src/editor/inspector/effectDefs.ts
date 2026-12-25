import type { TextBody, TextCurve, TextEffects } from '../../model/types';
import type { Label } from '../../ui/i18n';

export type EffectKey = keyof TextEffects;
/** What each effect starts with. `em` is the font size in slide px, so it suits small and large text alike. */
export interface EffectDef { key: EffectKey; label: Label; dark?: boolean; start(em: number): NonNullable<TextEffects[EffectKey]>; /** effects that paint the same part of a letter, so only one makes sense */ instead?: EffectKey[] }

const px = (em: number, share: number, min = 1) => Math.max(min, Math.round(em * share * 2) / 2);

export const EFFECT_DEFS: EffectDef[] = [
  { key: 'outline', label: { en: 'Outline', th: 'เส้นขอบ' }, start: em => ({ color: '@accent1', width: px(em, 0.04), hollow: false }) },
  { key: 'shadow', label: { en: 'Shadow', th: 'เงา' }, start: em => ({ dx: px(em, 0.03), dy: px(em, 0.06), blur: px(em, 0.1), color: '#16233a80' }) },
  { key: 'neon', label: { en: 'Neon', th: 'นีออน' }, dark: true, start: () => ({ color: '#ff3d8b', intensity: 0.7 }), instead: ['glass', 'fill'] },
  { key: 'glass', label: { en: 'Glass', th: 'กระจกใส' }, dark: true, start: () => ({ tint: '#8fc4ff', opacity: 0.5, shine: 0.8 }), instead: ['neon', 'fill'] },
  { key: 'echo', label: { en: 'Echo', th: 'เงาซ้อน' }, start: em => ({ dx: px(em, 0.07), dy: px(em, 0.07), count: 3, color: '@accent6' }) },
  { key: 'extrude', label: { en: '3D', th: 'สามมิติ' }, start: em => ({ depth: px(em, 0.16), angle: 45, color: '@accent1' }) },
  { key: 'glitch', label: { en: 'Glitch', th: 'สัญญาณรบกวน' }, start: em => ({ offset: px(em, 0.04), colorA: '#00d5ff', colorB: '#ff2d6f' }) },
  { key: 'background', label: { en: 'Highlight box', th: 'แถบพื้นหลัง' }, start: em => ({ color: '@accent3', padding: px(em, 0.16), radius: px(em, 0.1) }) },
  { key: 'fill', label: { en: 'Gradient or picture', th: 'ไล่สีหรือรูป' }, start: () => ({ type: 'linear', angle: 90, stops: [{ at: 0, color: '@accent1' }, { at: 1, color: '@accent4' }] }), instead: ['neon', 'glass'] },
];

/** Turns an effect on or off. Turning one on takes away the ones it would hide. Mutates. */
export function toggleEffect(body: TextBody, key: EffectKey, on: boolean, em: number): void {
  const def = EFFECT_DEFS.find(d => d.key === key)!;
  if (!on) { delete body.effects[key]; return; }
  for (const other of def.instead ?? []) delete body.effects[other];
  (body.effects as Record<EffectKey, unknown>)[key] ??= structuredClone(def.start(em));
}

export const CURVE_STARTS: Record<TextCurve['type'], TextCurve> = {
  arc: { type: 'arc', amount: 40 }, wave: { type: 'wave', amplitude: 0.35, cycles: 1 }, rise: { type: 'rise', angle: -10 },
};
