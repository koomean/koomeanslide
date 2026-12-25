import { CloudOff, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ShareInfo } from '../model/types';
import { inTime, renderThumb } from '../exporters';
import { getDeckMeta } from '../storage/db';
import { Button, confirm, Dialog, EmptyState, Spinner, Switch, t, toast } from '../ui';
import { useEditor } from '../editor/store';
import { ApiError, checkShare, forgetGone, getMe, publishDeck, signOut, stopCopies, unpublish, updateShare, type Me } from './client';
import { askToStop, LinkList } from './ui/LinkList';
import { isAbort, isUnclear, serviceProblem, shareProblem, type ServiceProblem } from './ui/problems';
import { ShareLink, whatIsUploaded } from './ui/ShareLink';
import { SignIn } from './ui/SignIn';
import './ui/share.css';

export function ShareDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  if (!open) return null;
  return <Body onClose={onClose} />;
}

function Body({ onClose }: { onClose(): void }) {
  const deckId = useEditor(s => s.deck?.id), title = useEditor(s => s.deck?.title ?? ''), deckUpdatedAt = useEditor(s => s.deck?.updatedAt ?? 0);
  const [me, setMe] = useState<Me | null>(null), [problem, setProblem] = useState<ServiceProblem | null>(null);
  const [share, setShare] = useState<ShareInfo | null | undefined>(undefined);
  const [tab, setTab] = useState<'deck' | 'all'>('deck');

  /** Who is signed in, and what the server says about the link. What this device remembers of it is not enough to tell people what they have shared. */
  const look = useCallback(async () => {
    setProblem(null); setMe(null);
    try {
      const known = deckId ? (await getDeckMeta(deckId).catch(() => null))?.share : undefined;
      setShare(known ?? null);
      const answer = await getMe();
      if (deckId && known && answer.user?.canShare) setShare(await checkShare(deckId, known) ?? null);
      setMe(answer);
    } catch (e) { setProblem(serviceProblem(e)); }
  }, [deckId]);
  useEffect(() => { void look(); }, [look]);
  // Being signed out elsewhere shows up as a refused request, so the account is asked for again.
  const failed = (e: unknown) => { if (isAbort(e)) return; if (e instanceof ApiError && (e.code === 'sign-in-required' || e.code === 'not-allowed')) void look(); toast(shareProblem(e), { tone: 'error' }); };

  const user = me?.user ?? null, mayShare = !!user?.canShare, waiting = share === undefined || (!me && !problem);
  return (
    <Dialog open onClose={onClose} width={520} title={tab === 'all' ? t('Your links', 'ลิงก์ของคุณ') : t('Share this deck', 'แชร์งานนี้')}
      description={tab === 'all' ? undefined : t('A copy is uploaded, and anyone with the link can open and play it, without an account.', 'ระบบจะอัปโหลดสำเนา ทุกคนที่มีลิงก์เปิดดูและเล่นได้โดยไม่ต้องมีบัญชี')}
      footer={user && <div className="sh-foot">
        <span className="sh-user">{user.picture && <img src={user.picture} alt="" referrerPolicy="no-referrer" />}{user.name}<button type="button" onClick={() => { signOut().then(() => look(), failed); }}>{t('Sign out', 'ออกจากระบบ')}</button></span>
        {mayShare && <Button variant="ghost" onClick={() => setTab(tab === 'all' ? 'deck' : 'all')}>{tab === 'all' ? t('Back', 'กลับ') : t('All my links', 'ลิงก์ทั้งหมดของฉัน')}</Button>}
      </div>}>
      {waiting ? <Spinner label={t('Checking', 'กำลังตรวจสอบ')} />
        : tab === 'all' && mayShare ? <LinkList currentId={share?.id} onRemoved={id => { if (share?.id === id) setShare(null); }} />
        : <>
          {share && !mayShare && <p className="sh-known">{t('This deck already has a link:', 'งานนี้มีลิงก์อยู่แล้ว:')} <a href={share.url} target="_blank" rel="noopener">{share.url}</a></p>}
          {problem ? <Unavailable problem={problem} onRetry={() => { void look(); }} />
            : !user ? <SignIn clientId={me!.clientId} onSignedIn={() => { void look(); }} />
            : !mayShare ? <NoPermission name={user.name} onRetry={() => { void look(); }} />
            : <DeckShare share={share ?? null} title={title} changed={!!share && deckUpdatedAt > share.deckUpdatedAt} onShare={setShare} onFailed={failed} onUnclear={() => { void look(); }} />}
        </>}
    </Dialog>
  );
}

