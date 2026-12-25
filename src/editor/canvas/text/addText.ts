/** Text boxes made from text that already exists, such as a paste. */
import type { Id, Paragraph } from '../../../model/types';
import { makeText, makeTextElement } from '../../../model/factory';
import { textHeight, textWidth } from '../../../render/text/layout';
import { addElements } from '../../actions';
import { useEditor } from '../../store';
import { slideSize } from '../onScreen';

/** A box in the middle of the slide, as wide as its text up to two thirds of the slide. Long text gets a smaller size. */
export function addParagraphs(paragraphs: Paragraph[]): Id[] {
  const { deck } = useEditor.getState();
  if (!deck) return [];
  const { w, h } = slideSize(), chars = paragraphs.reduce((n, p) => n + p.runs.reduce((m, r) => m + r.text.length, 0), 0);
  const body = makeText('', { size: chars > 700 ? 18 : chars > 280 ? 24 : 32 });
  body.paragraphs = paragraphs;
  const wide = Math.min(w * 0.66, Math.ceil(textWidth({ ...body, wrap: false }, deck.theme)) + 1), tall = textHeight(body, wide, deck.theme);
  return addElements([makeTextElement(body, (w - wide) / 2, Math.max(16, (h - tall) / 2), wide, tall)]);
}
