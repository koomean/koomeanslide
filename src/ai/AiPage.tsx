import { ArrowLeft, Check, ClipboardPaste, Copy, ExternalLink, FileDown, FolderOpen, MessageSquareReply, Pencil, Play, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { navigate } from 'wouter/use-browser-location';
import { download } from '../exporters';
import { openAndEdit } from '../home/deckActions';
import { DropTarget } from '../home/DropTarget';
import { groupNotes, problemOf, type Problem } from '../home/openText';
import type { Deck, Id } from '../model/types';
import { present } from '../player/present';
import { LazySlide } from '../player/StillSlide';
import { peekDeck, requestPersistence, saveDeck } from '../storage/db';
import { drawCover } from '../home/cover';
import { Button, getLang, Segmented, Spinner, t, toast } from '../ui';
import { fixMessage } from './issues';
import { deckFromAnswer, type AiResult } from './index';
import { promptFor } from './prompt';
import { StylePicker } from './StylePicker';
import '../home/home.css';
import './ai.css';

const CHATS: [name: string, url: string][] = [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new'], ['Gemini', 'https://gemini.google.com/app'], ['Copilot', 'https://copilot.microsoft.com/']];
const COUNTS = ['0', '5', '10', '15', '20'] as const;
type Lang = 'th' | 'en';

interface Kept { topic: string; audience: string; count: (typeof COUNTS)[number]; lang: Lang; style: string; answer: string; /** the deck this answer has already become */ deck?: Id }
const STORE = 'ks-make-with-ai';
/** What was typed is still there after a trip to the editor, a show or a reload of the tab. */
function remembered(): Kept {
  const fresh: Kept = { topic: '', audience: '', count: '10', lang: getLang(), style: '', answer: '' };
  try { return { ...fresh, ...JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Partial<Kept> }; } catch { return fresh; }
}

type Reading = { state: 'none' | 'reading' } | { state: 'ready'; result: AiResult } | { state: 'problem'; problem: Problem };

export default function AiPage() {
  const [kept, setKept] = useState(remembered), { answer } = kept;
  const set = useCallback((over: Partial<Kept>) => setKept(k => ({ ...k, ...over })), []);
  useEffect(() => { document.title = `${t('Make slides with AI', 'ให้ AI ทำสไลด์')} · Koo Mean Slide`; }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(kept)); } catch { /* an answer full of pictures may not fit; the page works without it */ } }, [kept]);

  const setAnswer = useCallback((text: string) => set({ answer: text, deck: undefined }), [set]);
  const take = useCallback(async (file: File) => {
    const head = await file.slice(0, 5).text().catch(() => '');
    // A finished presentation of any kind is opened the usual way.
    if (head.startsWith('PK') || head.startsWith('%PDF') || !/\.(kslide|json|txt|md)$/i.test(file.name)) { void openAndEdit(file); return; }
    setAnswer(await file.text());
    document.getElementById('ai-answer')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [setAnswer]);

  return (
    <div className="hm-page ai-page">
      <DropTarget onFile={take} />
      <header className="ai-top"><Link className="ui-btn ui-btn-ghost ui-btn-m" href="/"><ArrowLeft size={17} strokeWidth={1.9} aria-hidden />{t('Your slides', 'งานของคุณ')}</Link></header>
      <main>
        <div className="ai-title">
          <h1>{t('Make slides with any AI', 'ให้ AI เจ้าไหนก็ได้ทำสไลด์ให้')}</h1>
          <p>{t('The AI writes the content. This site turns it into designed, animated slides that you can edit and present.', 'AI เขียนเนื้อหา ส่วนเว็บนี้จัดหน้า ใส่สี กราฟ และแอนิเมชันให้ แล้วแก้ต่อหรือนำเสนอได้เลย')}</p>
        </div>
        <Ask kept={kept} set={set} />
        <Hand kept={kept} />
        <Bring answer={answer} onAnswer={setAnswer} onFile={take} deckId={kept.deck} onKept={deck => set({ deck })} />
      </main>
    </div>
  );
}