function Unavailable({ problem, onRetry }: { problem: ServiceProblem; onRetry(): void }) {
  const text: Record<ServiceProblem, [string, string]> = {
    offline: [t('You are offline', 'คุณออฟไลน์อยู่'), t('Sharing needs a connection. You can still download the file and send it yourself.', 'การแชร์ต้องใช้อินเทอร์เน็ต ระหว่างนี้ดาวน์โหลดไฟล์แล้วส่งเองได้')],
    absent: [t('The sharing service can’t be reached', 'ติดต่อบริการแชร์ไม่ได้'), t('Your deck is safe on this device. Try again in a moment, or download the file and send it yourself.', 'งานของคุณยังอยู่ในเครื่องนี้ ลองอีกครั้งในอีกสักครู่ หรือดาวน์โหลดไฟล์แล้วส่งเอง')],
    portal: [t('Accounts can’t be checked right now', 'ตรวจสอบบัญชีไม่ได้ในขณะนี้'), t('Try again in a few minutes. Links that already exist keep working.', 'ลองอีกครั้งในอีกไม่กี่นาที ลิงก์ที่มีอยู่แล้วยังใช้ได้')],
    busy: [t('Too many tries in a short time', 'ลองถี่เกินไป'), t('Wait a few minutes, then try again.', 'รอสักครู่แล้วลองอีกครั้ง')],
  };
  return (
    <EmptyState icon={CloudOff} title={text[problem][0]} action={<Button icon={RotateCw} onClick={onRetry}>{t('Try again', 'ลองอีกครั้ง')}</Button>}>
      {text[problem][1]}
      {import.meta.env.DEV && problem === 'absent' && <><br /><code>/api</code> {t('is not running. Start the worker to test sharing.', 'ยังไม่ทำงาน เปิด worker เพื่อทดสอบการแชร์')}</>}
    </EmptyState>
  );
}

function NoPermission({ name, onRetry }: { name: string; onRetry(): void }) {
  return (
    <div className="sh-sign">
      <p><strong>{t('{name}, this account can’t share yet', '{name} บัญชีนี้ยังแชร์ไม่ได้', { name })}</strong></p>
      <p>{t('The site owner has to give it the “slide” role on koomean.com. After that, check again here.', 'เจ้าของเว็บต้องให้สิทธิ์ “slide” กับบัญชีนี้ใน koomean.com ก่อน แล้วกลับมาตรวจสอบอีกครั้ง')}</p>
      <Button icon={RotateCw} onClick={onRetry}>{t('Check again', 'ตรวจสอบอีกครั้ง')}</Button>
    </div>
  );
}

