import { ChevronLeft, ChevronRight, Ellipsis, LayoutGrid, MonitorUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearch } from 'wouter';
import type { Deck } from '../model/types';
import { AssetProvider } from '../render/assets';
import { useDeckAssets } from '../render/useDeck';
import { applyAppearance, Button, Menu, type MenuItem, t, usePhone } from '../ui';
import { AudienceBar } from './AudienceBar';
import { audienceWindow, fillAudienceScreen, openAudience } from './audienceWindow';
import { recallConsole } from './consoleMemory';
import { ConsoleNotes } from './ConsoleNotes';
import { ConsoleStage } from './ConsoleStage';
import { ConsoleTimer } from './ConsoleTimer';
import { focusedByKeyboard, keyIsForButton } from './focus';
import { canFullscreen, enterFullscreen, isFullscreen, leaveFullscreen, useWakeLock } from './fullscreen';
import { JumpGrid } from './JumpGrid';
import { keyReader } from './keys';
import { DeckProblem, useController, useTitle } from './PlayPage';
import { setReduceMotion, useReduceMotion } from './preferences';
import { leaveShow } from './present';
import { StillSlide } from './StillSlide';
import { defaultBrush, ToolPalette } from './ToolPalette';
import { useConsole } from './useConsole';
import type { Brush } from './useInkTool';
import { useStoredDeck } from './useStoredDeck';
import './console.css';

/** /console/:id : what the person presenting sees, while the audience window shows only the slide. */
export default function ConsolePage({ id }: { id: string }) {
  const stored = useStoredDeck(id), slide = Math.max(0, (parseInt(new URLSearchParams(useSearch()).get('slide') ?? '1', 10) || 1) - 1);
  useDimRoom();
  if (stored.status !== 'ready') return <DeckProblem stored={stored} id={id} />;
  return <Console deck={stored.deck} slide={slide} />;
}

/** Dark whatever the app's appearance is, menus included, and still dark when the device changes its own at sunset. */
function useDimRoom(): void {
  useEffect(() => {
    const root = document.documentElement, dim = () => { if (root.dataset.theme !== 'dark') root.dataset.theme = 'dark'; };
    dim();
    const watch = new MutationObserver(dim);
    watch.observe(root, { attributeFilter: ['data-theme'] });
    return () => { watch.disconnect(); applyAppearance(); };
  }, []);
}

