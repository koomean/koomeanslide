import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from 'react';
import type { Id } from '../model/types';
import { t } from '../ui';
import { openWebLink, type Command } from './commands';
import type { PlayController } from './controller';
import { focusedByKeyboard, keyIsForButton } from './focus';
import { canFullscreen, enterFullscreen, enteringFullscreen, isFullscreen, leaveFullscreen, useFullscreen } from './fullscreen';
import type { InkOp, InkStore, InkTool, Laser } from './ink';
import { InkLayer } from './InkLayer';
import { JumpGrid } from './JumpGrid';
import { keyReader } from './keys';
import { PlayControls } from './PlayControls';
import { SlidePlayer, type SlidePlayerHandle } from './SlidePlayer';
import { defaultBrush } from './ToolPalette';
import { useInkTool, type Brush } from './useInkTool';

const IDLE = 2400, SWIPE = 46, HOLD = 450, BAR = 64, ECHO = 350;
/** How long after a change of tabs the browser may still take full screen away for it, ms. */
const AWAY = 1500;

export interface ShowSurfaceProps {
  /** also holds the deck: its own copy, so the slides drawn always belong to the state they are drawn from */
  controller: PlayController;
  assets: (id: Id) => string | undefined;
  ink: InkStore;
  /** carries out what a click or key asks for, here or in the presenter's window */
  onCommand(command: Command): void;
  onExit(): void;
  /** The window for the big screen: shows the slide and nothing else. */
  audience?: boolean;
}