function Step({ n, id, title, children }: { n: number; id: string; title: string; children: React.ReactNode }) {
  return <section className="ai-step" id={id} aria-labelledby={`${id}-t`}><h2 id={`${id}-t`}><span aria-hidden>{n}</span>{title}</h2><div>{children}</div></section>;
}

/* ------------------------------------------------------ 1: what it is about */

function Ask({ kept, set }: { kept: Kept; set(over: Partial<Kept>): void }) {
  return (
    <Step n={1} id="ai-ask" title={t('Say what the slides are about', 'บอกว่าอยากได้สไลด์เรื่องอะไร')}>
      <textarea className="ui-text ai-topic" rows={3} maxLength={20_000} value={kept.topic} aria-label={t('Topic', 'หัวข้อ')} onChange={e => set({ topic: e.target.value })}
        placeholder={t('For example: how volcanoes are born, for a 10 minute science class. You can also paste your notes here.', 'เช่น ภูเขาไฟเกิดขึ้นได้อย่างไร สำหรับวิชาวิทยาศาสตร์ 10 นาที หรือวางเนื้อหาที่มีอยู่แล้วลงตรงนี้')} />
      <div className="ai-fields">
        <label className="ai-field ai-wide"><span>{t('Who will watch (optional)', 'ใครเป็นคนดู (ไม่ใส่ก็ได้)')}</span>
          <input className="ui-text" maxLength={300} value={kept.audience} placeholder={t('Classmates, customers, my team', 'เพื่อนในห้อง ลูกค้า ทีมงาน')} onChange={e => set({ audience: e.target.value })} /></label>
        <div className="ai-field"><span>{t('About how many slides', 'ประมาณกี่สไลด์')}</span>
          <Segmented label={t('About how many slides', 'ประมาณกี่สไลด์')} value={kept.count} onChange={count => set({ count })} options={COUNTS.map(value => ({ value, label: value === '0' ? t('Any', 'แล้วแต่ AI') : value }))} /></div>
        <div className="ai-field"><span>{t('Language of the slides', 'ภาษาในสไลด์')}</span>
          <Segmented label={t('Language of the slides', 'ภาษาในสไลด์')} value={kept.lang} onChange={lang => set({ lang })} options={[{ value: 'th', label: 'ไทย' }, { value: 'en', label: 'English' }]} /></div>
      </div>
      <h3>{t('Style', 'สไตล์')}</h3>
      <StylePicker value={kept.style} onChange={style => set({ style })} />
    </Step>
  );
}

/* --------------------------------------------------- 2: over to the assistant */

