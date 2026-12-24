import type { Animation, Easing } from '../../model/types';
import { ENTRANCES, offSlide } from './entrance';
import type { EffectDef } from './types';

const byId = new Map(ENTRANCES.map(e => [e.id, e]));

/** Entrance id to the exit that undoes it. */
export const EXIT_OF: Record<string, string> = {};

const windUp: Easing = { type: 'bezier', p: [0.5, -0.45, 0.75, 0.4] };
const away: Easing = { type: 'bezier', p: [0.7, 0, 0.84, 0] };

/** Plays an entrance backwards. */
function mirror(entrance: string, id: string, en: string, th: string, icon: string, defaults: Partial<Animation>): EffectDef {
  const source = byId.get(entrance)!;
  EXIT_OF[entrance] = id;
  return {
    id, cls: 'exit', label: { en, th }, icon, options: source.options,
    defaults: { ...source.defaults, ...defaults },
    frame: (p, ctx) => source.frame(1 - p, ctx),
  };
}

EXIT_OF.dropIn = 'dropOut';

export const EXITS: EffectDef[] = [
  mirror('appear', 'disappear', 'Disappear', 'หายไปทันที', 'EyeOff', {}),
  mirror('fade', 'fadeOut', 'Fade out', 'ค่อย ๆ จางหาย', 'CircleDashed', { duration: 500 }),
  mirror('flyIn', 'flyOut', 'Fly out', 'บินออก', 'PlaneTakeoff', { duration: 600, easing: away }),
  mirror('floatIn', 'floatOut', 'Float out', 'ลอยออก', 'Feather', { duration: 600, easing: 'cubicIn' }),
  mirror('zoomIn', 'zoomOut', 'Zoom out', 'ซูมออก', 'ZoomOut', { duration: 450, easing: windUp }),
  mirror('growTurn', 'shrinkTurn', 'Shrink and turn', 'หมุนพร้อมหด', 'RefreshCcw', { duration: 650, easing: windUp }),
  mirror('spinIn', 'spinOut', 'Spin out', 'หมุนติ้วออก', 'RotateCw', { duration: 800, easing: away }),
  mirror('wipe', 'wipeOut', 'Wipe out', 'กวาดออก', 'PanelLeftClose', { duration: 550 }),
  mirror('split', 'splitOut', 'Split out', 'ปิดเข้ารอยแยก', 'SeparatorHorizontal', { duration: 600 }),
  mirror('iris', 'irisOut', 'Iris out', 'ปิดรูปทรง', 'CircleDot', { duration: 700 }),
  mirror('clock', 'clockOut', 'Clock out', 'เข็มนาฬิกากวาดออก', 'Clock9', { duration: 900 }),
  mirror('blinds', 'blindsOut', 'Blinds out', 'ปิดมู่ลี่', 'Blinds', { duration: 600 }),
  mirror('checker', 'checkerOut', 'Checkerboard out', 'ตารางหมากรุกหาย', 'Grid2x2', { duration: 700 }),
  mirror('strips', 'stripsOut', 'Strips out', 'ขั้นบันไดออก', 'StairsArrowUpRight', { duration: 600 }),
  mirror('bounceIn', 'bounceOut', 'Bounce out', 'เด้งออก', 'Volleyball', { duration: 600, easing: { type: 'bezier', p: [0.55, -0.7, 0.8, 0.4] } }),
  mirror('swivel', 'swivelOut', 'Swivel out', 'หมุนรอบแกนออก', 'Rotate3d', { duration: 900, easing: 'cubicIn' }),
  mirror('flipIn', 'flipOut', 'Flip shut', 'พลิกปิด', 'Book', { duration: 600, easing: windUp }),
  {
    // Leaves downwards, because something that dropped in would not fall back up.
    id: 'dropOut', cls: 'exit', label: { en: 'Drop out', th: 'หล่นหายไป' }, icon: 'ArrowDownFromLine', options: [],
    defaults: { duration: 700, easing: { type: 'bezier', p: [0.5, -0.25, 0.8, 0.5] } },
    frame: (p, ctx) => ({ y: offSlide('down', ctx).y * p, rotate: 8 * p }),
  },
  mirror('stretch', 'compress', 'Squeeze', 'บีบหาย', 'ChevronsRightLeft', { duration: 500, easing: windUp }),
  mirror('rise', 'sink', 'Sink', 'เลื่อนลับขอบ', 'ArrowDownToLine', { duration: 550, easing: away }),
  mirror('typewriter', 'erase', 'Erase', 'ลบทีละตัว', 'Delete', { split: { by: 'letter', stagger: 25, order: 'backward' } }),
  mirror('blurIn', 'blurOut', 'Blur out', 'ค่อย ๆ เบลอหาย', 'Droplet', { duration: 600, easing: 'cubicIn' }),
  mirror('draw', 'undraw', 'Undraw', 'ลบเส้น', 'Eraser', { duration: 1100 }),
  mirror('peekIn', 'peekOut', 'Peek out', 'หลบหลังขอบ', 'PanelBottomClose', { duration: 500, easing: 'cubicIn' }),
  mirror('whip', 'whipOut', 'Whip out', 'สะบัดออก', 'Wind', { duration: 550, easing: windUp }),
  mirror('expand', 'collapse', 'Collapse', 'หุบหาย', 'Shrink', { duration: 550, easing: 'cubicIn' }),
  mirror('dissolve', 'dissolveOut', 'Dissolve out', 'แตกเม็ดหาย', 'Grip', { duration: 800 }),
];
