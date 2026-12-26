import { ArrowLeft, Check, ClipboardPaste, Copy, ExternalLink, FileDown, FolderOpen, ImageOff, MessageSquareReply, Pencil, Play, RotateCw, Trash2 } from 'lucide-react';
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
import { AssetProvider } from '../render/assets';
import { useDeckAssets } from '../render/useDeck';
import { peekDeck, requestPersistence, saveDeck } from '../storage/db';
import { drawCover } from '../home/cover';
import { beginDrawing, gotStuck } from '../storage/drawing';
import { Button, getLang, Segmented, Spinner, t, toast, useCoarse } from '../ui';
import { fixMessage } from './issues';
import { deckFromAnswer, goesOn, hasSlides, type AiResult, type Photo, type PhotoPlace } from './index';
import { PhotoPicker, Thumb } from './PhotoPicker';
import { promptFor, type Pictures } from './prompt';
import { StylePicker } from './StylePicker';
import '../home/home.css';
import './ai.css';

const CHATS: [name: string, url: string][] = [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new'], ['Gemini', 'https://gemini.google.com/app'], ['Copilot', 'https://copilot.microsoft.com/']];
const COUNTS = ['0', '5', '10', '15', '20'] as const;
type Lang = 'th' | 'en';

interface Kept {
  topic: string; audience: string; count: (typeof COUNTS)[number]; lang: Lang; style: string; pictures: Pictures; answer: string;
  /** the photos somebody chose, by the key of their place */
  picked: Record<string, Photo | null>;
  /** the deck this answer has already become */
  deck?: Id;
  /** left for a show or the editor, so coming back leads to the slides again */
  away?: boolean;
}
const STORE = 'ks-make-with-ai', FRESH: Omit<Kept, 'lang'> = { topic: '', audience: '', count: '10', style: '', pictures: 'both', answer: '', picked: {} };
/** What was typed is still there after a trip to the editor, a show or a reload of the tab. */
function remembered(): Kept {
  const fresh: Kept = { ...FRESH, lang: getLang() };
  try { return { ...fresh, ...JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Partial<Kept> }; } catch { return fresh; }
}
/** An answer full of pictures does not fit into what a tab may keep. The page works without it. */
const MOST_KEPT = 2_000_000;
function remember(kept: Kept): void {
  try { sessionStorage.setItem(STORE, JSON.stringify(kept.answer.length > MOST_KEPT ? { ...kept, answer: '', deck: undefined } : kept)); } catch { /* the page works without it */ }
}
/** By this name an answer that never came to an end is known on the next visit. */
const READING = 'ai-answer';

const calm = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** What is on the screen. While a changed answer is being read, the slides from before stay. */
interface Reading { busy: boolean; result?: AiResult; problem?: Problem; photos?: { done: number; all: number }; stuck?: boolean }

export default function AiPage() {
  const [kept, setKept] = useState(remembered), latest = useRef(kept);
  // Written at once, because the page may be left right after.
  const set = useCallback((over: Partial<Kept>) => { latest.current = { ...latest.current, ...over }; remember(latest.current); setKept(latest.current); }, []);
  useEffect(() => { document.title = `${t('Make slides with AI', 'ให้ AI ทำสไลด์')} · Koo Mean Slide`; }, []);
  /** The slides come into view once they are ready, if somebody just brought an answer or comes back from a show. */
  const arrive = useRef<'' | 'answer' | 'back'>(kept.away ? 'back' : '');
  useEffect(() => { if (latest.current.away) set({ away: undefined }); }, [set]);

  const setAnswer = useCallback((answer: string) => set({ answer, deck: undefined, ...(!answer.trim() && { picked: {} }) }), [set]);
  /** An answer that came in one piece, from a file or the clipboard. Further parts of a long one go below the first. */
  const bring = useCallback((text: string, more = false) => {
    const before = latest.current.answer, adds = more || (hasSlides(before) && goesOn(text) && !before.includes(text.trim()));
    arrive.current = 'answer';
    setAnswer(adds ? `${before}\n\n${text}` : text);
    if (adds && !more) toast(t('Added below the part that was there.', 'ต่อท้ายส่วนที่มีอยู่แล้ว'));
  }, [setAnswer]);
  const take = useCallback(async (file: File) => {
    const head = await file.slice(0, 5).text().catch(() => '');
    // A finished presentation of any kind is opened the usual way.
    if (head.startsWith('PK') || head.startsWith('%PDF') || !/\.(kslide|json|txt|md)$/i.test(file.name)) { void openAndEdit(file); return; }
    bring(await file.text());
    document.getElementById('ai-answer')?.scrollIntoView({ block: 'start', behavior: calm() });
  }, [bring]);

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
        <Bring kept={kept} set={set} arrive={arrive} onAnswer={setAnswer} onBring={bring} onFile={take} />
      </main>
    </div>
  );
}

