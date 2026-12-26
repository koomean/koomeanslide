import { Shuffle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ensureFonts } from '../fonts';
import type { Deck } from '../model/types';
import { StillSlide } from '../player/StillSlide';
import { getLang, t, tl } from '../ui';
import { buildAiDeck } from './build';
import { readAnswer } from './read';
import { STYLES } from './styles';

const covers = new Map<string, Deck>();
/** A real cover in the style, with the style's name as its title. */
function coverOf(id: string, name: string): Deck {
  const key = `${id}:${getLang()}`, known = covers.get(key);
  if (known) return known;
  const { deck } = buildAiDeck(readAnswer(JSON.stringify({ style: id, slides: [{ layout: 'cover', title: name, animate: 'none' }] }))!, { icons: {}, pictures: new Map() });
  covers.set(key, deck);
  return deck;
}

export function StylePicker({ value, onChange }: { value: string; onChange(id: string): void }) {
  // One font after another, so the page stays quick while the covers appear.
  const [ready, setReady] = useState(0);
  useEffect(() => {
    let here = true;
    void (async () => {
      for (let i = 0; i < STYLES.length && here; i++) {
        await ensureFonts(coverOf(STYLES[i].id, tl(STYLES[i].label))).catch(() => undefined);
        await new Promise(r => setTimeout(r, 16));
        if (here) setReady(i + 1);
      }
    })();
    return () => { here = false; };
  }, []);
  // On phones the styles are one long row, and the chosen one may be far along it.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = row.current?.querySelector<HTMLElement>('input:checked')?.parentElement; if (el) row.current!.scrollLeft = el.offsetLeft - row.current!.offsetLeft - 40; }, []);
  const choice = (id: string, label: string, art: React.ReactNode) => (
    <label key={id} className="ai-style">
      <input type="radio" name="ai-style" value={id} checked={value === id} onChange={() => onChange(id)} />
      <span className="ai-style-art">{art}</span>
      <span className="ai-style-name">{label}</span>
    </label>
  );
  return (
    <div ref={row} className="ai-styles" role="radiogroup" aria-label={t('Style', 'สไตล์')}>
      {choice('', t('AI chooses', 'ให้ AI เลือก'), <span className="ai-style-any"><Shuffle size={22} strokeWidth={1.7} aria-hidden /></span>)}
      {STYLES.map((s, i) => { const deck = i < ready ? coverOf(s.id, tl(s.label)) : null; return choice(s.id, tl(s.label), deck && <span aria-hidden><StillSlide slide={deck.slides[0]} deck={deck} /></span>); })}
    </div>
  );
}
