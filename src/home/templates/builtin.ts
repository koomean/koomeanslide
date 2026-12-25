import type { Deck } from '../../model/types';
import type { Label } from '../../ui/i18n';
import { album } from './album';
import { austerlitz } from './austerlitz';
import { birthday } from './birthday';
import { club } from './club';
import { lesson } from './lesson';
import { pitch } from './pitch';
import { portfolio } from './portfolio';
import { report } from './report';
import { science } from './science';
import { trip } from './trip';

export interface BuiltinTemplate { id: string; label: Label; group: Label; build(): Deck }

const SHOWPIECE: Label = { en: 'Example', th: 'ตัวอย่าง' };
const SCHOOL: Label = { en: 'School', th: 'โรงเรียน' }, LIFE: Label = { en: 'Life', th: 'ชีวิต' };
export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  { id: 'austerlitz', label: { en: 'Austerlitz 1805, animated map', th: 'เอาสเทอร์ลิทซ์ 1805 แผนที่เคลื่อนไหว' }, group: SHOWPIECE, build: austerlitz },
  { id: 'report', label: { en: 'Project report', th: 'รายงานโครงงาน' }, group: SCHOOL, build: report },
  { id: 'science', label: { en: 'Science fair', th: 'งานวิทยาศาสตร์' }, group: SCHOOL, build: science },
  { id: 'portfolio', label: { en: 'Portfolio', th: 'แฟ้มผลงาน' }, group: SCHOOL, build: portfolio },
  { id: 'lesson', label: { en: 'Lesson', th: 'บทเรียน' }, group: SCHOOL, build: lesson },
  { id: 'club', label: { en: 'Club meeting', th: 'ประชุมชมรม' }, group: SCHOOL, build: club },
  { id: 'pitch', label: { en: 'Idea pitch', th: 'เสนอไอเดีย' }, group: SCHOOL, build: pitch },
  { id: 'trip', label: { en: 'Trip plan', th: 'แผนเที่ยว' }, group: LIFE, build: trip },
  { id: 'birthday', label: { en: 'Birthday', th: 'วันเกิด' }, group: LIFE, build: birthday },
  { id: 'album', label: { en: 'Photo album', th: 'อัลบั้มภาพ' }, group: LIFE, build: album },
];