function Step({ n, id, title, children }: { n: number; id: string; title: string; children: React.ReactNode }) {
  return <section className="ai-step" id={id} aria-labelledby={`${id}-t`}><h2 id={`${id}-t`}><span aria-hidden>{n}</span>{title}</h2><div>{children}</div></section>;
}

/* ------------------------------------------------------ 1: what it is about */

const pictureChoices = (): { value: Pictures; label: string; hint: string }[] => [
  { value: 'both', label: t('Photos and drawings', 'รูปถ่ายและภาพวาด'), hint: t('Photos of real things, and drawings of what a photo cannot show', 'รูปถ่ายของจริง และภาพวาดอธิบายสิ่งที่รูปถ่ายบอกไม่ได้') },
  { value: 'photos', label: t('Photos only', 'รูปถ่ายอย่างเดียว'), hint: t('The AI names what to show, and this site finds free photos', 'AI บอกว่าอยากได้รูปอะไร แล้วเว็บนี้หารูปฟรีมาใส่') },
  { value: 'drawings', label: t('Drawings only', 'ภาพวาดอย่างเดียว'), hint: t('Drawn by the AI. Larger AIs draw better', 'AI วาดเอง AI ตัวใหญ่จะวาดได้สวยกว่า') },
  { value: 'none', label: t('No pictures', 'ไม่ใส่ภาพ'), hint: t('Icons, charts and diagrams only', 'มีแค่ไอคอน กราฟ และแผนภาพ') },
];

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
      <h3 id="ai-pictures">{t('Pictures', 'ภาพประกอบ')}</h3>
      <div className="ai-choices" role="radiogroup" aria-labelledby="ai-pictures">
        {pictureChoices().map(({ value, label, hint }) => (
          <label key={value} className="ai-choice"><input type="radio" name="ai-pictures" checked={kept.pictures === value} onChange={() => set({ pictures: value, deck: undefined })} /><span><strong>{label}</strong>{hint}</span></label>
        ))}
      </div>
      <h3>{t('Style', 'สไตล์')}</h3>
      <StylePicker value={kept.style} onChange={style => set({ style, deck: undefined })} />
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
  const { topic, audience, count, lang, style, pictures } = kept, [copied, copy] = useCopied(), [shown, setShown] = useState(false), whole = useRef<HTMLTextAreaElement>(null);
  const prompt = useMemo(() => promptFor({ topic, audience, count: Number(count), language: lang === 'th' ? 'Thai' : 'English', style, pictures }), [topic, audience, count, lang, style, pictures]);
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

