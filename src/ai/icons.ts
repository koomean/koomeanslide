import { makeShape, makeStroke, NONE } from '../model/factory';
import type { Color, ShapeElement } from '../model/types';
import { parsePathData } from '../render/pathdata';

/** Every Lucide icon by name. Loaded with the first deck an assistant made, see build.ts. */
export type IconSet = Record<string, string>;
export const loadIcons = async (): Promise<IconSet> => (await import('./icons.json')).default as IconSet;

/** What assistants write when they mean an icon that goes by another name. */
const SAME: Record<string, string> = {
  idea: 'lightbulb', bulb: 'lightbulb', money: 'banknote', dollar: 'circle-dollar-sign', people: 'users', person: 'user', team: 'users', water: 'droplets', nature: 'leaf',
  plant: 'sprout', tree: 'tree-pine', time: 'clock', warning: 'triangle-alert', alert: 'triangle-alert', danger: 'triangle-alert', success: 'circle-check', question: 'circle-question-mark',
  help: 'circle-question-mark', law: 'scale', justice: 'scale', science: 'flask-conical', education: 'graduation-cap', learning: 'graduation-cap', growth: 'trending-up', increase: 'trending-up',
  decrease: 'trending-down', world: 'globe', location: 'map-pin', place: 'map-pin', chart: 'chart-column', graph: 'chart-line', statistics: 'chart-column', data: 'database', computer: 'monitor',
  ai: 'bot', robot: 'bot', technology: 'cpu', security: 'shield-check', health: 'heart-pulse', medical: 'stethoscope', food: 'utensils', sport: 'trophy', win: 'trophy', goal: 'target',
  communication: 'messages-square', chat: 'message-circle', speech: 'message-circle', email: 'mail', energy: 'zap', electricity: 'zap', temperature: 'thermometer', history: 'history',
  photo: 'image', picture: 'image', document: 'file-text', paper: 'file-text', process: 'workflow', network: 'network', connection: 'link', tools: 'wrench', transport: 'bus', travel: 'plane', war: 'swords',
};

const lookUp = (icons: IconSet, name: string): string | undefined => {
  const d = Object.hasOwn(icons, name) ? icons[name] : undefined;
  return d?.startsWith('=') ? icons[d.slice(1)] : d;
};

/** The outline for a name, or for the closest one. Undefined when nothing comes near, or for an emoji. */
export function findIcon(icons: IconSet, name: string): string | undefined {
  const key = name.trim().replace(/^(lucide|icon)[-:_ ]+/i, '').replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$|-icon$/g, '').slice(0, 60);
  if (!key) return undefined;
  const exact = lookUp(icons, key) ?? (Object.hasOwn(SAME, key) ? lookUp(icons, SAME[key]) : undefined);
  if (exact) return exact;
  const words = key.split('-');
  for (const word of words) { const d = (Object.hasOwn(SAME, word) ? lookUp(icons, SAME[word]) : undefined) ?? lookUp(icons, word) ?? lookUp(icons, word.replace(/s$/, '')); if (d) return d; }
  return undefined;
}

/** An icon in a square of `size`. Its strokes keep the weight they have in the set. */
export function iconShape(d: string, x: number, y: number, size: number, color: Color, weight = 2): ShapeElement {
  return makeShape({ kind: 'path', vw: 24, vh: 24, subpaths: parsePathData(d) }, x, y, size, size, {
    fill: NONE, stroke: makeStroke(color, (weight * size) / 24, { cap: 'round', join: 'round' }), name: 'Icon',
  });
}
