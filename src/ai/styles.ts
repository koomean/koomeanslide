import { dice, ink as pen, lin, LOOP, makeTheme, rad, through, type Look } from '../home/templates/kit';
import { mixColor, luminance } from '../model/color';
import type { Color, Paint, Rect, Theme, ThemeColorKey } from '../model/types';
import type { Label } from '../ui/i18n';
import { contrast, H, MX, W, type Sheet } from './sheet';

export type Kind = 'cover' | 'section' | 'page' | 'end';
/** What a style leaves for the words of one slide. */
export interface Scene { back: Paint | Color; ink: Color; soft: Color; /** for small touches in colour */ mark: Color; room: Rect; align?: 'left' | 'center' }
export interface Style {
  id: string; label: Label;
  /** tells an assistant when to pick it */
  about: string;
  theme: Theme;
  /** weight of headings, roundness of cards in px, and how things come in */
  weight: number; radius: number; enter: 'floatIn' | 'fade' | 'zoomIn' | 'wipe' | 'bounceIn';
  /** Draws what lies behind the words. Shapes with the same key glide from slide to slide. */
  draw(s: Sheet, kind: Kind, n: number): Scene;
}

const PAGE: Rect = { x: MX, y: 56, w: W - 2 * MX, h: H - 112 };
const page = (over: Partial<Scene> = {}): Scene => ({ back: '@bg', ink: '@text', soft: '@text2', mark: '@accent1', room: PAGE, ...over });
const look = (heading: string, body: string, ...colors: Look['colors']): Look => ({ heading, body, colors });
/** A quarter of a disc of radius r. (x, y) is its square corner, sx and sy tell which way it opens. */
const quarter = (x: number, y: number, r: number, sx: 1 | -1, sy: 1 | -1): string => `M${x} ${y}h${sx * r}a${r} ${r} 0 0 ${sx * sy > 0 ? 1 : 0} ${-sx * r} ${sy * r}Z`;
const wave = (y: number, high: number, turns: number, shift: number): string => {
  const points = Array.from({ length: turns * 2 + 3 }, (_, i): [number, number] => [-60 + (i * (W + 120)) / (turns * 2 + 2), y + (i % 2 ? high : -high) * (1 + 0.25 * Math.sin(i * 2.1 + shift))]);
  return `${through(points)}L${W + 60} ${H + 20}L-60 ${H + 20}Z`;
};

const clean: Style = {
  id: 'clean', label: { en: 'Clean', th: 'เรียบชัด' }, about: 'white, blue and geometric; business, reports, anything serious', weight: 700, radius: 6, enter: 'floatIn',
  theme: makeTheme('Clean', look('IBM Plex Sans Thai', 'IBM Plex Sans Thai', '#ffffff', '#14213d', '#edf2fb', '#53627c', '#245beb', '#f2a900', '#12a5c4', '#d0453c', '#1a8f6a', '#7a4fd6')),
  draw(s, kind) {
    if (kind === 'page') { s.rect(0, 62, 16, 62, '@accent1', {}, 'tile'); return page(); }
    const t = 240, x = W - 2 * t, end = kind === 'end';
    if (kind === 'section') {
      s.draw(quarter(W, H, 420, -1, -1), s.see('@bg', 0.12), {}, 'arc'); s.dot(W - 210, 150, 74, '@accent2', {}, 'sun'); s.rect(0, 0, 16, H, '@accent2', {}, 'tile');
      return { back: '@accent1', ink: s.on('@accent1'), soft: s.see(s.on('@accent1'), 0.8), mark: s.legible('@accent2', '@accent1'), room: { x: MX + 20, y: 170, w: 800, h: 380 } };
    }
    s.rect(x, 0, t, t, '@accent1', {}, 'tile'); s.draw(quarter(x + t, t, t, 1, -1), '@accent3', {}, 'arc');
    s.draw(quarter(x, 2 * t, t, 1, -1), s.mix('@accent1', '@bg', 0.72)); s.dot(x + 1.5 * t, 1.5 * t, t / 2, '@accent2', {}, 'sun');
    s.dot(x + t / 2, 2.5 * t, t / 2, s.mix('@accent1', '@text', 0.45)); s.draw(quarter(x + 2 * t, 2 * t, t, -1, 1), '@accent1');
    return page({ room: { x: MX, y: end ? 170 : 130, w: x - MX - 70, h: end ? 380 : 460 } });
  },
};