function useReading({ answer, style, pictures, picked }: Kept): [Reading, again: () => void] {
  const [reading, setReading] = useState<Reading>(() => ({ busy: false, stuck: gotStuck(READING) })), [round, setRound] = useState(0), before = useRef(''), photos = pictures === 'both' || pictures === 'photos';
  useEffect(() => {
    if (!answer.trim()) { before.current = ''; setReading({ busy: false }); return; }
    // An answer that froze the page last time is not read again unless somebody asks for it.
    if (!round && !before.current && gotStuck(READING)) { setReading({ busy: false, stuck: true }); return; }
    let here = true, finished: (() => void) | undefined;
    const same = before.current === answer;
    before.current = answer;
    // Other photos or colours change the slides that are there. Another answer may be about something else.
    setReading(r => ({ busy: true, ...(same && { result: r.result }) }));
    // Typing and pasting in pieces should not build a deck for every key.
    const timer = window.setTimeout(() => {
      finished = beginDrawing(READING);
      deckFromAnswer(answer, { style, photos, picked, onPhotos: (done, all) => { if (here) setReading(r => ({ ...r, photos: { done, all } })); } }).then(result => { if (here) setReading({ busy: false, result }); }, error => {
        if (!here) return;
        const code = (error as { code?: unknown }).code;
        setReading({ busy: false, problem: code === 'empty'
          ? { title: t('There are no slides in this text', 'ไม่พบสไลด์ในข้อความนี้'), body: t('Copy the whole answer, including the block of code, and paste it again. If the AI only talked about the slides, tell it: “Send the complete JSON file.”', 'คัดลอกคำตอบทั้งหมดรวมถึงกล่องโค้ดแล้ววางอีกครั้ง ถ้า AI แค่อธิบายแต่ไม่ได้ส่งไฟล์มา ให้บอกว่า “ส่งไฟล์ JSON ฉบับเต็มมาเลย”') }
          : code === 'instructions' ? { title: t('These are the instructions, not the answer', 'นี่คือคำสั่งสำหรับ AI ยังไม่ใช่คำตอบ'), body: t('Paste them into the chat of an AI first. Then copy what it answers and bring that here.', 'เอาไปวางในแชตของ AI ก่อน แล้วคัดลอกคำตอบที่ได้กลับมาวางตรงนี้') }
          : problemOf(error, t('the answer', 'คำตอบ')) });
      }).finally(() => finished?.());
    }, same ? 0 : 250);
    return () => { here = false; clearTimeout(timer); finished?.(); };
  }, [answer, style, photos, picked, round]);
  return [reading, useCallback(() => setRound(n => n + 1), [])];
}

