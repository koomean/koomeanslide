/** Boxes that a slide layout left to fill in. */
import type { Deck, Paragraph, SlideElement } from './types';

/** Untouched words or picture box of a layout. Only the editor draws it. */
export const isPrompt = (el: SlideElement): boolean => el.placeholder === 'text' || el.placeholder === 'picture';

/** What the audience never gets to see. */
export const isUnseen = (el: SlideElement): boolean => el.hidden || isPrompt(el);

/** The deck with its prompts as ordinary elements, for pictures whose point is to show a layout. */
export const withPrompts = <T extends Pick<Deck, 'slides'>>(deck: T): T => ({ ...deck, slides: deck.slides.map(s => ({ ...s, elements: s.elements.map(shown) })) });
function shown(el: SlideElement): SlideElement {
  if (el.type === 'group') return { ...el, children: el.children.map(shown) };
  return el.placeholder ? { ...el, placeholder: undefined } : el;
}

const wordsOf = (list: Paragraph[]): string => list.map(p => p.runs.map(r => r.text).join('')).join('\n');

/** Keeps the mark while an edit leaves the words of `was` alone, and gives it back when undo brings them back. Mutates. */
export function keepPlaceholder(el: SlideElement, was: { placeholder?: SlideElement['placeholder']; paragraphs: Paragraph[] }): void {
  if (!was.placeholder || (el.type !== 'text' && el.type !== 'shape') || !el.text) return;
  if (wordsOf(el.text.paragraphs) === wordsOf(was.paragraphs)) el.placeholder = was.placeholder;
  else delete el.placeholder;
}
