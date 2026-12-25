import { SHAPES, type ShapeGroup, type ShapeInfo } from '../../render/shapes';
import type { Label } from '../../ui/i18n';

/** Words people type that are not in the shape's own name. */
const ALSO: Record<string, string> = {
  rect: 'square box block สี่เหลี่ยมจัตุรัส กล่อง บล็อก', roundRect: 'button card pill ปุ่ม การ์ด', ellipse: 'circle round oval วงกลม กลม', triangle: 'pyramid พีระมิด',
  diamond: 'rhombus decision ตัดสินใจ', plus: 'add cross medical เครื่องหมายบวก กาชาด', donut: 'ring circle วงกลม โดนัท', frame: 'border window ขอบ', halfCircle: 'semicircle',
  pie: 'chart slice กราฟ', arcBand: 'gauge rainbow เกจ', cube: 'box 3d กล่อง', can: 'database can barrel ฐานข้อมูล ถัง', polygon: 'hexagon pentagon octagon หกเหลี่ยม ห้าเหลี่ยม แปดเหลี่ยม',
  star: 'favourite rating ดาว คะแนน', burst: 'explosion sale badge ลดราคา ป้าย', chevron: 'step process ขั้นตอน', pentagonArrow: 'step process ขั้นตอน',
  arrowUTurn: 'return back ย้อนกลับ', bubbleRect: 'chat comment quote แชต พูด', bubbleRound: 'chat comment message แชต ข้อความ พูด', bubbleEllipse: 'chat comment แชต พูด',
  bubbleCloud: 'think idea dream คิด ไอเดีย', flowTerminator: 'pill capsule แคปซูล', heart: 'love like รัก ถูกใจ', cloud: 'weather sky อากาศ ท้องฟ้า', lightning: 'bolt power energy flash ไฟฟ้า พลังงาน',
  moon: 'night crescent กลางคืน จันทร์', sun: 'day weather light กลางวัน แดด', gear: 'settings cog machine ตั้งค่า เครื่องจักร', drop: 'water blood rain น้ำ ฝน', ribbon: 'banner award แบนเนอร์ รางวัล',
  wave: 'water sea flag น้ำ ทะเล', check: 'tick done yes correct ถูก เสร็จ', cross: 'x wrong no close delete ผิด ปิด ลบ', smile: 'face happy emoji ยิ้ม หน้า', lShape: 'corner มุม',
};

export const GROUP_LABELS: Record<ShapeGroup, Label> = {
  basic: { en: 'Basic', th: 'พื้นฐาน' }, polygon: { en: 'Polygon', th: 'หลายเหลี่ยม' }, star: { en: 'Stars', th: 'ดาว' }, arrow: { en: 'Arrows', th: 'ลูกศร' },
  bubble: { en: 'Speech bubbles', th: 'กล่องคำพูด' }, flow: { en: 'Flowchart', th: 'ผังงาน' }, symbol: { en: 'Symbols', th: 'สัญลักษณ์' },
};

const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
const texts = new Map(SHAPES.map(s => {
  const group = GROUP_LABELS[s.group];
  return [s.id, fold(`${s.label.en} ${s.label.th} ${s.id} ${ALSO[s.id] ?? ''} ${group.en} ${group.th}`)];
}));

/** Every word has to match somewhere, in either language. Names that start with the text come first. */
export function searchShapes(query: string): ShapeInfo[] {
  const q = fold(query);
  if (!q) return SHAPES;
  const words = q.split(' ');
  const rank = (s: ShapeInfo) => (fold(s.label.en).startsWith(q) || fold(s.label.th).startsWith(q) ? 0 : 1);
  return SHAPES.filter(s => words.every(w => texts.get(s.id)!.includes(w))).sort((a, b) => rank(a) - rank(b));
}

export const matches = (query: string, ...labels: string[]): boolean => {
  const q = fold(query);
  return !q || q.split(' ').every(w => fold(labels.join(' ')).includes(w));
};
