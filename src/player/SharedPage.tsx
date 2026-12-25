import { CopyPlus, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { navigate } from 'wouter/use-browser-location';
import { Mount } from '../home/Mount';
import { AssetProvider } from '../render/assets';
import { publicThumbUrl } from '../share/client';
import { beginDrawing, gotStuck } from '../storage/drawing';
import { StorageError } from '../storage/errors';
import { importDeckFile } from '../storage/file';
import { Button, EmptyState, formatDate, t, toast } from '../ui';
import { run, type Command } from './commands';
import { canFullscreen, enterFullscreen, isFullscreen, leaveFullscreen, useWakeLock } from './fullscreen';
import { InkStore } from './ink';
import { useController, useTitle } from './PlayPage';
import { type SharedProblem, type SharedShow, useSharedDeck } from './sharedDeck';
import { ShowSurface } from './ShowSurface';
import { StillSlide } from './StillSlide';
import './shared.css';

/** /s/:id : a presentation someone shared by link. It starts with a click, so it can fill the screen. */
export default function SharedPage({ id }: { id: string }) {
  const state = useSharedDeck(id), { info } = state, [playing, setPlaying] = useState(false), [copying, setCopying] = useState(false);
  const title = info?.title || t('Untitled', 'ไม่มีชื่อ');
  useTitle(info ? title : t('Shared presentation', 'งานนำเสนอที่แชร์'));
  const stop = useCallback(() => { setPlaying(false); void leaveFullscreen(); }, []);
  if (state.status === 'failed') return <Problem problem={state.problem} onRetry={state.retry} />;
  if (state.status === 'ready' && playing) return <Playing show={state.show} onExit={stop} />;

  const ready = state.status === 'ready' ? state.show : null, percent = state.status === 'loading' ? Math.round(state.part * 100) : 100;
  const start = () => {
    if (canFullscreen() && !isFullscreen()) void enterFullscreen();
    setPlaying(true);
  };
  const copy = async () => {
    if (!ready) return;
    setCopying(true);
    try {
      const deck = await importDeckFile(ready.file);
      navigate(`/edit/${deck.id}`);
    } catch (e) {
      setCopying(false);
      toast(e instanceof StorageError && e.code === 'quota'
        ? t('There is no room left in this browser. Delete old presentations, then try again.', 'พื้นที่ในเบราว์เซอร์เต็ม ลบงานเก่าแล้วลองใหม่')
        : t('The copy could not be saved. Check that this browser allows site data, then try again.', 'บันทึกสำเนาไม่ได้ ตรวจว่าเบราว์เซอร์อนุญาตให้เก็บข้อมูลเว็บไซต์ แล้วลองใหม่'), { tone: 'error' });
    }
  };
  return (
    <main className="pl-s">
      <Mount className="pl-s-mount" size={ready?.deck.size ?? { w: 16, h: 9 }} title={<h1 className={title.length > 46 ? 'is-long' : ''}>{info ? title : ''}</h1>}
        stamp={info ? formatDate(info.updatedAt) : ''} stampEnd={ready ? t('{n} slides', '{n} สไลด์', { n: ready.deck.slides.filter(s => !s.hidden).length || 1 }) : ''}>
        {ready ? <StartPicture id={id} show={ready} /> : info && <LinkPicture id={id} />}
      </Mount>
      {info?.author && <p className="pl-s-author">{t('Shared by {name}', 'แชร์โดย {name}', { name: info.author })}</p>}
      <div className="pl-s-actions">
        <Button variant="primary" size="l" icon={Play} disabled={!ready} onClick={start}>{ready ? t('Start', 'เริ่ม') : t('Loading {n}%', 'กำลังโหลด {n}%', { n: percent })}</Button>
        {info?.allowCopy && <Button size="l" icon={CopyPlus} disabled={!ready || copying} onClick={() => void copy()}>{t('Edit a copy', 'แก้ไขสำเนา')}</Button>}
      </div>
      <progress className="pl-s-progress" max={100} value={percent} hidden={!!ready} aria-label={t('Loading the presentation', 'กำลังโหลดงานนำเสนอ')} />
      <a className="pl-s-made" href="/">{t('Made with Koo Mean Slide', 'สร้างด้วย Koo Mean Slide')}</a>
    </main>
  );
}

const LinkPicture = ({ id }: { id: string }) => <img src={publicThumbUrl(id)} alt="" onError={e => { e.currentTarget.hidden = true; }} />;

/** The first slide. When it froze this page on an earlier visit the small picture stays instead, and the slides are drawn only once someone starts them. */
function StartPicture({ id, show: { deck, assets } }: { id: string; show: SharedShow }) {
  const done = useMemo(() => (gotStuck(`s-${id}`) ? null : beginDrawing(`s-${id}`)), [id]);
  // The browser draws the pictures a little after the page says they are there.
  useEffect(() => { if (!done) return; const timer = setTimeout(done, 3000); return () => { clearTimeout(timer); done(); }; }, [done]);
  if (!done) return <LinkPicture id={id} />;
  return <AssetProvider value={assets}><StillSlide slide={deck.slides.find(s => !s.hidden) ?? deck.slides[0]} deck={deck} /></AssetProvider>;
}

function Playing({ show, onExit }: { show: SharedShow; onExit(): void }) {
  const controller = useController(show.deck, controllerStart(show)), ink = useMemo(() => new InkStore(), []);
  useWakeLock();
  const onCommand = useCallback((command: Command) => { if (run(controller, command) === 'exit') onExit(); }, [controller, onExit]);
  return <ShowSurface controller={controller} assets={show.assets} ink={ink} onCommand={onCommand} onExit={onExit} />;
}
/** A shared deck starts at its first slide that is not hidden. */
const controllerStart = ({ deck }: SharedShow): number => Math.max(0, deck.slides.findIndex(s => !s.hidden));

function Problem({ problem, onRetry }: { problem: SharedProblem; onRetry(): void }) {
  const [title, text] = {
    gone: [t('This link does not work any more', 'ลิงก์นี้ใช้ไม่ได้แล้ว'), t('The owner may have turned it off, or the address is not complete. Ask them for a new link.', 'เจ้าของอาจปิดการแชร์ หรือลิงก์ไม่ครบ ลองขอลิงก์ใหม่จากเจ้าของ')],
    offline: [t('No connection', 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต'), t('Check the internet connection, then try again.', 'ตรวจการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง')],
    busy: [t('Too many people are opening this at once', 'มีคนเปิดพร้อมกันมากเกินไป'), t('Wait a minute, then try again.', 'รอสัก 1 นาที แล้วลองอีกครั้ง')],
    newer: [t('Made with a newer version', 'สร้างด้วยเวอร์ชันที่ใหม่กว่า'), t('Reload this page to get the latest version of the app.', 'โหลดหน้านี้ใหม่เพื่อใช้แอปเวอร์ชันล่าสุด')],
    damaged: [t('This presentation is damaged', 'ไฟล์งานนำเสนอเสียหาย'), t('It cannot be opened. Ask the owner to share it again.', 'เปิดไม่ได้ ลองขอให้เจ้าของแชร์ใหม่อีกครั้ง')],
    failed: [t('The presentation could not be loaded', 'โหลดงานนำเสนอไม่ได้'), t('Something went wrong on the way. Try again in a moment.', 'เกิดข้อผิดพลาดระหว่างโหลด ลองอีกครั้งในอีกสักครู่')],
  }[problem];
  const again = problem === 'newer' ? () => location.reload() : onRetry;
  return (
    <div className="app-loading">
      <EmptyState title={title} action={problem === 'gone' || problem === 'damaged'
        ? <Button onClick={() => location.assign('/')}>{t('Make your own slides', 'สร้างสไลด์ของคุณเอง')}</Button>
        : <Button variant="primary" onClick={again}>{problem === 'newer' ? t('Reload', 'โหลดใหม่') : t('Try again', 'ลองอีกครั้ง')}</Button>}>{text}</EmptyState>
    </div>
  );
}