function Console({ deck: stored, slide: start }: { deck: Deck; slide: number }) {
  const controller = useController(stored, start, false, made => { const memory = recallConsole(stored.id); if (memory) made.apply(memory.snapshot); });
  const quit = useCallback(() => { void leaveFullscreen(); leaveShow(stored.id); }, [stored.id]);
  const { deck } = controller, show = useConsole(stored, controller, quit), assets = useDeckAssets(deck);
  useSyncExternalStore(controller.subscribe, controller.getState);
  const [brush, setBrush] = useState<Brush>({ tool: null, color: '' }), [grid, setGrid] = useState(false), [digits, setDigits] = useState('');
  const calm = useReduceMotion(), phone = usePhone(), { slide, index, step, stepCount } = controller, { screen, ended } = controller.getState();
  useWakeLock();
  useTitle(t('{title} – presenter', '{title} – ผู้นำเสนอ', { title: stored.title || t('Untitled', 'ไม่มีชื่อ') }));

  const { command, draw, point, end } = show;
  const leave = useCallback(() => { end(); quit(); }, [end, quit]);
  const open = useCallback(() => void openAudience(stored.id, controller.index), [stored.id, controller]);
  const pick = useCallback((next: Brush) => { setBrush(next); if (next.tool !== 'laser') point(null); }, [point]);
  const fill = useCallback(() => {
    if (audienceWindow()) fillAudienceScreen();
    else if (isFullscreen()) void leaveFullscreen();
    else void enterFullscreen();
  }, []);

  const latest = useRef({ grid, brush, slideId: slide.id });
  latest.current = { grid, brush, slideId: slide.id };
  useEffect(() => {
    const read = keyReader(() => controller.deck.slides.length);
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current, target = e.target instanceof HTMLElement ? e.target : null;
      if (now.grid || document.querySelector('.ui-menu, .ui-popover') || target?.closest('input, textarea')) return;
      if (keyIsForButton(e)) return;
      // Long notes scroll with the up and down keys once Tab has brought someone there.
      const notes = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? focusedByKeyboard(target)?.closest('.pl-c-notes-text') : null;
      if (notes && notes.scrollHeight > notes.clientHeight) return;
      const result = read(e);
      setDigits(result && 'digits' in result ? result.digits : '');
      if (!result) return;
      e.preventDefault();
      e.stopPropagation();
      if ('command' in result) { command(result.command); return; }
      if (!('action' in result)) return;
      switch (result.action) {
        case 'fullscreen': fill(); break;
        case 'grid': setGrid(true); break;
        case 'pen': case 'highlighter': case 'laser': { const { action } = result; point(null); setBrush(b => defaultBrush(b.tool === action ? null : action, b)); break; }
        case 'clear': draw({ op: 'clear', slideId: now.slideId }); break;
        case 'undo': draw({ op: 'undo', slideId: now.slideId }); break;
        // Escape only puts a tool away. Ending a talk by a stray key would be worse than having to click.
        case 'exit': if (now.brush.tool) { point(null); setBrush(b => ({ ...b, tool: null })); } break;
      }
    };
    // Before anything on the page: a menu button would open at a key that is meant for the show, and a menu that a key has just
    // closed would be gone before it could be seen here.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [controller, command, draw, point, fill]);

  const following = controller.following(), preceding = controller.preceding();
  const upcoming = ended ? null : step < stepCount ? { slide, step: step + 1, label: t('After the next click', 'หลังคลิกถัดไป') }
    : following === null ? null : { slide: deck.slides[following], step: 0, label: t('Next: slide {n}', 'ถัดไป: สไลด์ {n}', { n: following + 1 }) };
  const shown = useMemo(() => controller.visible().length, [controller, deck]), hidden = deck.slides.length - shown;
  const more: MenuItem[] = [
    { label: t('Open audience window', 'เปิดหน้าต่างผู้ชม'), icon: MonitorUp, disabled: show.audience === 'open', onSelect: open },
    ...(canFullscreen() ? [{ label: t('This window in full screen', 'แสดงหน้าต่างนี้เต็มจอ'), onSelect: () => void (isFullscreen() ? leaveFullscreen() : enterFullscreen()) }] : []),
    { type: 'separator' },
    { label: t('First slide', 'สไลด์แรก'), shortcut: 'Home', onSelect: () => command({ do: 'first' }) },
    { label: t('Last slide', 'สไลด์สุดท้าย'), shortcut: 'End', onSelect: () => command({ do: 'last' }) },
    { type: 'separator' },
    { label: t('Show without motion', 'แสดงโดยไม่เคลื่อนไหว'), checked: calm, onSelect: () => setReduceMotion(!calm) },
  ];

  return (
    <div className="pl-console" data-slide={index + 1} data-step={step}>
      <header className="pl-c-head">
        <h1>{stored.title || t('Untitled', 'ไม่มีชื่อ')}</h1>
        <ConsoleTimer timer={show.timer} onTimer={show.setTimer} />
        <div className="pl-c-head-end">
          {!phone && <AudienceButton show={show} onOpen={open} />}
          <Menu align="end" items={more} trigger={<button type="button" className="pl-btn" aria-label={t('More', 'เพิ่มเติม')}><Ellipsis size={20} /></button>} />
          <Button variant="secondary" onClick={leave}>{t('End', 'จบ')}</Button>
        </div>
      </header>
      <AudienceBar status={show.audience} filled={show.filled} onOpen={open} />

      <ConsoleStage deck={deck} controller={controller} assets={assets} show={show} brush={brush} />
      <div className="pl-c-where" aria-live="polite">
        <span>{t('Slide {n} of {m}', 'สไลด์ {n} จาก {m}', { n: index + 1, m: deck.slides.length })}{hidden > 0 && <small> {t('({n} hidden)', '(ซ่อน {n})', { n: hidden })}</small>}</span>
        {digits ? <strong>{t('Slide {n}, then Enter', 'สไลด์ {n} แล้วกด Enter', { n: digits })}</strong> : <Steps step={step} count={stepCount} />}
      </div>

      <AssetProvider value={assets}>
        <div className="pl-c-bar">
          <button type="button" className="pl-c-back" disabled={preceding === null && step === 0} onClick={() => command({ do: 'previous' })} aria-label={t('Previous', 'ก่อนหน้า')}>
            <ChevronLeft size={22} />
            {!phone && preceding !== null && <span className="pl-c-thumb"><StillSlide slide={deck.slides[preceding]} deck={deck} /></span>}
          </button>
          <button type="button" className="pl-c-forth" onClick={() => command({ do: 'next' })}>{t('Next', 'ถัดไป')}<ChevronRight size={22} /></button>
          <div className="pl-c-tools">
            <button type="button" className="pl-btn" aria-label={t('All slides', 'สไลด์ทั้งหมด')} title={`${t('All slides', 'สไลด์ทั้งหมด')} (G)`} onClick={() => setGrid(true)}><LayoutGrid size={19} /></button>
            <ToolPalette compact brush={brush} onBrush={pick} ink={show.ink} slideId={slide.id} onInk={draw} />
            <ScreenButton kind="black" on={screen === 'black'} onClick={() => command({ do: 'black' })} />
            <ScreenButton kind="white" on={screen === 'white'} onClick={() => command({ do: 'white' })} />
          </div>
        </div>

        <aside className="pl-c-side">
          <figure className="pl-c-next">
            <figcaption>{upcoming?.label ?? t('End of the show', 'จบการนำเสนอ')}</figcaption>
            {upcoming ? <StillSlide key={upcoming.slide.id} slide={upcoming.slide} deck={deck} step={upcoming.step} />
              : <div className="pl-c-last" style={{ aspectRatio: `${deck.size.w} / ${deck.size.h}` }} />}
          </figure>
          <ConsoleNotes key={slide.id} notes={slide.notes} />
        </aside>
      </AssetProvider>

      {grid && <JumpGrid deck={deck} assets={assets} current={index} onClose={() => setGrid(false)} onPick={i => { setGrid(false); command({ do: 'goTo', index: i }); }} />}
    </div>
  );
}

function AudienceButton({ show, onOpen }: { show: ReturnType<typeof useConsole>; onOpen(): void }) {
  if (show.audience === 'open') return <span className="pl-c-status">{show.filled ? t('Audience window: full screen', 'หน้าต่างผู้ชม: เต็มจอ') : t('Audience window: open', 'หน้าต่างผู้ชม: เปิดอยู่')}</span>;
  if (show.audience === 'opening') return <span className="pl-c-status is-waiting">{t('Opening the audience window', 'กำลังเปิดหน้าต่างผู้ชม')}</span>;
  return <Button icon={MonitorUp} variant="secondary" onClick={onOpen}>{t('Audience window', 'หน้าต่างผู้ชม')}</Button>;
}

/** "2 of 5 clicks", with a dot for each while they fit. */
function Steps({ step, count }: { step: number; count: number }) {
  if (count === 0) return <span className="pl-c-steps">{t('No clicks on this slide', 'สไลด์นี้ไม่มีคลิก')}</span>;
  return (
    <span className="pl-c-steps">
      {t(count === 1 ? '{n} of 1 click' : '{n} of {m} clicks', 'คลิก {n} จาก {m}', { n: step, m: count })}
      {count <= 14
        ? <i aria-hidden>{Array.from({ length: count }, (_, i) => <b key={i} className={i < step ? 'is-done' : ''} />)}</i>
        : <i aria-hidden className="is-bar"><b style={{ width: `${(step / count) * 100}%` }} /></i>}
    </span>
  );
}

function ScreenButton({ kind, on, onClick }: { kind: 'black' | 'white'; on: boolean; onClick(): void }) {
  const label = kind === 'black' ? t('Black screen', 'จอดำ') : t('White screen', 'จอขาว');
  return (
    <button type="button" className={`pl-btn${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={label} title={`${label} (${kind === 'black' ? 'B' : 'W'})`} onClick={onClick}>
      <span className={`pl-c-swatch is-${kind}`} />
    </button>
  );
}