const lagoon: Style = {
  id: 'lagoon', label: { en: 'Lagoon', th: 'ผืนน้ำ' }, about: 'deep teal with waves; water, health, science, geography', weight: 700, radius: 18, enter: 'floatIn',
  theme: makeTheme('Lagoon', look('Prompt', 'Anuphan', '#f4fbfb', '#0c3540', '#dcf0f0', '#47707a', '#0b7f8c', '#ff8a5c', '#3fb8a5', '#f4b740', '#2c5f9e', '#8a6fc9')),
  draw(s, kind) {
    const at = { cover: 520, section: 470, page: 676, end: 500 }[kind], high = kind === 'page' ? 8 : 26, dark = kind !== 'page';
    if (kind === 'cover' || kind === 'end') { s.dot(1040, 230, 120, s.see('@accent4', 0.95), {}, 'sun'); s.dot(1040, 230, 178, s.see('@accent4', 0.16)); }
    if (kind === 'section') s.dot(1130, 120, 60, '@accent4', {}, 'sun');
    s.draw(wave(at, high, 2, 0), s.mix('@accent1', '@accent3', dark ? 0.35 : 0.7), {}, 'w1'); s.draw(wave(at + (dark ? 58 : 13), high, 3, 2), dark ? s.mix('@accent1', '@accent3', 0.75) : '@accent1', {}, 'w2');
    if (dark) s.draw(wave(at + 122, high * 0.8, 2, 4), s.mix('@accent3', '@bg', 0.55), {}, 'w3');
    if (!dark) return page({ room: { ...PAGE, h: 592 } });
    return { back: lin(90, '@text', s.mix('@text', '@accent1', 0.75)), ink: '@bg', soft: s.mix('@bg', '@accent1', 0.18), mark: '@accent4', room: { x: MX, y: 96, w: kind === 'section' ? 900 : 760, h: kind === 'section' ? 330 : 370 } };
  },
};

const forest: Style = {
  id: 'forest', label: { en: 'Forest', th: 'ผืนป่า' }, about: 'greens with hills and leaves; nature, environment, farming, community', weight: 600, radius: 14, enter: 'floatIn',
  theme: makeTheme('Forest', look('Kanit', 'Noto Sans Thai', '#f6faf2', '#1d3a2a', '#e3efd9', '#51705c', '#2f7d4a', '#e0a030', '#86b84c', '#c8553d', '#3b7ea1', '#8c6bb1')),
  draw(s, kind) {
    const hill = (y: number, a: number, key: string, fill: Color) => s.draw(`${through([[-40, y + 40], [230, y - a], [560, y + 30], [900, y - a * 0.7], [1330, y + 10]])}L1330 740L-40 740Z`, fill, {}, key);
    if (kind === 'page') { hill(698, 12, 'h1', s.mix('@accent3', '@bg', 0.45)); hill(712, 9, 'h2', '@accent1'); return page({ room: { ...PAGE, h: 606 } }); }
    const top = kind === 'section' ? 540 : 500, sky = s.mix('@bg', '@accent3', 0.16);
    s.dot(1030, kind === 'section' ? 190 : 210, 96, '@accent2', {}, 'sun');
    hill(top, 78, 'h1', s.mix('@accent3', '@bg', 0.3)); hill(top + 66, 60, 'h2', '@accent1'); hill(top + 140, 34, 'h3', s.mix('@accent1', '@text', 0.55));
    const r = dice(kind.length * 7);
    for (let i = 0; i < 9; i++) { const x = 760 + i * 58 + r(-16, 16), h = r(54, 104), y = top + 92 + r(-8, 16); s.draw(`M${x} ${y - h}L${x + h * 0.32} ${y}H${x - h * 0.32}Z`, s.mix('@accent1', '@text', r(0.3, 0.8))); }
    return { back: lin(90, sky, '@bg'), ink: '@text', soft: '@text2', mark: '@accent1', room: { x: MX, y: 70, w: 800, h: kind === 'section' ? 370 : 330 } };
  },
};

