import { ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t, toast } from '../ui';

/* What the steps of the page share. */

export function Step({ n, id, title, children }: { n: number; id: string; title: string; children: React.ReactNode }) {
  return <section className="ai-step" id={id} aria-labelledby={`${id}-t`}><h2 id={`${id}-t`}><span aria-hidden>{n}</span>{title}</h2><div>{children}</div></section>;
}

export interface Choice<T extends string> { value: T; label: string; hint: string }
/** Large buttons of which one is chosen, each with a line that says what it means. */
export function Choices<T extends string>({ name, labelledby, value, options, onChange }: { name: string; labelledby: string; value: T; options: Choice<T>[]; onChange(value: T): void }) {
  return (
    <div className="ai-choices" role="radiogroup" aria-labelledby={labelledby}>
      {options.map(o => <label key={o.value} className="ai-choice"><input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} /><span><strong>{o.label}</strong>{o.hint}</span></label>)}
    </div>
  );
}

const CHATS: [name: string, url: string][] = [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new'], ['Gemini', 'https://gemini.google.com/app'], ['Copilot', 'https://copilot.microsoft.com/']];
/** Ways to the assistants. `only` shows one of them. */
export function Chats({ only }: { only?: string }) {
  const some = CHATS.filter(([name]) => name === only);
  return (
    <ul className="ai-chats" aria-label={t('Open an AI in a new tab', 'เปิด AI ในแท็บใหม่')}>
      {(some.length ? some : CHATS).map(([name, url]) => <li key={name}><a className="ui-btn ui-btn-secondary ui-btn-m" href={url} target="_blank" rel="noopener noreferrer">{some.length ? t('Open {name}', 'เปิด {name}', { name }) : name}<ExternalLink size={14} strokeWidth={1.9} aria-hidden /></a></li>)}
    </ul>
  );
}

export function useCopied(): [boolean, (text: string) => Promise<boolean>] {
  const [copied, setCopied] = useState(false), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(async (text: string) => {
    try { await navigator.clipboard.writeText(text); } catch {
      toast(t('The browser did not allow copying. Select the text instead.', 'เบราว์เซอร์ไม่อนุญาตให้คัดลอก เลือกข้อความเองแทน'), { tone: 'error' });
      return false;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2500);
    return true;
  }, []);
  return [copied, copy];
}
