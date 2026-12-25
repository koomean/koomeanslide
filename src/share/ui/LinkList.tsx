import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { listDecks } from '../../storage/db';
import { confirm, getLang, IconButton, Spinner, t, toast } from '../../ui';
import { listShares, publicThumbUrl, unpublish, type ShareList } from '../client';
import { CopyButton } from './ShareLink';
import { megabytes, shareProblem } from './problems';

export async function askToStop(title: string): Promise<boolean> {
  return confirm({ title: t('Stop sharing “{name}”?', 'หยุดแชร์ “{name}” ไหม', { name: title || t('Untitled', 'ไม่มีชื่อ') }), body: t('The link stops working at once for everyone. The deck on this device stays.', 'ลิงก์จะใช้ไม่ได้ทันทีสำหรับทุกคน งานในเครื่องนี้ยังอยู่'), action: t('Stop sharing', 'หยุดแชร์'), danger: true });
}

/** Every link of this account, also those made on other devices. */
export function LinkList({ currentId, onRemoved }: { currentId: string | undefined; onRemoved(id: string): void }) {
  const [list, setList] = useState<ShareList | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState('');
  useEffect(() => { let on = true; listShares().then(l => { if (on) setList(l); }, e => { if (on) setError(shareProblem(e)); }); return () => { on = false; }; }, []);
  if (error) return <p className="sh-error" role="alert">{error}</p>;
  if (!list) return <Spinner label={t('Loading links', 'กำลังโหลดลิงก์')} />;
  const remove = async (id: string, title: string) => {
    if (!(await askToStop(title))) return;
    setBusy(id);
    try {
      const local = await listDecks().then(decks => decks.find(d => d.share?.id === id)?.id, () => undefined);
      await unpublish(id, local);
      setList(l => { const gone = l?.shares.find(s => s.id === id); return l && { ...l, shares: l.shares.filter(s => s.id !== id), usedBytes: l.usedBytes - (gone?.size ?? 0) }; });
      onRemoved(id);
    } catch (e) { toast(shareProblem(e), { tone: 'error' }); } finally { setBusy(''); }
  };
  return (
    <>
      {!list.shares.length && <p className="ui-hint">{t('You have no links yet.', 'คุณยังไม่มีลิงก์')}</p>}
      <ul className="sh-list">
        {list.shares.map(s => (
          <li key={s.id}>
            <span className="sh-thumb">{s.hasThumb && <img src={publicThumbUrl(s.id)} alt="" loading="lazy" />}</span>
            <span className="sh-name"><a href={s.url} target="_blank" rel="noopener">{s.title || t('Untitled', 'ไม่มีชื่อ')}</a>
              <small>{s.id === currentId ? `${t('This deck', 'งานนี้')} · ` : ''}{new Date(s.updatedAt).toLocaleDateString(getLang() === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · {megabytes(s.size)}</small></span>
            <CopyButton url={s.url} />
            <IconButton icon={Trash2} label={t('Stop sharing', 'หยุดแชร์')} disabled={busy === s.id} onClick={() => { void remove(s.id, s.title); }} />
          </li>
        ))}
      </ul>
      <p className="ui-hint">{t('{used} of {all} is used by everyone on this site.', 'ทุกคนในเว็บนี้ใช้ไปแล้ว {used} จาก {all}', { used: megabytes(list.usedBytes), all: megabytes(list.limitBytes) })}</p>
    </>
  );
}