const sunset: Style = {
  id: 'sunset', label: { en: 'Sunset', th: 'ยามเย็น' }, about: 'warm orange to violet; travel, culture, stories, events', weight: 700, radius: 20, enter: 'floatIn',
  theme: makeTheme('Sunset', look('Kanit', 'Prompt', '#fffaf7', '#3b1c4a', '#fdebe2', '#7b5a80', '#d9486e', '#f58a42', '#7a3e9d', '#f7b733', '#2f8f9d', '#4c5fd5')),
  draw(s, kind) {
    if (kind === 'page') { s.rect(0, 0, W, 14, lin(0, '@accent3', '@accent1', '@accent2', '@accent4'), {}, 'band'); s.dot(W - 40, 14, 34, '@accent2', {}, 'sun'); s.rect(W - 84, -30, 90, 44, lin(0, '@accent2', '@accent4')); return page({ room: { ...PAGE, y: 60 } }); }
    const y = kind === 'section' ? 560 : 500;
    s.dot(960, y - 40, 190, rad(0.5, 0.35, 0.7, '@accent4', '@accent2'), {}, 'sun');
    for (let i = 0; i < 5; i++) s.rect(770, y - 30 + i * 30, 380, 5 + i * 3, i % 2 ? '#d9486ecc' : '#c0407acc');
    s.draw(`M-20 ${y + 70}L190 ${y - 20}L330 ${y + 40}L560 ${y - 60}L760 ${y + 60}L980 ${y + 10}L1300 ${y + 90}V740H-20Z`, s.mix('@accent3', '@text', 0.45), {}, 'm1');
    s.draw(`M-20 ${y + 130}L260 ${y + 60}L520 ${y + 130}L820 ${y + 70}L1300 ${y + 150}V740H-20Z`, '@text', {}, 'm2');
    return { back: lin(90, '@accent3', '@accent1', '@accent2'), ink: '#ffffff', soft: '#ffffffdd', mark: '@accent4', room: { x: MX, y: 84, w: 840, h: kind === 'section' ? 400 : 350 } };
  },
};

const midnight: Style = {
  id: 'midnight', label: { en: 'Midnight', th: 'เที่ยงคืน' }, about: 'dark navy with orbits; technology, space, AI, data', weight: 700, radius: 12, enter: 'fade',
  theme: makeTheme('Midnight', look('Chakra Petch', 'IBM Plex Sans Thai', '#0c1530', '#eef3ff', '#1a2750', '#a9b8dc', '#5ad7f0', '#9b8cff', '#ff7fa8', '#ffc861', '#5fe0a8', '#6f9bff')),
  draw(s, kind) {
    const big = kind !== 'page', cx = big ? 980 : 1226, cy = big ? 350 : 50, k = big ? (kind === 'section' ? 0.86 : 1) : 0.2;
    [300, 214, 130].forEach((r, i) => s.dot(cx, cy, r * k, undefined, { stroke: pen(s.see(i % 2 ? '@accent2' : '@accent1', big ? 0.5 : 0.35), big ? 2 : 1.5) }, `ring${i}`));
    s.dot(cx, cy, 58 * k, rad(0.35, 0.3, 0.9, '@accent1', '@accent2'), {}, 'core');
    [[300, 0.6, 13, '@accent4'], [214, 2.5, 17, '@accent3'], [130, 4.4, 10, '@accent5']].forEach(([r, a, d, c], i) => {
      const x = cx + Math.cos(a as number) * (r as number) * k, y = cy + Math.sin(a as number) * (r as number) * k, moon = s.dot(x, y, Math.max(3, (d as number) * k), c as Color, {}, `moon${i}`);
      // Turning about the middle of the rings carries the moon along its orbit.
      if (big) { const size = 2 * (d as number) * k; s.keys(moon, { rotate: [[0, 0], [1, i % 2 ? -360 : 360]] }, { ms: 26000 + i * 9000, repeat: LOOP, origin: { x: 0.5 + (cx - x) / size, y: 0.5 + (cy - y) / size } }); }
    });
    if (!big) return page({ room: { ...PAGE, w: W - 2 * MX } });
    const r = dice(5); for (let i = 0; i < 26; i++) s.dot(r(20, W - 20), r(20, H - 20), r(0.8, 2.4), s.see('@text', r(0.25, 0.7)));
    return { back: rad(0.76, 0.48, 0.75, '@bg2', '@bg'), ink: '@text', soft: '@text2', mark: '@accent1', room: { x: MX, y: 130, w: 600, h: 460 } };
  },
};