function useCopied(): [boolean, (text: string) => Promise<boolean>] {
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

function Hand({ kept }: { kept: Kept }) {
  const { topic, audience, count, lang, style } = kept, [copied, copy] = useCopied(), [shown, setShown] = useState(false), whole = useRef<HTMLTextAreaElement>(null);
  const prompt = useMemo(() => promptFor({ topic, audience, count: Number(count), language: lang === 'th' ? 'Thai' : 'English', style }), [topic, audience, count, lang, style]);
  return (
    <Step n={2} id="ai-hand" title={t('Give the instructions to an AI', 'เอาคำสั่งไปให้ AI')}>
      <div className="ai-do">
        <Button variant="primary" size="l" icon={copied ? Check : Copy} onClick={() => { void copy(prompt).then(ok => { if (!ok) { setShown(true); setTimeout(() => whole.current?.select(), 60); } }); }}>{copied ? t('Copied', 'คัดลอกแล้ว') : t('Copy the instructions', 'คัดลอกคำสั่ง')}</Button>
        <Button size="l" icon={FileDown} onClick={() => download(new Blob([prompt], { type: 'text/plain;charset=utf-8' }), 'koo-mean-slide-instructions.txt')}>{t('Save as a file', 'บันทึกเป็นไฟล์')}</Button>
      </div>
      <p>{t('Paste it into the chat of any AI and send it. Your own documents and pictures can go along with it.', 'วางในแชตของ AI เจ้าไหนก็ได้แล้วกดส่ง แนบเอกสารหรือรูปของตัวเองไปพร้อมกันได้')}</p>
      <ul className="ai-chats" aria-label={t('Open an AI in a new tab', 'เปิด AI ในแท็บใหม่')}>
        {CHATS.map(([name, url]) => <li key={name}><a className="ui-btn ui-btn-secondary ui-btn-m" href={url} target="_blank" rel="noopener noreferrer">{name}<ExternalLink size={14} strokeWidth={1.9} aria-hidden /></a></li>)}
      </ul>
      <details className="ai-whole" open={shown} onToggle={e => setShown(e.currentTarget.open)}>
        <summary>{t('See the instructions', 'ดูคำสั่งทั้งหมด')}</summary>
        {shown && <textarea ref={whole} className="ui-text" readOnly rows={14} value={prompt} aria-label={t('The instructions', 'คำสั่ง')} />}
      </details>
    </Step>
  );
}

/* ------------------------------------------------------- 3: back with the file */

function useReading(answer: string): Reading {
  const [reading, setReading] = useState<Reading>({ state: 'none' });
  useEffect(() => {
    if (!answer.trim()) { setReading({ state: 'none' }); return; }
    let here = true;
    setReading({ state: 'reading' });
    // Typing and pasting in pieces should not build a deck for every key.
    const timer = window.setTimeout(() => {
      deckFromAnswer(answer).then(result => { if (here) setReading({ state: 'ready', result }); }, error => {
        if (!here) return;
        const empty = (error as { code?: unknown }).code === 'empty';
        setReading({ state: 'problem', problem: empty
          ? { title: t('There are no slides in this text', 'ไม่พบสไลด์ในข้อความนี้'), body: t('Copy the whole answer, including the block of code, and paste it again. If the AI only talked about the slides, tell it: “Send the complete JSON file.”', 'คัดลอกคำตอบทั้งหมดรวมถึงกล่องโค้ดแล้ววางอีกครั้ง ถ้า AI แค่อธิบายแต่ไม่ได้ส่งไฟล์มา ให้บอกว่า “ส่งไฟล์ JSON ฉบับเต็มมาเลย”') }
          : problemOf(error, t('the answer', 'คำตอบ')) });
      });
    }, 250);
    return () => { here = false; clearTimeout(timer); };
  }, [answer]);
  return reading;
}

function Bring({ answer, onAnswer, onFile, deckId, onKept }: { answer: string; onAnswer(text: string): void; onFile(file: File): void; deckId?: Id; onKept(id: Id): void }) {
  const picker = useRef<HTMLInputElement>(null), field = useRef<HTMLTextAreaElement>(null), reading = useReading(answer);
  const cut = reading.state === 'ready' && reading.result.issues.some(i => i.code === 'cut');
  const paste = async (after: boolean) => {
    const text = await navigator.clipboard.readText().catch(() => null);
    if (text === null) { field.current?.focus(); toast(t('Press and hold in the box below, then choose Paste.', 'กดค้างในช่องด้านล่างแล้วเลือกวาง')); return; }
    if (!text.trim()) { toast(t('There is no text to paste. Copy the answer of the AI first.', 'ยังไม่มีข้อความให้วาง คัดลอกคำตอบของ AI ก่อน')); return; }
    onAnswer(after ? `${answer}\n\n${text}` : text);
  };
  return (
    <Step n={3} id="ai-answer" title={t('Bring the answer back', 'เอาคำตอบกลับมาใส่ที่นี่')}>
      <div className="ai-do">
        <Button variant={answer ? 'secondary' : 'primary'} size="l" icon={FolderOpen} onClick={() => picker.current?.click()}>{t('Choose the .kslide file', 'เลือกไฟล์ .kslide')}</Button>
        <Button size="l" icon={ClipboardPaste} onClick={() => { void paste(false); }}>{t('Paste the answer', 'วางคำตอบ')}</Button>
        {answer && <Button size="l" variant="ghost" icon={Trash2} onClick={() => onAnswer('')}>{t('Clear', 'ล้าง')}</Button>}
        {/* No list of types: phones grey out .kslide files when there is one. */}
        <input ref={picker} type="file" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(file); }} />
      </div>
      <p>{t('If the AI made a file, choose it. If it answered with a block of code, copy all of it and paste it. Long answers may come in parts: paste them one below the other.', 'ถ้า AI ให้ไฟล์มา กดเลือกไฟล์ ถ้าตอบเป็นกล่องโค้ด คัดลอกทั้งหมดมาวาง ถ้าคำตอบยาวจนมาหลายส่วน ให้วางต่อกันลงไป')}</p>
      <textarea ref={field} className="ui-text ai-code" rows={answer ? 4 : 3} spellCheck={false} value={answer} onChange={e => onAnswer(e.target.value)} aria-label={t('The answer of the AI', 'คำตอบของ AI')} placeholder='{ "format": "kslide-ai", "slides": [ … ] }' />
      <div aria-live="polite">
        {reading.state === 'reading' && <Spinner label={t('Laying out the slides', 'กำลังจัดหน้าสไลด์')} />}
        {reading.state === 'problem' && <div className="ai-problem" role="alert"><strong>{reading.problem.title}</strong><p>{reading.problem.body}</p></div>}
      </div>
      {reading.state === 'ready' && <Made key={reading.result.deck.id} result={reading.result} deckId={deckId} onKept={onKept} onMore={cut ? () => { void paste(true); } : undefined} />}
    </Step>
  );
}

