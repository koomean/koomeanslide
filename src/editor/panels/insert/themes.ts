import type { Theme, ThemeColorKey } from '../../../model/types';
import type { Label } from '../../../ui/i18n';

export interface ThemeSample { label: Label; theme: Theme }

const KEYS: ThemeColorKey[] = ['bg', 'text', 'bg2', 'text2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
const theme = (en: string, th: string, heading: string, body: string, colors: string): ThemeSample => {
  const list = colors.split(' ');
  return { label: { en, th }, theme: { name: en, fonts: { heading, body }, colors: Object.fromEntries(KEYS.map((k, i) => [k, `#${list[i]}`])) as Theme['colors'] } };
};

/** Order: background, text, second background, second text, six accents. Every font here has Thai letters or a Thai partner of the same character. */
export const THEMES: ThemeSample[] = [
  theme('Koo Mean', 'คูมีน', 'IBM Plex Sans Thai', 'IBM Plex Sans Thai', 'ffffff 16233a eef1f5 5a6a82 245beb 1a8f6a f2a900 d0453c 7a4fd6 12a5c4'),
  theme('Night train', 'รถไฟกลางคืน', 'Kanit', 'Sarabun', '141a2e f2f4fb 222b49 aab4d4 ffb547 5cc8ff ff6f61 8f7bff 43d6a5 ff8fc7'),
  theme('Pandan', 'ใบเตย', 'Mitr', 'Sarabun', 'f4f9ee 1f3320 dcebcb 55704f 2f8f4e a3c644 f2c230 e0703a 2b6f77 8c5aa8'),
  theme('Thai tea', 'ชาไทย', 'Trirong', 'Sarabun', 'fff7ed 3d2114 fbe3c8 85604a d9622b 8c3b1e e9a93c 5c7f4a 2f6f86 b2476b'),
  theme('Andaman', 'อันดามัน', 'Prompt', 'Prompt', 'f1fbfc 0b2f3f d2eff2 4c7583 00859b 0bb39c ffb23e ff6b57 3a62d9 7f56c9'),
  theme('Lotus', 'บัวหลวง', 'Charm', 'Anuphan', 'fff5f8 47172f fbdfe9 8c5a72 c9306f 7a3e9d f29b38 3c9a7a 3f6fd1 e4674c'),
  theme('Newsprint', 'หนังสือพิมพ์', 'Playfair Display', 'Lora', 'fbfaf6 1b1b1b ebe8df 5f5c55 b3261e 1f4e79 c8a13a 4f7a4c 6b4b7d 2e7f86'),
  theme('Workshop', 'ห้องเวิร์กช็อป', 'Chakra Petch', 'IBM Plex Sans Thai', 'f3f4f2 1e2321 dfe2de 5c6662 e5501f 1f6f64 f0b41c 2f5fb8 8b8f2b b23a5e'),
  theme('Classroom', 'กระดานดำ', 'Sriracha', 'Itim', '24423a f7f5e8 315548 c3d6c8 ffe27a ff9f80 8fd6e8 f7b6d2 b7e08a ffffff'),
  theme('Festival', 'งานวัด', 'Mitr', 'Prompt', 'fffbe9 2a1a52 ffeebc 6b5a93 6a2fd0 ff4f81 ffb400 00a48c 1d7bea f4622c'),
  theme('Gallery', 'แกลเลอรี', 'Montserrat', 'Anuphan', 'ffffff 111111 f2f2f0 6b6b6b 111111 d6402b 2f5bd8 e8b62c 3f8f6b 8a5bb5'),
];

export const FONT_PAIRS: { heading: string; body: string }[] = [
  { heading: 'IBM Plex Sans Thai', body: 'IBM Plex Sans Thai' }, { heading: 'Kanit', body: 'Sarabun' }, { heading: 'Prompt', body: 'Prompt' }, { heading: 'Mitr', body: 'Anuphan' },
  { heading: 'Trirong', body: 'Sarabun' }, { heading: 'Chakra Petch', body: 'IBM Plex Sans Thai' }, { heading: 'Charm', body: 'Trirong' }, { heading: 'Sriracha', body: 'Itim' },
  { heading: 'Montserrat', body: 'Noto Sans Thai' }, { heading: 'Playfair Display', body: 'Lora' }, { heading: 'Bebas Neue', body: 'Inter' }, { heading: 'Anton', body: 'Prompt' },
];

export const COLOR_NAMES: Record<ThemeColorKey, Label> = {
  bg: { en: 'Background', th: 'พื้นหลัง' }, text: { en: 'Text', th: 'ข้อความ' }, bg2: { en: 'Second background', th: 'พื้นหลังรอง' }, text2: { en: 'Second text', th: 'ข้อความรอง' },
  accent1: { en: 'Accent 1', th: 'สีเน้น 1' }, accent2: { en: 'Accent 2', th: 'สีเน้น 2' }, accent3: { en: 'Accent 3', th: 'สีเน้น 3' },
  accent4: { en: 'Accent 4', th: 'สีเน้น 4' }, accent5: { en: 'Accent 5', th: 'สีเน้น 5' }, accent6: { en: 'Accent 6', th: 'สีเน้น 6' },
};
