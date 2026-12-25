import { luminance, resolveColor } from '../model/color';
import { makeLine, makeSlide, makeStroke, makeText, makeTextElement, presetShape, solid } from '../model/factory';
import type { Color, Deck, Paint, Paragraph, Rect, Slide, SlideElement, TextBody, TextElement, TextStyle } from '../model/types';
import { t, type Label } from '../ui/i18n';

/** WCAG contrast of two opaque colours, 1 to 21. */
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

type Look = Pick<Deck, 'theme' | 'size'>;
export interface SlideLayout { id: string; label: Label; build(deck: Look): Slide }

/** Measures of one slide size. k is 1 on a 1280 x 720 slide; portrait slides stack what stands side by side otherwise. */
class Sheet {
  readonly w: number; readonly h: number; readonly k: number; readonly tall: boolean;
  /** the area inside the margins */
  readonly area: Rect;
  private readonly look: Look;
  constructor(look: Look) {
    this.look = look;
    const { w, h } = look.size;
    this.w = w; this.h = h;
    this.k = Math.min(w, h) / 720;
    this.tall = h > w * 1.05;
    const mx = 72 * this.k, my = 60 * this.k;
    this.area = { x: mx, y: my, w: w - 2 * mx, h: h - 2 * my };
  }
  /** Prompt words in a fixed box: what does not fit is made smaller, so a layout never runs over. */
  text(words: string, box: Rect, size: number, style: Partial<TextStyle> = {}, para: Partial<Paragraph> = {}, body: Partial<TextBody> = {}): TextElement {
    const made = makeText(words, { size: size * this.k, ...style }, para, { padding: [0, 0, 0, 0], fit: 'shrink', ...body });
    return makeTextElement(made, box.x, box.y, box.w, box.h, { placeholder: 'text' });
  }
  title(words: string, over: { box?: Rect; size?: number; color?: Color; vAlign?: TextBody['vAlign']; padding?: TextBody['padding']; fill?: Paint } = {}): TextElement {
    const { x, y, w } = this.area;
    const el = this.text(words, over.box ?? { x, y, w, h: this.tall ? 130 * this.k : 84 * this.k }, over.size ?? 48,
      { font: '@heading', weight: 700, color: over.color ?? '@text' }, { lineHeight: 1.22 }, { vAlign: over.vAlign ?? 'middle', ...(over.padding ? { padding: over.padding } : {}) });
    return over.fill ? { ...el, fill: over.fill } : el;
  }
  bullets(words: string, box: Rect, size = 30, color: Color = '@text'): SlideElement {
    return this.text(words, box, size, { color }, { lineHeight: 1.4, spaceAfter: 10 * this.k, bullet: { type: 'char', char: '•' } });
  }
  /** A place for a picture. The next picture that is added takes it, see insertPictures.ts. */
  picture(box: Rect): SlideElement {
    return presetShape('rect', box.x, box.y, box.w, box.h, {
      fill: solid('@bg2'), placeholder: 'picture',
      text: makeText(t('Picture', 'รูปภาพ'), { size: 22 * this.k, color: '@text2' }, { align: 'center' }, { vAlign: 'middle' }),
    });
  }
  panel(box: Rect, color: Color): SlideElement { return presetShape('rect', box.x, box.y, box.w, box.h, { fill: solid(color) }); }
  /** The theme colour that reads best on another one. */
  on(color: Color): Color {
    const { theme } = this.look, back = resolveColor(theme, color);
    return contrast(resolveColor(theme, '@bg'), back) >= contrast(resolveColor(theme, '@text'), back) ? '@bg' : '@text';
  }
  /** What is left under the title. */
  get body(): Rect {
    const { x, y, w, h } = this.area, top = (this.tall ? 130 : 84) * this.k + 34 * this.k;
    return { x, y: y + top, w, h: h - top };
  }
  /** n equal parts next to each other, or one above the other on a tall slide. */
  split(box: Rect, n: number, gap: number): Rect[] {
    const g = gap * this.k;
    return Array.from({ length: n }, (_, i) => {
      if (this.tall) { const h = (box.h - g * (n - 1)) / n; return { ...box, y: box.y + i * (h + g), h }; }
      const w = (box.w - g * (n - 1)) / n;
      return { ...box, x: box.x + i * (w + g), w };
    });
  }
}

/** Words that say something by themselves. The audience sees them even when nobody changes them. */
const ready = (el: TextElement): TextElement => ({ ...el, placeholder: 'words' });

const slide = (elements: SlideElement[], over: Partial<Slide> = {}): Slide => makeSlide({ elements, ...over });
const layout = (id: string, en: string, th: string, build: (s: Sheet) => Slide): SlideLayout => ({ id, label: { en, th }, build: look => build(new Sheet(look)) });