/** The slide filling the window, with everything a hand, mouse, pen or remote control can do to it. */
export function ShowSurface({ controller, assets, ink, onCommand, onExit, audience = false }: ShowSurfaceProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const player = useRef<SlidePlayerHandle>(null), { deck, slide } = controller;
  const [awake, setAwake] = useState(false), [grid, setGrid] = useState(false), [digits, setDigits] = useState('');
  const [brush, setBrush] = useState<Brush>({ tool: null, color: '' });
  const onInk = useCallback((change: InkOp) => ink.apply(change), [ink]);
  const onLaser = useCallback((laser: Laser | null) => ink.setLaser(laser), [ink]);
  const tool = useInkTool({ player, slideId: slide.id, size: deck.size, brush, onInk, onLaser });
  const exit = useCallback(() => { void leaveFullscreen(); onExit(); }, [onExit]);

  const pickBrush = useCallback((next: Brush) => { setBrush(next); if (next.tool !== 'laser') ink.setLaser(null); }, [ink]);
  const toggleTool = useCallback((id: InkTool) => setBrush(b => {
    ink.setLaser(null);
    return defaultBrush(b.tool === id ? null : id, b);
  }), [ink]);

  /* --------------------------------------------------------------- idle */
  const idle = useRef(0);
  const stir = useCallback(() => {
    if (audience) return;
    setAwake(true);
    clearTimeout(idle.current);
    const rest = () => {
      // Not while a menu is open or the pointer rests on the bar.
      if (document.querySelector('.ui-menu, .pl-controls:hover') || focusedByKeyboard(document.activeElement)?.closest('.pl-controls')) idle.current = window.setTimeout(rest, 800);
      else setAwake(false);
    };
    idle.current = window.setTimeout(rest, IDLE);
  }, [audience]);
  useEffect(() => { stir(); return () => clearTimeout(idle.current); }, [stir]);

  /* --------------------------------------------------------- full screen */
  const full = useFullscreen(), wasFull = useRef(isFullscreen()), byButton = useRef(false);
  // The next click fills the screen. A show opened by its address has had no click yet, and 'back' is one that lost the screen
  // to another tab. One that was started with a click can still be on its way there; that click is not asked for again.
  const wantsFull = useRef<boolean | 'back'>(canFullscreen() && !isFullscreen() && !enteringFullscreen());
  const [hint, setHint] = useState(wantsFull.current);
  const want = useCallback((next: boolean | 'back') => { wantsFull.current = next; setHint(next); }, []);
  const fill = useCallback(() => { want(false); void enterFullscreen(); }, [want]);
  useEffect(() => {
    let live = true;
    void enteringFullscreen()?.then(done => { if (live && !done) want(true); });
    return () => { live = false; };
  }, [want]);
  const toggleFull = useCallback(() => {
    if (!isFullscreen()) { fill(); return; }
    want(false);
    byButton.current = true;
    void leaveFullscreen();
  }, [fill, want]);
  /** When a link last opened another tab, or this page was last hidden or shown. */
  const away = useRef(-Infinity);
  useEffect(() => {
    const note = () => {
      away.current = performance.now();
      if (!document.hidden && !audience) controller.hold();   // the slide it was left on, not the next one
    };
    document.addEventListener('visibilitychange', note);
    return () => document.removeEventListener('visibilitychange', note);
  }, [controller, audience]);
  useEffect(() => {
    if (full) want(false);
    else if (wasFull.current && !byButton.current) {
      // The browser keeps Escape to itself in full screen, so leaving that way means the show is over. It also leaves when
      // another tab comes to the front. Then the show waits where it is, and says how the screen is filled again.
      if (document.hidden || performance.now() - away.current < AWAY) want('back');
      else if (!audience) onExit();
    }
    wasFull.current = full;
    byButton.current = false;
  }, [full, audience, onExit, want]);

  /* ---------------------------------------------------------------- keys */
  const latest = useRef({ onCommand, exit, grid, brush, slideId: slide.id, fill, toggleFull, toggleTool, onInk });
  latest.current = { onCommand, exit, grid, brush, slideId: slide.id, fill, toggleFull, toggleTool, onInk };
  useEffect(() => {
    const read = keyReader(() => controller.deck.slides.length);
    let clear = 0;
    const onKey = (e: KeyboardEvent) => {
      const now = latest.current;
      if (now.grid || document.querySelector('.ui-menu')) return;
      if (keyIsForButton(e)) return;
      const result = read(e);
      setDigits('digits' in (result ?? {}) ? (result as { digits: string }).digits : '');
      clearTimeout(clear);
      clear = window.setTimeout(() => setDigits(''), 4000);
      if (!result) return;
      e.preventDefault();
      e.stopPropagation();
      if ('command' in result) {
        // A remote control sends keys. It has no way to click first, so its press does both.
        if (wantsFull.current === 'back') now.fill();
        now.onCommand(result.command);
        return;
      }
      if (!('action' in result)) return;
      if (result.action === 'fullscreen') { now.toggleFull(); return; }
      if (audience) return;
      switch (result.action) {
        case 'grid': setGrid(true); break;
        case 'pen': case 'highlighter': case 'laser': now.toggleTool(result.action); break;
        case 'clear': now.onInk({ op: 'clear', slideId: now.slideId }); break;
        case 'undo': now.onInk({ op: 'undo', slideId: now.slideId }); break;
        case 'exit': if (now.brush.tool) now.toggleTool(now.brush.tool); else now.exit(); break;
      }
    };
    // Before anything on the page: a menu button would open at a key that is meant for the show, and a menu that a key has just
    // closed would be gone before it could be seen here.
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); clearTimeout(clear); };
  }, [controller, audience]);

  /* ------------------------------------------------------------- pointer */
  const press = useRef<{ x: number; y: number; at: number; id: number } | null>(null), born = useRef(performance.now());
  /** When a finger last called up the bar. The click that follows the same tap must not press the button now under it. */
  const called = useRef(-ECHO);
  const onClickCapture = (e: MouseEvent) => { if (e.timeStamp - called.current < ECHO) { e.stopPropagation(); e.preventDefault(); } };
  const onPointerDown = (e: PointerEvent) => {
    if (!e.isPrimary) press.current = null;   // a second finger: a pinch, not a turn of the page
    if ((e.target as Element).closest('.pl-controls, .pl-grid')) return;
    if (!audience && tool.down(e)) { press.current = null; return; }
    // Not the second half of a double click on the button that started the show.
    if (e.isPrimary && e.button === 0 && e.timeStamp - born.current > ECHO) press.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) stir();
    if (e.pointerType === 'mouse' && !brush.tool) e.currentTarget.classList.toggle('is-hot', controller.hit(player.current?.idsAt(e.target) ?? []) !== null);
    if (!audience) tool.move(e);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!audience && tool.up(e)) return;
    const start = press.current;
    press.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y, touch = e.pointerType === 'touch';
    if (touch && Math.abs(dx) > SWIPE && Math.abs(dx) > 1.4 * Math.abs(dy)) { onCommand({ do: dx < 0 ? 'next' : 'previous' }); return; }
    if (touch && Math.abs(dy) > SWIPE) { stir(); return; }
    if (Math.hypot(dx, dy) > (touch ? 18 : 10)) return;
    const ids = player.current?.idsAt(document.elementFromPoint(e.clientX, e.clientY)) ?? [];
    if (wantsFull.current) {
      // iPhone never gets here: it has no full screen, so the first tap turns the page.
      fill();
      if (!controller.hit(ids)) return; // something on the slide that waits for a click still gets it
    }
    if (audience && canFullscreen() && !isFullscreen()) { void enterFullscreen(); return; }
    if (touch && !audience) {
      // The bar lives at the bottom, so a tap there calls it up, and so does a finger held still. Any other tap clears it
      // away: on a small screen it would cover part of every slide that comes.
      if (e.clientY > innerHeight - Math.max(BAR, innerHeight * 0.12) || e.timeStamp - start.at > HOLD) { called.current = e.timeStamp; stir(); return; }
      clearTimeout(idle.current);
      setAwake(false);
    }
    if (openWebLink(controller, ids)) { away.current = performance.now(); return; }
    if (controller.getState().screen === 'slide' && controller.hit(ids)) onCommand({ do: 'press', ids });
    else onCommand({ do: touch && e.clientX < innerWidth / 3 ? 'previous' : 'next' });
  };

  const number = deck.slides.length ? controller.index + 1 : 0, blank = state.screen !== 'slide';
  return (
    <div className={`pl-show${!awake && !brush.tool ? ' is-idle' : ''}${brush.tool ? ` has-${brush.tool}` : ''}`} data-slide={number} data-step={controller.step}
      onClickCapture={onClickCapture} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={e => { press.current = null; tool.cancel(e); }} onPointerLeave={() => tool.leave()}
      onContextMenu={e => { e.preventDefault(); stir(); }}>
      <SlidePlayer ref={player} deck={deck} controller={controller} assets={assets}>
        <InkLayer ink={ink} slideId={slide.id} size={deck.size} />
      </SlidePlayer>
      {blank && <div className={`pl-blank is-${state.screen}`} />}
      {state.ended && (
        <div className="pl-blank is-black pl-end">
          <p>{t('End of the show', 'จบการนำเสนอ')}</p>
          {!audience && <span>{t('Click once more to leave.', 'คลิกอีกครั้งเพื่อออก')}</span>}
        </div>
      )}
      <p className="visually-hidden" aria-live="polite">{t('Slide {n} of {m}', 'สไลด์ {n} จาก {m}', { n: number, m: deck.slides.length })}</p>
      {hint && !state.ended && <Hint key={String(hint)} text={audience ? t('Click here, or press F, to fill this screen.', 'คลิกที่นี่ หรือกด F เพื่อแสดงเต็มจอ') : t('Click for full screen.', 'คลิกเพื่อแสดงเต็มจอ')} stay={audience || hint === 'back'} />}
      {digits && <div className="pl-digits" role="status">{t('Slide {n}, then Enter', 'สไลด์ {n} แล้วกด Enter', { n: digits })}</div>}
      {!audience && (
        <PlayControls visible={awake && !grid} position={number} total={deck.slides.length} brush={brush} onBrush={pickBrush} ink={ink} slideId={slide.id} onInk={onInk}
          onNext={() => onCommand({ do: 'next' })} onPrevious={() => onCommand({ do: 'previous' })} onGrid={() => setGrid(true)} onFullscreen={toggleFull} onExit={exit}
          onScreen={screen => onCommand({ do: screen })} />
      )}
      {grid && <JumpGrid deck={deck} assets={assets} current={controller.index} onClose={() => setGrid(false)} onPick={index => { setGrid(false); onCommand({ do: 'goTo', index }); }} />}
    </div>
  );
}

function Hint({ text, stay }: { text: string; stay: boolean }) {
  const [on, setOn] = useState(true);
  useEffect(() => { if (stay) return; const timer = setTimeout(() => setOn(false), 4000); return () => clearTimeout(timer); }, [stay]);
  return on ? <div className="pl-hint ui-motion">{text}</div> : null;
}