const chalk: Style = {
  id: 'chalk', label: { en: 'Chalkboard', th: 'กระดานดำ' }, about: 'green board and handwriting; lessons, school, maths', weight: 400, radius: 10, enter: 'fade',
  theme: makeTheme('Chalkboard', look('Itim', 'Noto Sans Thai', '#1f4b43', '#f6fbf4', '#295d53', '#b4d3c8', '#ffd55e', '#ff9c86', '#8fd3f4', '#c5e89a', '#e3c3f7', '#ffffff')),
  draw(s, kind) {
    const line = (d: string, c: Color, w = 5) => s.draw(d, undefined, { stroke: pen(c, w) });
    s.rect(0, H - 16, W, 16, '#b98a5a', {}, 'tray');
    if (kind === 'page') { s.round(1120, H - 26, 74, 12, 6, '@text', {}, 'stick'); return page({ room: { ...PAGE, h: 590 } }); }
    s.round(kind === 'section' ? 160 : 930, H - 28, 96, 14, 7, '@text', {}, 'stick'); s.round(kind === 'section' ? 280 : 1050, H - 27, 60, 13, 6, '@accent1');
    // A few things somebody drew on the board.
    line('M930 470L1190 470L930 250Z', '@accent3'); line('M930 444h26v26', '@accent3', 4); line(quarterLine(1080, 180, 74), '@accent1'); line('M1080 106V180L1140 214', '@accent1', 4);
    line(through([[880, 580], [930, 540], [980, 580], [1030, 620], [1080, 580], [1130, 540], [1180, 580]]), '@accent2'); line('M860 580H1212M1200 570L1214 580L1200 590', '@text2', 3);
    return page({ room: { x: MX, y: 120, w: 740, h: 470 } });
  },
};
function quarterLine(cx: number, cy: number, r: number): string { return `M${cx - r} ${cy}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`; }

const playful: Style = {
  id: 'playful', label: { en: 'Playful', th: 'สนุกสนาน' }, about: 'bright shapes in many colours; children, games, clubs, light topics', weight: 700, radius: 26, enter: 'bounceIn',
  theme: makeTheme('Playful', look('Mitr', 'Mitr', '#f3f7ff', '#2a2357', '#e1e9ff', '#5e5a8c', '#5b4bdb', '#ff5d73', '#ffb400', '#12b886', '#1c9cf0', '#ff7ac6')),
  draw(s, kind) {
    const squiggle = (x: number, y: number, k: number, c: Color, key?: string) => s.draw(through([0, 1, 2, 3, 4, 5].map((i): [number, number] => [x + i * 30 * k, y + (i % 2 ? 16 : -16) * k])), undefined, { stroke: pen(c, 11 * k) }, key);
    if (kind === 'page') { s.dot(1244, 26, 62, '@accent3', {}, 'ball'); s.draw('M1150 0L1196 0L1168 40Z', '@accent2', {}, 'tri'); s.dot(14, 706, 40, '@accent4', {}, 'dot'); return page(); }
    const deep = kind === 'section';
    s.dot(1130, 150, 170, '@accent3', {}, 'ball'); s.draw('M820 90L960 40L930 190Z', '@accent2', {}, 'tri'); s.dot(870, 640, 150, '@accent4', {}, 'dot');
    s.round(1050, 420, 180, 180, 44, '@accent5', { rotation: 18 }); squiggle(900, 370, 1.1, deep ? '@accent6' : '@accent1', 'line'); s.shape('star', 1010, 300, 84, 84, '@accent6', { rotation: 12 }, { points: 5, inner: 0.5 });
    return deep ? { back: '@accent1', ink: '#ffffff', soft: '#ffffffd9', mark: '@accent3', room: { x: MX, y: 160, w: 700, h: 400 } } : page({ room: { x: MX, y: 130, w: 700, h: 460 } });
  },
};