const titleSlide = (s: Sheet): Slide => {
  const { k, area, w, h, tall } = s;
  const side: Rect = tall ? { x: 0, y: 0, w, h: h * 0.4 } : { x: w * 0.7, y: 0, w: w * 0.3, h };
  const room = tall ? area.w : w * 0.7 - area.x - 50 * k, top = tall ? h * 0.46 : h * 0.24;
  return slide([
    s.panel(side, '@accent1'),
    s.title(t('Presentation title', 'ชื่องานนำเสนอ'), { box: { x: area.x, y: top, w: room, h: 230 * k }, size: 78, vAlign: 'bottom' }),
    s.text(t('Subtitle, name or date', 'หัวข้อย่อย ชื่อ หรือวันที่'), { x: area.x, y: top + 254 * k, w: room, h: 84 * k }, 30, { color: '@text2' }),
  ]);
};

const titleContent = (s: Sheet): Slide => slide([
  s.title(t('Slide title', 'หัวข้อสไลด์')),
  s.bullets(t('First point\nSecond point\nThird point', 'ประเด็นแรก\nประเด็นที่สอง\nประเด็นที่สาม'), s.body, 34),
]);

const twoColumns = (s: Sheet): Slide => {
  const text = t('Write the first part here.', 'เขียนส่วนแรกที่นี่'), other = t('Write the second part here.', 'เขียนส่วนที่สองที่นี่');
  return slide([s.title(t('Slide title', 'หัวข้อสไลด์')), ...s.split(s.body, 2, 56).map((box, i) => s.text(i ? other : text, box, 28, {}, { lineHeight: 1.5 }))]);
};

const section = (s: Sheet): Slide => {
  const { area, k, h } = s, ink = s.on('@accent1');
  return slide([
    ready(s.text(t('Part 1', 'ส่วนที่ 1'), { x: area.x, y: h * 0.3, w: area.w, h: 50 * k }, 32, { color: ink })),
    s.title(t('Section name', 'ชื่อส่วน'), { box: { x: area.x, y: h * 0.3 + 56 * k, w: area.w, h: 190 * k }, size: 82, color: ink, vAlign: 'top' }),
  ], { background: solid('@accent1') });
};

const bigPicture = (s: Sheet): Slide => {
  const { w, h, k } = s, wide = Math.min(w - 48 * k, 620 * k);
  // The band belongs to the words, so the audience sees the whole picture while nobody has written any.
  return slide([
    s.picture({ x: 0, y: 0, w, h }),
    s.title(t('Say it in one line', 'เล่าในบรรทัดเดียว'), { box: { x: 0, y: h - 150 * k, w: wide, h: 102 * k }, size: 38, fill: solid('@bg'), padding: [8 * k, 24 * k, 8 * k, 72 * k] }),
  ]);
};

const pictureCaption = (s: Sheet): Slide => {
  const { w, h, k, area, tall } = s;
  const pic: Rect = tall ? { x: 0, y: 0, w, h: h * 0.52 } : { x: 0, y: 0, w: w * 0.55, h };
  const x = tall ? area.x : pic.w + 56 * k, width = w - x - area.x, y = tall ? pic.h + 44 * k : area.y + 90 * k;
  return slide([
    s.picture(pic),
    s.title(t('What we see here', 'สิ่งที่เห็นในภาพ'), { box: { x, y, w: width, h: 120 * k }, size: 42, vAlign: 'bottom' }),
    s.text(t('Explain the picture in two or three sentences.', 'อธิบายภาพนี้สองสามประโยค'), { x, y: y + 142 * k, w: width, h: h - area.y - y - 142 * k }, 27, { color: '@text2' }, { lineHeight: 1.55 }),
  ]);
};

const quote = (s: Sheet): Slide => {
  const { area, k, h } = s;
  return slide([
    s.text(t('“Write a sentence worth remembering here.”', '“เขียนประโยคที่น่าจดจำไว้ตรงนี้”'), { x: area.x, y: area.y + 20 * k, w: area.w, h: h * 0.6 }, 58,
      { font: '@heading', weight: 600 }, { lineHeight: 1.36 }, { vAlign: 'middle' }),
    s.text(t('Name, where it is from', 'ชื่อผู้พูด ที่มา'), { x: area.x, y: area.y + 44 * k + h * 0.6, w: area.w, h: 50 * k }, 27, { color: '@accent1', weight: 600 }),
  ]);
};

const bigNumber = (s: Sheet): Slide => {
  const { area, k, h } = s;
  return slide([
    s.text('87%', { x: area.x, y: h * 0.14, w: area.w, h: 290 * k }, 250, { font: '@heading', weight: 700, color: '@accent1', letterSpacing: -0.02 }, { lineHeight: 1.1 }, { vAlign: 'bottom' }),
    s.text(t('What this number means', 'ตัวเลขนี้หมายความว่าอะไร'), { x: area.x, y: h * 0.14 + 306 * k, w: area.w, h: 60 * k }, 40, { weight: 600 }),
    s.text(t('Where it comes from, and the year', 'แหล่งที่มา และปีของข้อมูล'), { x: area.x, y: h * 0.14 + 372 * k, w: area.w, h: 48 * k }, 26, { color: '@text2' }),
  ]);
};

