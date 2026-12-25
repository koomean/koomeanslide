import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Deck } from '../model/types';
import { audienceGone, audienceStatus, audienceWindow, closeAudience, fillAudienceScreen, joinSession, onAudienceStatus, setAudienceStatus, showSession } from './audienceWindow';
import { run, type Command } from './commands';
import { forgetConsole, recallConsole, rememberConsole } from './consoleMemory';
import type { PlayController } from './controller';
import { InkStore, type InkOp, type Laser } from './ink';
import { Newest, ShowLink, type PresenterLink, type ToAudience, type ToPresenter } from './link';
import { getReduceMotion, useReduceMotion } from './preferences';
import { newTimer, startTimer, type ShowTimer } from './timer';

const PING = 1000;
/** Pings without an answer after which the audience window counts as closed. */
const PATIENCE = 3;
/** How long a new console waits for word from another one of the same show, ms. */
const JOIN = 200;

/**
 * The presenter's side of a show: what is said to the audience window, what it says back, and what survives a reload.
 * `onEnded` is called when another console of the same show ended it.
 */
export function useConsole(deck: Deck, controller: PlayController, onEnded: () => void) {
  const [ink] = useState(() => new InkStore()), link = useRef<PresenterLink | null>(null), calm = useReduceMotion();
  const audience = useSyncExternalStore(onAudienceStatus, audienceStatus), [filled, setFilled] = useState(false);
  const [timer, showTimer] = useState<ShowTimer>(() => recallConsole(deck.id)?.timer ?? newTimer());
  const timerRef = useRef(timer), tell = useRef<() => void>(() => undefined);
  // Nothing to go on with and no window for the audience: the only case in which the show of another tab is taken for this one's.
  const [free] = useState(() => !recallConsole(deck.id) && ['closed', 'blocked'].includes(audienceStatus()));

  const setTimer = useCallback((next: ShowTimer) => {
    timerRef.current = next;
    showTimer(next);
    link.current?.send({ t: 'timer', timer: next });
  }, []);
  const command = useCallback((c: Command) => {
    const outcome = run(controller, c);
    if (timerRef.current.waiting && (outcome === 'step' || outcome === 'slide')) setTimer(startTimer(timerRef.current, Date.now()));
  }, [controller, setTimer]);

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
    // There may be another console of this show already. Until that is known this one says nothing, because the audience would
    // follow it to wherever it happens to begin.
    let missed = 0, silent = true;
    const newest = new Newest();
    const own = new ShowLink<ToAudience, ToPresenter>(deck.id, showSession(deck.id), 'presenter', message => {
      missed = 0;
      if (message.t === 'bye') { setFilled(false); if (audienceStatus() === 'open') setAudienceStatus('opening'); return; }
      if (message.t === 'hello') { greet(); fillAudienceScreen(); }
      if (message.t === 'pong') setFilled(message.fullscreen);
      if (message.t === 'due') controller.tick();
      // Always answered, also when nothing came of it: without an answer the audience window goes on alone.
      if (message.t === 'command') { command(message.command); tell.current(); }
      setAudienceStatus('open');
    }, (message, session) => {
      if (session !== own.session) {
        if (message.t === 'join' && !silent && audienceStatus() === 'open') own.send({ t: 'running' });
        if (message.t === 'running' && silent && free) { own.session = joinSession(deck.id, session); own.send({ t: 'join' }); }
        return;
      }
      switch (message.t) {
        case 'join': greet(); break;
        case 'state':
          if (!newest.take(message.at)) break;
          silent = true;
          controller.apply(message.snapshot);
          silent = false;
          break;
        case 'ink': ink.apply(message.change); break;
        case 'laser': ink.setLaser(message.laser); break;
        case 'timer': timerRef.current = message.timer; showTimer(message.timer); break;
        case 'end': closeAudience(); forgetConsole(deck.id); onEnded(); break;
      }
    });
    const greet = () => {
      if (silent) return;
      tell.current();
      own.send({ t: 'ink', change: { op: 'all', strokes: ink.all() } });
      own.send({ t: 'timer', timer: timerRef.current });
    };
    tell.current = () => { if (!silent) own.send({ t: 'state', snapshot: controller.snapshot(), calm: getReduceMotion(), at: newest.mark() }); };
    link.current = own;
    own.send({ t: 'join' });
    // Not all after the same time, in case a browser brings back two at once.
    const alone = setTimeout(() => { if (silent) { silent = false; greet(); } }, JOIN + Math.random() * JOIN);
    const off = controller.subscribe(() => tell.current());
    // Counted in pings, not in time: a browser slows down the timers of a page in the background.
    const beat = setInterval(() => {
      controller.tick();   // nothing is drawn in the background, and drawing is what keeps the show going otherwise
      const status = audienceStatus(), waiting = status === 'open' || status === 'opening';
      if (waiting && (audienceGone() || (!audienceWindow() && ++missed > PATIENCE))) { setFilled(false); setAudienceStatus('closed'); }
      own.send({ t: 'ping' });
    }, PING);
    return () => { off(); clearInterval(beat); clearTimeout(alone); own.close(); link.current = null; };
  }, [deck.id, controller, ink, command, onEnded, free]);
  useEffect(() => tell.current(), [calm]);

  // At every step, not only when the page goes: a tab that crashes or is copied must not come up where it once began.
  useEffect(() => {
    const save = () => rememberConsole(deck.id, { snapshot: controller.snapshot(), timer: timerRef.current });
    save();
    const off = controller.subscribe(save);
    window.addEventListener('pagehide', save);
    return () => { off(); window.removeEventListener('pagehide', save); };
  }, [deck.id, controller, timer]);

  const end = useCallback(() => { link.current?.send({ t: 'end' }); closeAudience(); forgetConsole(deck.id); }, [deck.id]);
  return { ink, audience, filled, timer, setTimer, command, draw, point, end };
}
export type ConsoleShow = ReturnType<typeof useConsole>;