/** Makes, updates and ends the link of the open deck. */
function DeckShare({ share, title, changed, onShare, onFailed, onUnclear }: { share: ShareInfo | null; title: string; changed: boolean; onShare(s: ShareInfo | null): void; onFailed(e: unknown): void; onUnclear(): void }) {
  const [allow, setAllow] = useState(false), [progress, setProgress] = useState<number | null>(null), [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const upload = async (allowCopy = share?.allowCopy ?? allow) => {
    const deck = useEditor.getState().deck;
    if (!deck) return;
    const control = abort.current = new AbortController();
    let missing = 0;
    setProgress(0);
    try {
      if (share?.allowCopy && !allowCopy) { onShare(await stopCopies(deck.id, share, { signal: control.signal, onProgress: setProgress })); return; }
      const thumb = await inTime(renderThumb(deck, Math.max(0, deck.slides.findIndex(s => !s.hidden)), 960), control.signal);
      control.signal.throwIfAborted();
      const options = { thumb, signal: control.signal, onProgress: setProgress, onMissing: () => { missing++; } };
      onShare(share ? await updateShare(deck, { ...share, allowCopy }, options) : await publishDeck(deck, { ...options, allowCopy }));
      if (missing) toast(t('{n} pictures or fonts are missing on this device or can’t be read, so the link doesn’t have them either.', 'รูปหรือฟอนต์ {n} ไฟล์ไม่มีในเครื่องนี้หรือเปิดอ่านไม่ได้ ลิงก์จึงไม่มีด้วย', { n: missing }), { tone: 'error' });
    } catch (error) {
      let e: unknown = error;
      if (share && e instanceof ApiError && e.code === 'not-found') try { await forgetGone(share.id, deck.id); onShare(null); } catch (why) { e = why; }
      if (!share && isUnclear(e) && !isAbort(e)) toast(t('The connection was lost. If the upload got through, you will find the link under “All my links”.', 'การเชื่อมต่อขาดหาย หากอัปโหลดสำเร็จแล้ว จะเห็นลิงก์ใน “ลิงก์ทั้งหมดของฉัน”'), { tone: 'error' });
      else onFailed(e);
      if (share && isUnclear(e)) onUnclear();
    } finally { if (abort.current === control) { abort.current = null; setProgress(null); } }
  };
  /** What is uploaded depends on this switch, so the file is replaced with it. */
  const changeAllow = async (v: boolean) => {
    if (v && changed && !(await confirm({
      title: t('Update the link as well?', 'อัปเดตลิงก์ด้วยไหม'), action: t('Update and allow copies', 'อัปเดตและให้บันทึกสำเนาได้'),
      body: t('A saved copy includes your speaker notes and hidden slides, so the deck has to be uploaded again. Everyone with the link will then see your latest changes.', 'สำเนาจะมีโน้ตผู้พูดและสไลด์ที่ซ่อนอยู่ด้วย จึงต้องอัปโหลดงานอีกครั้ง หลังจากนั้นทุกคนที่มีลิงก์จะเห็นการแก้ไขล่าสุดของคุณ'),
    }))) return;
    await upload(v);
  };
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { onFailed(e); } finally { setBusy(false); } };

  if (progress !== null) {
    const percent = Math.round(progress * 100);
    return (
      <div className="sh-progress">
        <p>{progress === 0 ? t('Preparing the slides…', 'กำลังเตรียมสไลด์…') : percent < 100 ? t('Uploading, {n}%', 'กำลังอัปโหลด {n}%', { n: percent }) : t('Finishing…', 'ใกล้เสร็จแล้ว…')}</p>
        <progress max={100} value={progress === 0 ? undefined : percent} aria-label={t('Upload', 'อัปโหลด')} />
        <Button disabled={progress === 1} onClick={() => abort.current?.abort()}>{t('Cancel', 'ยกเลิก')}</Button>
      </div>
    );
  }
  if (!share) {
    return (
      <div className="sh-start">
        <Switch label={t('Let people save a copy', 'ให้ผู้อื่นบันทึกสำเนาได้')} hint={t('They can open it in their own editor. Your deck does not change.', 'เปิดแก้ไขเป็นของตัวเองได้ งานของคุณไม่เปลี่ยน')} checked={allow} onChange={setAllow} />
        <p className="ui-hint">{whatIsUploaded(allow)} {t('Later changes stay private until you update the link.', 'การแก้ไขหลังจากนี้จะยังไม่เผยแพร่จนกว่าคุณจะอัปเดตลิงก์')}</p>
        <Button variant="primary" block onClick={() => { void upload(); }}>{t('Upload and make a link', 'อัปโหลดและสร้างลิงก์')}</Button>
      </div>
    );
  }
  const deckId = useEditor.getState().deck?.id;
  return (
    <ShareLink share={share} title={title} changed={changed} busy={busy} onUpdate={() => { void upload(); }}
      onAllow={v => { void changeAllow(v); }}
      onStop={() => { void run(async () => { if (await askToStop(title)) { await unpublish(share.id, deckId); onShare(null); toast(t('The link no longer works.', 'ลิงก์ใช้ไม่ได้แล้ว')); } }); }} />
  );
}