const comparison = (s: Sheet): Slide => {
  const { k } = s, sides = [
    { back: '@bg2', name: t('Before', 'ก่อน'), text: t('How it was\nWhat went wrong', 'เดิมเป็นอย่างไร\nมีปัญหาอะไร') },
    { back: '@accent1', name: t('After', 'หลัง'), text: t('What changed\nWhat got better', 'เปลี่ยนอะไร\nอะไรดีขึ้น') },
  ];
  return slide([
    s.title(t('Compare two things', 'เปรียบเทียบสองสิ่ง')),
    ...s.split(s.body, 2, 28).flatMap((box, i) => {
      const { back, name, text } = sides[i], ink = s.on(back), pad = 34 * k, inner = { x: box.x + pad, w: box.w - 2 * pad };
      return [
        s.panel(box, back),
        ready(s.text(name, { ...inner, y: box.y + pad, h: 50 * k }, 34, { font: '@heading', weight: 700, color: ink })),
        s.bullets(text, { ...inner, y: box.y + pad + 66 * k, h: box.h - 2 * pad - 66 * k }, 28, ink),
      ];
    }),
  ]);
};

const timeline = (s: Sheet): Slide => {
  const { k, body, tall } = s, dot = 22 * k;
  const steps = [t('Start', 'เริ่ม'), t('Build', 'ลงมือทำ'), t('Test', 'ทดสอบ'), t('Finish', 'เสร็จ')];
  const cells = s.split(body, 4, 28), y = body.y + body.h * 0.3, stroke = makeStroke('@accent1', 4 * k, { cap: 'round' });
  const last = cells[3], line = tall
    ? makeLine({ x: body.x + dot / 2, y: cells[0].y + dot }, { x: body.x + dot / 2, y: last.y + dot }, { stroke })
    : makeLine({ x: body.x + dot / 2, y }, { x: last.x + last.w, y }, { stroke });
  return slide([
    ready(s.title(t('Timeline', 'ลำดับเวลา'))), line,
    ...cells.flatMap((c, i) => {
      const at = tall ? { x: c.x, y: c.y + dot / 2 } : { x: c.x, y: y - dot / 2 }, text = tall ? { x: c.x + 54 * k, y: c.y } : { x: c.x, y: y + 34 * k };
      const width = tall ? c.w - 54 * k : c.w;
      return [
        presetShape('ellipse', at.x, at.y, dot, dot, { fill: solid('@accent1') }),
        ready(s.text(`${i + 1}. ${steps[i]}`, { ...text, w: width, h: 46 * k }, 30, { font: '@heading', weight: 700 })),
        s.text(t('What happens in this step', 'ขั้นนี้ทำอะไร'), { x: text.x, y: text.y + 54 * k, w: width, h: tall ? c.h - 64 * k : 150 * k }, 23, { color: '@text2' }, { lineHeight: 1.45 }),
      ];
    }),
  ]);
};

const thanks = (s: Sheet): Slide => {
  const { area, k, h } = s, ink = s.on('@text');
  return slide([
    ready(s.title(t('Thank you', 'ขอบคุณ'), { box: { x: area.x, y: h * 0.26, w: area.w, h: 170 * k }, size: 104, color: ink, vAlign: 'bottom' })),
    ready(s.text(t('Questions are welcome', 'มีคำถามถามได้เลย'), { x: area.x, y: h * 0.26 + 190 * k, w: area.w, h: 54 * k }, 32, { color: ink })),
    s.text('name@example.com', { x: area.x, y: h - area.y - 44 * k, w: area.w, h: 44 * k }, 24, { color: ink }, {}, { vAlign: 'bottom' }),
  ], { background: solid('@text') });
};

/** Starting points for a new slide. They use theme colours and fonts only, so they fit every deck. */
export const SLIDE_LAYOUTS: SlideLayout[] = [
  layout('title', 'Title', 'หน้าปก', titleSlide),
  layout('title-content', 'Title and text', 'หัวข้อและเนื้อหา', titleContent),
  layout('two-columns', 'Two columns', 'สองคอลัมน์', twoColumns),
  layout('section', 'Section', 'คั่นส่วน', section),
  layout('big-picture', 'Full picture', 'ภาพเต็มหน้า', bigPicture),
  layout('picture-caption', 'Picture and text', 'ภาพพร้อมคำอธิบาย', pictureCaption),
  layout('quote', 'Quote', 'คำพูด', quote),
  layout('big-number', 'Big number', 'ตัวเลขเด่น', bigNumber),
  layout('comparison', 'Comparison', 'เปรียบเทียบ', comparison),
  layout('timeline', 'Timeline', 'ลำดับเวลา', timeline),
  layout('thanks', 'Thank you', 'ขอบคุณ', thanks),
  layout('blank', 'Blank', 'หน้าว่าง', () => slide([])),
];