interface BringProps { kept: Kept; set(over: Partial<Kept>): void; arrive: React.RefObject<'' | 'answer' | 'back'>; onAnswer(text: string): void; onBring(text: string, more?: boolean): void; onFile(file: File): void }
function Bring({ kept, set, arrive, onAnswer, onBring, onFile }: BringProps) {
  const { answer } = kept, picker = useRef<HTMLInputElement>(null), field = useRef<HTMLTextAreaElement>(null), made = useRef<HTMLDivElement>(null), touch = useCoarse(), [reading, again] = useReading(kept), { result, problem, busy, photos } = reading;
  const cut = result?.issues.some(i => i.code === 'cut');
  useEffect(() => {
    if (!result || busy || !arrive.current) return;
    made.current?.scrollIntoView({ block: 'start', behavior: arrive.current === 'back' ? 'auto' : calm() });
    if (arrive.current === 'back') made.current?.querySelector('button')?.focus({ preventScroll: true });
    arrive.current = '';
  }, [result, busy, arrive]);
  const paste = async (more: boolean) => {
    const text = await navigator.clipboard.readText().catch(() => null);
    if (text === null) { field.current?.focus(); toast(touch ? t('Press and hold in the box below, then choose Paste.', 'กดค้างในช่องด้านล่างแล้วเลือกวาง') : t('Press Ctrl+V or ⌘V to paste into the box below.', 'กด Ctrl+V หรือ ⌘V เพื่อวางในช่องด้านล่าง')); return; }
    if (!text.trim()) { toast(t('There is no text to paste. Copy the answer of the AI first.', 'ยังไม่มีข้อความให้วาง คัดลอกคำตอบของ AI ก่อน')); return; }
    onBring(text, more);
  };
  const pick = (place: PhotoPlace, photo: Photo | null) => set({ picked: { ...kept.picked, [place.key]: photo }, deck: undefined });
  return (
    <Step n={3} id="ai-answer" title={t('Bring the answer back', 'เอาคำตอบกลับมาใส่ที่นี่')}>
      <div className="ai-do">
        <Button variant={answer ? 'secondary' : 'primary'} size="l" icon={FolderOpen} onClick={() => picker.current?.click()}>{t('Choose the .kslide file', 'เลือกไฟล์ .kslide')}</Button>
        <Button size="l" icon={ClipboardPaste} onClick={() => { void paste(false); }}>{t('Paste the answer', 'วางคำตอบ')}</Button>
        {answer && <Button size="l" variant="ghost" icon={Trash2} onClick={() => onAnswer('')}>{t('Clear', 'ล้าง')}</Button>}
        {/* No list of types: phones grey out .kslide files when there is one. */}
        <input ref={picker} type="file" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(file); }} />
      </div>
      <p>{t('If the AI made a file, choose it. If it answered with a block of code, copy all of it and paste it. A long answer may come in parts: bring them one after the other.', 'ถ้า AI ให้ไฟล์มา กดเลือกไฟล์ ถ้าตอบเป็นกล่องโค้ด คัดลอกทั้งหมดมาวาง ถ้าคำตอบยาวจนมาหลายส่วน ให้เอามาใส่ทีละส่วนตามลำดับ')}</p>
      <textarea ref={field} className="ui-text ai-code" rows={answer ? 4 : 3} spellCheck={false} value={answer.length > MOST_SHOWN ? `${answer.slice(0, MOST_SHOWN)}…` : answer} readOnly={answer.length > MOST_SHOWN} onChange={e => onAnswer(e.target.value)} aria-label={t('The answer of the AI', 'คำตอบของ AI')} placeholder='{ "format": "kslide-ai", "slides": [ … ] }' />
      <div aria-live="polite">
        {busy && <Spinner label={photos ? t('Looking for photos, {n} of {all}', 'กำลังหารูป {n} จาก {all}', { n: photos.done, all: photos.all }) : t('Laying out the slides', 'กำลังจัดหน้าสไลด์')} />}
        {result && !busy && <span className="ai-quiet">{t('{n} slides are ready', '{n} สไลด์พร้อมแล้ว', { n: result.deck.slides.length })}</span>}
        {problem && <div className="ai-problem" role="alert"><strong>{problem.title}</strong><p>{problem.body}</p></div>}
        {reading.stuck && <div className="ai-problem" role="alert"><strong>{t('This answer did not finish last time', 'ครั้งก่อนอ่านคำตอบนี้ไม่จบ')}</strong><p>{t('It may be very large. Try again, or clear it and bring another one.', 'อาจเพราะมีขนาดใหญ่มาก ลองอีกครั้ง หรือล้างแล้วเอาคำตอบอื่นมาใส่')}</p><Button icon={RotateCw} onClick={again}>{t('Try again', 'ลองอีกครั้ง')}</Button></div>}
      </div>
      <div ref={made} className="ai-arrive">
        {result && <Made result={result} waiting={busy} deckId={kept.deck} onKept={deck => set({ deck })} onLeave={() => set({ away: true })} onPick={pick} onAgain={again} onMore={cut ? () => { void paste(true); } : undefined} />}
      </div>
    </Step>
  );
}
/** A field with more in it makes phones slow. */
const MOST_SHOWN = 400_000;

