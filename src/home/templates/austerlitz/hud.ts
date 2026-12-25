import type { Animation, GroupElement, TextElement } from '../../../model/types';
import { ink, Page, t } from '../kit';
import { ALLIED, FRENCH } from './map';

const X = 946, Y = 420, W = 306, CX = X + 48, CY = Y + 50;

/** Minutes since midnight as a clock text. Thai writes the time with a full stop. */
const digits = (min: number): string => { const h = Math.floor(min / 60), m = String(min % 60).padStart(2, '0'); return t(`${String(h).padStart(2, '0')}:${m}`, `${String(h).padStart(2, '0')}.${m} น.`); };

export interface Phase { until: number; title: string; text: string; ms: number }

/** The panel with the running clock and one sentence about what is happening. It keeps its place on every map slide. */
export class Hud {
  private readonly p: Page;
  private minutes: number;
  private readonly hands: [GroupElement, GroupElement];
  private time: TextElement;
  private words: TextElement[];

  constructor(p: Page, minutes: number, title: string, text: string) {
    this.p = p; this.minutes = minutes;
    const shadow = { dx: 0, dy: 4, blur: 18, spread: -4, color: '#1f2b3640' };
    p.round(X, Y, W, 276, 14, '#fbfcfaf2', { name: t('Panel', 'แผงข้อมูล'), shadow }, 'panel');
    p.dot(CX, CY, 30, '#ffffff', { stroke: ink('@text', 3) }, 'dial');
    this.hands = [this.hand(14, 5, minutes / 2, 'hour'), this.hand(22, 3, minutes * 6, 'minute')];
    this.time = this.stamp(minutes, 'time');
    this.words = this.say(title, text, true);
    p.round(24, 22, 246, 78, 12, '#fbfcfaf2', { name: t('Legend', 'คำอธิบายสี'), shadow }, 'legend');
    ([[FRENCH, t('French, about 73,000', 'ฝรั่งเศส ราว 73,000 นาย')], [ALLIED, t('Allies, about 85,000', 'สัมพันธมิตร ราว 85,000 นาย')]] as const).forEach(([color, name], i) => {
      p.rect(40, 37 + i * 29, 20, 12, color, {}, `key${i}`); p.text(name, 70, 30 + i * 29, 194, { size: 15, h: 26, v: 'middle' }, `side${i}`);
    });
  }
  private hand(length: number, width: number, turn: number, key: string): GroupElement {
    // An unseen ring as large as the dial puts the middle of the group on the axle.
    return this.p.group(q => { q.dot(CX, CY, 26, '#ffffff00'); q.line(CX, CY, CX, CY - length, ink('@text', width)); }, key, { name: key === 'hour' ? t('Hour hand', 'เข็มชั่วโมง') : t('Minute hand', 'เข็มนาที'), rotation: turn % 360 });
  }
  private stamp(min: number, key?: string): TextElement { return this.p.text(digits(min), X + 94, Y + 24, W - 100, { font: '@heading', size: 40, weight: 700, h: 54, v: 'middle' }, key); }
  private say(title: string, text: string, keyed = false): TextElement[] {
    const head = this.p.text(title, X + 20, Y + 94, W - 36, { size: 23, weight: 700, lh: 1.3 }, keyed ? 'caption-title' : undefined);
    return [head, this.p.text(text, X + 20, head.y + head.h + 6, W - 36, { size: 18, lh: 1.46, color: '@text2' }, keyed ? 'caption-text' : undefined)];
  }

  /** Runs the clock on and changes the caption, together with `start`. */
  phase(start: Animation, { until, title, text, ms }: Phase): void {
    const { p, minutes } = this, stops = 6, step = (until - minutes) / stops;
    const spin = (turn: number): Parameters<Page['keys']>[1] => ({ rotate: [[0, 0], [1, turn]] });
    p.keys(this.hands[0], spin((until - minutes) / 2), { on: start, ms }); p.keys(this.hands[1], spin((until - minutes) * 6), { on: start, ms });
    for (let i = 1; i <= stops; i++) {
      const next = this.stamp(Math.round((minutes + step * i) / 5) * 5), at = (ms * i) / stops;
      p.leave(this.time, 'disappear', { on: start, delay: at }); p.enter(next, 'appear', { on: start, delay: at });
      this.time = next;
    }
    this.words.forEach(el => p.leave(el, 'fadeOut', { on: start, ms: 260 }));
    this.words = this.say(title, text);
    this.words.forEach(el => p.enter(el, 'fade', { on: start, delay: 280, ms: 420 }));
    this.minutes = until;
  }
}
