import type { Deck, SlideElement, TextBody, TextStyle, Theme } from '../model/types';
import { familyOf } from './stack';

export interface FontUse { family: string; weight: number; italic: boolean; chars: Set<string> }

const NUMBERING = '0123456789.)abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Collects the characters drawn in each family, weight and style. */
export class FontUsage {
  private readonly map = new Map<string, FontUse>();
  constructor(private readonly theme: Theme) {}

  add(style: Pick<TextStyle, 'font' | 'weight' | 'italic'>, text: string): void {
    const family = familyOf(style.font, this.theme), key = `${family}|${style.weight}|${style.italic}`;
    let use = this.map.get(key);
    if (!use) this.map.set(key, use = { family, weight: style.weight, italic: style.italic, chars: new Set() });
    for (const ch of text) if (ch !== '\v') use.chars.add(ch);
  }

  body(body: TextBody): void {
    this.add(body.style, ' ');
    for (const p of body.paragraphs) {
      for (const r of p.runs) this.add({ ...body.style, ...r.style }, r.text);
      const first = { ...body.style, ...p.runs[0]?.style };
      if (p.bullet.type === 'char') this.add(first, p.bullet.char);
      if (p.bullet.type === 'number') this.add(first, NUMBERING);
    }
  }

  elements(list: SlideElement[]): void {
    for (const el of list) {
      if (el.type === 'group') this.elements(el.children);
      else if ((el.type === 'text' || el.type === 'shape') && el.text) this.body(el.text);
    }
  }

  list(): FontUse[] { return [...this.map.values()]; }
}

/** Fonts used by the whole deck, or by some of its slides. */
export function fontUses(deck: Pick<Deck, 'slides' | 'theme' | 'settings'>, slideIndexes?: number[]): FontUse[] {
  const usage = new FontUsage(deck.theme);
  const slides = slideIndexes ? slideIndexes.map(i => deck.slides[i]).filter(Boolean) : deck.slides;
  for (const s of slides) usage.elements(s.elements);
  if (deck.settings.showSlideNumbers) usage.add({ font: '@body', weight: 400, italic: false }, '0123456789');
  return usage.list();
}