function Made({ result: { deck, issues }, deckId, onKept, onMore }: { result: AiResult; deckId?: Id; onKept(id: Id): void; onMore?(): void }) {
  const [busy, setBusy] = useState(false), [copied, copy] = useCopied(), fix = fixMessage(issues), count = deck.slides.length;
  const lines = groupNotes(issues, count).flatMap(g => g.lines);
  /** The deck in storage. An answer that was opened before leads to the same deck again, with everything changed since. */
  const keep = async (): Promise<Id | null> => {
    setBusy(true);
    try {
      if (deckId && await peekDeck(deckId)) return deckId;
      await saveDeck(deck);
      void requestPersistence(); void drawCover(deck);
      onKept(deck.id);
      return deck.id;
    } catch (error) { console.error(error); toast(problemOf(error, deck.title).body, { tone: 'error' }); return null; } finally { setBusy(false); }
  };
  return (
    <div className="ai-made">
      <h3>{deck.title || t('Your slides', 'สไลด์ของคุณ')} <span>{t('{n} slides', '{n} สไลด์', { n: count })}</span></h3>
      <div className="ai-do">
        <Button variant="primary" size="l" icon={Play} disabled={busy} onClick={() => { void keep().then(id => { if (id) present({ deckId: id, slide: 0, console: false }); }); }}>{t('Present now', 'นำเสนอเลย')}</Button>
        <Button size="l" icon={Pencil} disabled={busy} onClick={() => { void keep().then(id => { if (id) navigate(`/edit/${id}`); }); }}>{t('Open in the editor', 'เปิดในหน้าแก้ไข')}</Button>
      </div>
      {lines.length > 0 && (
        <div className="ai-notes">
          <ul>{lines.map(l => <li key={l.code}>{l.text}{l.where && <span> ({l.where})</span>}</li>)}</ul>
          {(fix || onMore) && <div className="ai-do">
            {fix && <Button icon={copied ? Check : MessageSquareReply} onClick={() => { void copy(fix); }}>{copied ? t('Copied. Paste it into the chat', 'คัดลอกแล้ว เอาไปวางในแชต') : t('Copy a message that asks the AI to fix it', 'คัดลอกข้อความให้ AI แก้')}</Button>}
            {onMore && <Button icon={ClipboardPaste} onClick={onMore}>{t('Paste the rest', 'วางส่วนที่เหลือ')}</Button>}
          </div>}
        </div>
      )}
      <Slides deck={deck} />
    </div>
  );
}

const Slides = ({ deck }: { deck: Deck }) => (
  <ol className="ai-slides">{deck.slides.map((slide, i) => <li key={slide.id}><LazySlide slide={slide} deck={deck} /><span>{i + 1}</span></li>)}</ol>
);
