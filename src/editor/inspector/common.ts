/** Reading one value from several elements. undefined means the values differ. */
import type { ElementType, SlideElement, TextBody } from '../../model/types';

const equal = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

export function common<T, V>(items: T[], read: (item: T) => V): V | undefined {
  if (!items.length) return undefined;
  const first = read(items[0]);
  for (let i = 1; i < items.length; i++) if (!equal(first, read(items[i]))) return undefined;
  return first;
}
/** True when the values differ, which undefined alone cannot tell for optional fields. */
export const isMixed = <T>(items: T[], read: (item: T) => unknown): boolean => items.some(i => !equal(read(items[0]), read(i)));

export type Of<T extends ElementType> = Extract<SlideElement, { type: T }>;
export const ofType = <T extends ElementType>(elements: SlideElement[], ...types: T[]): Of<T>[] => elements.filter((e): e is Of<T> => (types as ElementType[]).includes(e.type));

export type WithText = Of<'text' | 'shape'> & { text: TextBody };
export const withText = (elements: SlideElement[]): WithText[] => elements.filter((e): e is WithText => (e.type === 'text' || e.type === 'shape') && !!e.text);

/** Largest font size used, in slide px, so effects can start at a size that suits the text. */
export function textSize(body: TextBody): number {
  return body.paragraphs.reduce((n, p) => p.runs.reduce((m, r) => Math.max(m, r.style?.size ?? body.style.size), n), 0) || body.style.size;
}

/** A text box, or a shape someone has written in. The word on a box that waits for a picture is only a prompt. */
export const hasWords = (el: SlideElement): boolean => el.type === 'text' || (el.type === 'shape' && el.placeholder !== 'picture' && !!el.text?.paragraphs.some(p => p.runs.some(r => r.text)));
