import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Deck } from '../model/types';
import { audienceGone, audienceStatus, audienceWindow, closeAudience, fillAudienceScreen, onAudienceStatus, setAudienceStatus, showSession } from './audienceWindow';
import { run, type Command } from './commands';
import { forgetConsole, recallConsole, rememberConsole } from './consoleMemory';
import type { PlayController } from './controller';
import { InkStore, type InkOp, type Laser } from './ink';
import { ShowLink, type PresenterLink, type ToAudience, type ToPresenter } from './link';
import { getReduceMotion, useReduceMotion } from './preferences';
import { newTimer, startTimer, type ShowTimer } from './timer';

const PING = 1000;
/** Pings without an answer after which the audience window counts as closed. */
const PATIENCE = 3;

/** The presenter's side of a show: what is said to the audience window, what it says back, and what survives a reload. */
export function useConsole(deck: Deck, controller: PlayController) {
  const [ink] = useState(() => new InkStore()), link = useRef<PresenterLink | null>(null), calm = useReduceMotion();
  const audience = useSyncExternalStore(onAudienceStatus, audienceStatus), [filled, setFilled] = useState(false);
  const [timer, setTimer] = useState<ShowTimer>(() => recallConsole(deck.id)?.timer ?? newTimer());
  const timerRef = useRef(timer);
  timerRef.current = timer;

  const command = useCallback((c: Command) => {
    const outcome = run(controller, c);
    if (timerRef.current.waiting && (outcome === 'step' || outcome === 'slide')) setTimer(t => startTimer(t, Date.now()));
  }, [controller]);

  const draw = useCallback((change: InkOp) => { ink.apply(change); link.current?.send({ t: 'ink', change }); }, [ink]);
  const laserSent = useRef(0);
  const point = useCallback((laser: Laser | null) => {
    ink.setLaser(laser);
    // Pointer events can come faster than any screen shows them.
    if (laserSent.current) { if (laser) return; cancelAnimationFrame(laserSent.current); laserSent.current = 0; }
    if (!laser) { link.current?.send({ t: 'laser', laser }); return; }
    laserSent.current = requestAnimationFrame(() => { laserSent.current = 0; link.current?.send({ t: 'laser', laser: ink.laser }); });
  }, [ink]);

  useEffect(() => {
    let missed = 0;
    const own = new ShowLink<ToAudience, ToPresenter>(deck.id, showSession(deck.id), 'presenter', message => {
      missed = 0;
      if (message.t === 'bye') { setFilled(false); if (audienceStatus() === 'open') setAudienceStatus('opening'); return; }
      if (message.t === 'hello') { tell(); own.send({ t: 'ink', change: { op: 'all', strokes: ink.all() } }); fillAudienceScreen(); }
      if (message.t === 'pong') setFilled(message.fullscreen);
      if (message.t === 'command') command(message.command);
      setAudienceStatus('open');
    });
    const tell = () => own.send({ t: 'state', snapshot: controller.snapshot(), calm: getReduceMotion() });
    link.current = own;
    tell();
    const off = controller.subscribe(tell);
    // Counted in pings, not in time: a browser slows down the timers of a page in the background.
    const beat = setInterval(() => {
      const status = audienceStatus(), waiting = status === 'open' || status === 'opening';
      if (waiting && (audienceGone() || (!audienceWindow() && ++missed > PATIENCE))) { setFilled(false); setAudienceStatus('closed'); }
      own.send({ t: 'ping' });
    }, PING);
    return () => { off(); clearInterval(beat); own.close(); link.current = null; };
  }, [deck.id, controller, ink, command]);
  useEffect(() => { link.current?.send({ t: 'state', snapshot: controller.snapshot(), calm }); }, [calm, controller]);

  useEffect(() => {
    const save = () => rememberConsole(deck.id, { snapshot: controller.snapshot(), timer: timerRef.current });
    save();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [deck.id, controller]);

  const end = useCallback(() => { link.current?.send({ t: 'end' }); closeAudience(); forgetConsole(deck.id); }, [deck.id]);
  return { ink, audience, filled, timer, setTimer, command, draw, point, end };
}
export type ConsoleShow = ReturnType<typeof useConsole>;
