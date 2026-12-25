import type { TextBody, Theme } from '../../model/types';
import { registerFonts } from '../../fonts';
import { familyOf } from '../../fonts/stack';
import { gestureOver } from '../store';

const WAIT = 1500;

/** Fetches the files a text needs, so it is measured with its real font. Gives up quietly when the network is slow. A running drag is over afterwards, so the deck can be changed. */
export async function loadFonts(theme: Theme, body: TextBody): Promise<void> {
  const uses = new Map<string, string>();
  for (const p of body.paragraphs) for (const r of p.runs) {
    const s = { ...body.style, ...r.style }, key = `${s.italic ? 'italic ' : ''}${s.weight} 32px "${familyOf(s.font, theme)}"`;
    uses.set(key, (uses.get(key) ?? 'Aก') + r.text);
  }
  await wait([...uses]);
}

export const loadFamily = (family: string, weights: number[] = [400, 700]): Promise<void> =>
  wait(weights.map(w => [`${w} 32px "${family}"`, 'Agกี่']));

async function wait(uses: [font: string, text: string][]): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  registerFonts();
  await Promise.race([Promise.allSettled(uses.map(([font, text]) => document.fonts.load(font, text))), new Promise(r => setTimeout(r, WAIT))]);
  await gestureOver();
}