const classic: Style = {
  id: 'classic', label: { en: 'Classic', th: 'คลาสสิก' }, about: 'serif letters, black on white with crimson; history, literature, law, art', weight: 700, radius: 0, enter: 'fade',
  theme: makeTheme('Classic', look('Trirong', 'Sarabun', '#ffffff', '#1b1a1f', '#f1f1f4', '#5d5b66', '#9b1c31', '#b98a2f', '#2f4858', '#6b7f59', '#7d5a86', '#c06b3e')),
  draw(s, kind, n) {
    if (kind === 'page') { s.rect(MX, 40, 46, 5, '@accent1', {}, 'bar'); return page({ room: { ...PAGE, y: 64, h: 600 } }); }
    if (kind === 'section') {
      s.say(String(n), 760, 60, 460, { font: '@heading', size: 560, weight: 700, color: s.see('@bg', 0.14), align: 'right', lh: 1.1 }, 600); s.rect(MX, 200, 90, 8, '@bg', {}, 'bar');
      return { back: '@accent1', ink: '@bg', soft: s.see('@bg', 0.82), mark: '@bg', room: { x: MX, y: 234, w: 760, h: 340 } };
    }
    s.rect(900, 0, 380, H, '@accent1', {}, 'side'); s.rect(930, 30, 320, H - 60, undefined, { stroke: pen(s.see('@bg', 0.55), 2) });
    // A rosette, turned around its middle.
    for (let i = 0; i < 8; i++) s.shape('ellipse', 1090 - 36, 360 - 118, 72, 236, undefined, { rotation: i * 22.5, stroke: pen(s.see('@bg', 0.62), 2) });
    s.dot(1090, 360, 16, '@accent2'); s.rect(MX, 150, 90, 8, '@accent1', {}, 'bar');
    return page({ room: { x: MX, y: 186, w: 750, h: 400 } });
  },
};

const bold: Style = {
  id: 'bold', label: { en: 'Bold', th: 'จัดจ้าน' }, about: 'heavy black type on yellow; pitches, campaigns, short strong messages', weight: 900, radius: 0, enter: 'wipe',
  theme: makeTheme('Bold', look('Kanit', 'Kanit', '#ffffff', '#111318', '#f2f3f5', '#4b4f5a', '#ffd21f', '#ff4b3e', '#1f6feb', '#17a673', '#8e44ec', '#ff8f1f')),
  draw(s, kind) {
    const slab = (x: number, w: number, c: Color, key: string) => s.draw(`M${x} 0h${w}l-190 ${H}h${-w}Z`, c, {}, key);
    if (kind === 'page') { s.draw('M1150 0H1280V44H1138Z', '@accent1', {}, 's1'); s.rect(0, 0, 1090, 12, '@text', {}, 'top'); return page({ room: { ...PAGE, y: 60 }, mark: '@accent2' }); }
    if (kind === 'section') { slab(1020, 90, '@accent1', 's1'); slab(1160, 40, '@accent2', 's2'); return { back: '@text', ink: '@bg', soft: '#ffffffcc', mark: '@accent1', room: { x: MX, y: 150, w: 770, h: 420 } }; }
    slab(1040, 460, '@text', 's1'); slab(960, 46, '@accent2', 's2');
    return { back: '@accent1', ink: '@text', soft: s.mix('@text', '@accent1', 0.14), mark: '@text', room: { x: MX, y: 110, w: 700, h: 500 } };
  },
};