interface MadeProps { result: AiResult; waiting: boolean; deckId?: Id; onKept(id: Id): void; onLeave(): void; onPick(place: PhotoPlace, photo: Photo | null): void; onAgain(): void; onMore?(): void }
function Made({ result: { deck, issues, places }, waiting, deckId, onKept, onLeave, onPick, onAgain, onMore }: MadeProps) {
  const [busy, setBusy] = useState(false), [copied, copy] = useCopied(), [choosing, setChoosing] = useState<PhotoPlace | null>(null), fix = fixMessage(issues), count = deck.slides.length, offline = issues.some(i => i.code === 'photos-offline');
  const lines = groupNotes(issues, count).flatMap(g => g.lines);
  /** The deck in storage. An answer that was opened before leads to the same deck again, with everything changed since. */
  const keep = async (): Promise<Id | null> => {
    setBusy(true);
    try {
      if (!deckId || !await peekDeck(deckId)) {
        await saveDeck(deck);
        void requestPersistence(); void drawCover(deck);
        onKept(deck.id);
        deckId = deck.id;
      }
      onLeave();
      return deckId;
    } catch (error) { console.error(error); toast(problemOf(error, deck.title).body, { tone: 'error' }); return null; } finally { setBusy(false); }
  };
  return (
    <div className="ai-made" aria-busy={waiting}>
      <h3>{deck.title || t('Your slides', 'สไลด์ของคุณ')} <span>{t('{n} slides', '{n} สไลด์', { n: count })}</span></h3>
      <div className="ai-do">
        <Button variant="primary" size="l" icon={Play} disabled={busy || waiting} onClick={() => { void keep().then(id => { if (id) present({ deckId: id, slide: 0, console: false }); }); }}>{t('Present now', 'นำเสนอเลย')}</Button>
        <Button size="l" icon={Pencil} disabled={busy || waiting} onClick={() => { void keep().then(id => { if (id) navigate(`/edit/${id}`); }); }}>{t('Open in the editor', 'เปิดในหน้าแก้ไข')}</Button>
      </div>
      {lines.length > 0 && (
        <div className="ai-notes">
          <ul>{lines.map(l => <li key={l.code}>{l.text}{l.where && <span> ({l.where})</span>}</li>)}</ul>
          {(fix || onMore || offline) && <div className="ai-do">
            {offline && <Button icon={RotateCw} disabled={waiting} onClick={onAgain}>{t('Look for photos again', 'หารูปอีกครั้ง')}</Button>}
            {fix && <Button icon={copied ? Check : MessageSquareReply} onClick={() => { void copy(fix); }}>{copied ? t('Copied. Paste it into the chat', 'คัดลอกแล้ว เอาไปวางในแชต') : t('Copy a message that asks the AI to fix it', 'คัดลอกข้อความให้ AI แก้')}</Button>}
            {onMore && <Button icon={ClipboardPaste} onClick={onMore}>{t('Paste the rest', 'วางส่วนที่เหลือ')}</Button>}
          </div>}
        </div>
      )}
      {places.length > 0 && (
        <section className="ai-places" aria-labelledby="ai-places">
          <h4 id="ai-places">{t('Photos. Press one to change it', 'รูปถ่าย กดที่รูปเพื่อเปลี่ยน')}</h4>
          <ul>{places.map(place => (
            <li key={place.key}><button type="button" disabled={waiting} aria-label={t('Photo on slide {n}: {words}', 'รูปในสไลด์ที่ {n}: {words}', { n: place.slide, words: place.words })} onClick={() => setChoosing(place)}><span className="ai-photo">{place.photo ? <Thumb photo={place.photo} /> : <ImageOff size={20} strokeWidth={1.6} aria-hidden />}</span><span>{t('Slide {n}', 'สไลด์ {n}', { n: place.slide })}</span></button></li>
          ))}</ul>
        </section>
      )}
      <Slides deck={deck} />
      {choosing && <PhotoPicker place={choosing} onClose={() => setChoosing(null)} onPick={photo => { setChoosing(null); if (photo?.page !== choosing.photo?.page || !photo) onPick(choosing, photo); }} />}
    </div>
  );
}

function Slides({ deck }: { deck: Deck }) {
  return (
    <AssetProvider value={useDeckAssets(deck)}>
      <ol className="ai-slides">{deck.slides.map((slide, i) => <li key={i}><LazySlide slide={slide} deck={deck} /><span>{i + 1}</span></li>)}</ol>
    </AssetProvider>
  );
}
