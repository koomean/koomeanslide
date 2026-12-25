import type { EffectCtx, EffectOption, Label } from './types';

interface Opt<T extends string | number | boolean> extends EffectOption { default: T }

export const direction = (value: string, choices: string[]): Opt<string> => ({ key: 'direction', kind: 'direction', default: value, choices });
export const choice = (key: string, value: string, choices: string[]): Opt<string> => ({ key, kind: 'choice', default: value, choices });
export const number = (key: string, value: number, min: number, max: number, step: number): Opt<number> => ({ key, kind: 'number', default: value, min, max, step });
/** A length in slide px. */
export const pixels = (key: string, value: number, min: number, max: number, step: number): Opt<number> => ({ ...number(key, value, min, max, step), px: true });
export const color = (value: string): Opt<string> => ({ key: 'color', kind: 'color', default: value });

/** The option's value, or its default when it is missing or does not fit. */
export function read<T extends string | number | boolean>(ctx: Pick<EffectCtx, 'options'>, option: Opt<T>): T {
  const value = ctx.options[option.key];
  if (typeof value !== typeof option.default) return option.default;
  if (option.choices && !option.choices.includes(value as string)) return option.default;
  if (typeof value === 'number' && !Number.isFinite(value)) return option.default;
  return value as T;
}

/** The options that are lengths, with the value that counts now. */
export const pixelsOf = (options: EffectOption[], ctx: Pick<EffectCtx, 'options'>): [string, number][] =>
  options.filter(o => o.px).map(o => [o.key, read(ctx, o as Opt<number>)]);

export const SIDES = ['left', 'right', 'up', 'down'];
export const EIGHT = [...SIDES, 'upLeft', 'upRight', 'downLeft', 'downRight'];
export const DIAGONALS = ['upLeft', 'upRight', 'downLeft', 'downRight'];

/** Unit steps towards each side of the slide. */
export const VECTORS: Record<string, readonly [number, number]> = {
  left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1],
  upLeft: [-1, -1], upRight: [1, -1], downLeft: [-1, 1], downRight: [1, 1],
};

/** Names for every option key and choice, for the inspector. */
export const OPTION_LABELS: Record<string, Label> = {
  direction: { en: 'Direction', th: 'ทิศทาง' },
  distance: { en: 'Distance', th: 'ระยะ' },
  from: { en: 'Starting size', th: 'ขนาดเริ่มต้น' },
  amount: { en: 'Amount', th: 'ความแรง' },
  degrees: { en: 'Degrees', th: 'องศา' },
  turns: { en: 'Turns', th: 'จำนวนรอบ' },
  count: { en: 'Number of strips', th: 'จำนวนแถบ' },
  spokes: { en: 'Number of hands', th: 'จำนวนเข็ม' },
  shape: { en: 'Shape', th: 'รูปทรง' },
  axis: { en: 'Axis', th: 'แนวแกน' },
  color: { en: 'Color', th: 'สี' },
  left: { en: 'Left', th: 'ซ้าย' },
  right: { en: 'Right', th: 'ขวา' },
  up: { en: 'Top', th: 'บน' },
  down: { en: 'Bottom', th: 'ล่าง' },
  upLeft: { en: 'Top left', th: 'บนซ้าย' },
  upRight: { en: 'Top right', th: 'บนขวา' },
  downLeft: { en: 'Bottom left', th: 'ล่างซ้าย' },
  downRight: { en: 'Bottom right', th: 'ล่างขวา' },
  center: { en: 'Center', th: 'กึ่งกลาง' },
  clockwise: { en: 'Clockwise', th: 'ตามเข็มนาฬิกา' },
  counterclockwise: { en: 'Counterclockwise', th: 'ทวนเข็มนาฬิกา' },
  out: { en: 'From the center outward', th: 'จากกลางออกไป' },
  in: { en: 'From the edges inward', th: 'จากขอบเข้ามา' },
  horizontal: { en: 'Horizontal', th: 'แนวนอน' },
  vertical: { en: 'Vertical', th: 'แนวตั้ง' },
  both: { en: 'Both', th: 'ทั้งสองแนว' },
  verticalOut: { en: 'Left and right, outward', th: 'ซ้ายขวา ออกจากกลาง' },
  verticalIn: { en: 'Left and right, inward', th: 'ซ้ายขวา เข้าหากลาง' },
  horizontalOut: { en: 'Top and bottom, outward', th: 'บนล่าง ออกจากกลาง' },
  horizontalIn: { en: 'Top and bottom, inward', th: 'บนล่าง เข้าหากลาง' },
  circle: { en: 'Circle', th: 'วงกลม' },
  box: { en: 'Box', th: 'สี่เหลี่ยม' },
  diamond: { en: 'Diamond', th: 'ข้าวหลามตัด' },
};