const blossom: Style = {
  id: 'blossom', label: { en: 'Blossom', th: 'ดอกไม้' }, about: 'soft pink with petals; personal stories, thanks, portfolios, celebrations', weight: 600, radius: 24, enter: 'zoomIn',
  theme: makeTheme('Blossom', look('Prompt', 'Anuphan', '#fff7fa', '#4a2140', '#fde4ee', '#85607a', '#c93b7c', '#f2a03d', '#8f6bd1', '#3fa796', '#e86a92', '#5a86d6')),
  draw(s, kind) {
    const flower = (cx: number, cy: number, r: number, c: Color, key: string, turn = 0) => s.group(q => {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * Math.PI + turn; q.dot(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56, r * 0.46, c, { opacity: 0.85 }); }
      q.dot(cx, cy, r * 0.28, '@accent2');
    }, key);
    if (kind === 'page') { flower(1236, 40, 64, s.mix('@accent5', '@bg', 0.35), 'f1'); flower(1150, 14, 34, s.mix('@accent3', '@bg', 0.45), 'f2', 0.4); return page(); }
    const deep = kind === 'section';
    flower(1060, 230, 190, deep ? s.mix('@accent1', '@bg', 0.35) : s.mix('@accent5', '@bg', 0.2), 'f1'); flower(880, 560, 116, s.mix('@accent3', '@bg', deep ? 0.35 : 0.3), 'f2', 0.4); flower(1190, 590, 92, s.mix('@accent1', '@bg', 0.55), 'f3', 0.2);
    return deep ? { back: '@accent1', ink: '@bg', soft: s.see('@bg', 0.86), mark: '@bg', room: { x: MX, y: 160, w: 700, h: 400 } } : page({ room: { x: MX, y: 130, w: 690, h: 460 } });
  },
};

export const STYLES: Style[] = [clean, lagoon, forest, sunset, midnight, chalk, playful, classic, bold, blossom];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** '#abc', 'abc' or '#aabbcc' as '#aabbcc'. */
export function hexOf(v: unknown): string | undefined {
  const m = typeof v === 'string' ? HEX.exec(v.trim()) : null;
  return m ? `#${(m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]).toLowerCase()}` : undefined;
}
const OWN: Record<string, ThemeColorKey> = { background: 'bg', bg: 'bg', text: 'text', ink: 'text', accent: 'accent1', primary: 'accent1', secondary: 'accent2', panel: 'bg2', muted: 'text2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6' };

/** The style an answer asks for, with colours and fonts of its own where it gives any. Unknown names fall back to the first one. */
export function styleOf(look: Record<string, unknown>, fonts: readonly string[]): Style {
  const name = typeof look.style === 'string' ? look.style : typeof look.name === 'string' ? look.name : typeof look.id === 'string' ? look.id : '';
  const key = name.toLowerCase().replace(/[^a-z]/g, ''), found = STYLES.find(s => s.id === key) ?? STYLES.find(s => key.includes(s.id)) ?? clean;
  const colors = { ...found.theme.colors }, given = typeof look.colors === 'object' && look.colors ? Object.entries(look.colors) : [], set = new Set<ThemeColorKey>();
  for (const [k, v] of given) { const to = Object.hasOwn(OWN, k) ? OWN[k] : undefined, hex = hexOf(v); if (to && hex) { colors[to] = hex; set.add(to); } }
  if (set.size) {
    if (contrast(colors.text, colors.bg) < 6) colors.text = luminance(colors.bg) > 0.35 ? '#15171c' : '#f5f7fb';
    if (set.has('bg') || set.has('text')) { if (!set.has('bg2')) colors.bg2 = mixColor(colors.bg, colors.text, 0.08); if (!set.has('text2') || contrast(colors.text2, colors.bg) < 4) colors.text2 = mixColor(colors.text, colors.bg, 0.3); }
  }
  const wanted = typeof look.fonts === 'object' && look.fonts ? look.fonts as Record<string, unknown> : {}, font = (v: unknown, own: string) => fonts.find(f => typeof v === 'string' && f.toLowerCase() === v.trim().toLowerCase()) ?? own;
  return { ...found, theme: { ...found.theme, colors, fonts: { heading: font(wanted.heading, found.theme.fonts.heading), body: font(wanted.body, found.theme.fonts.body) } } };
}
