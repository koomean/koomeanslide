import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Deck } from '../model/types';
import { useDeckAssets } from '../render/useDeck';
import { t } from '../ui';
import { run, type Command } from './commands';
import { onFillScreen } from './audienceWindow';
import { enterFullscreen, isFullscreen, useWakeLock } from './fullscreen';
import { InkStore } from './ink';
import { Newest, ShowLink, type AudienceLink, type ToAudience, type ToPresenter } from './link';
import { useController, useTitle } from './PlayPage';
import { setReduceMotion } from './preferences';
import { ShowSurface } from './ShowSurface';

/** A command that gets no answer in this time was sent to a presenter who is gone. */
const ANSWER = 900;

/** The window on the big screen. It shows what the presenter's window says and passes on its own clicks and keys. */
export function AudienceView({ deck, session, slide }: { deck: Deck; session: string; slide: number }) {
  const controller = useController(deck, slide, true), assets = useDeckAssets(deck), ink = useMemo(() => new InkStore(), []);
  const link = useRef<AudienceLink | null>(null), heard = useRef(0), [over, setOver] = useState(false);
  useWakeLock();
  useTitle(t('{title} – audience', '{title} – จอผู้ชม', { title: deck.title || t('Untitled', 'ไม่มีชื่อ') }));

  useEffect(() => {
    const newest = new Newest();
    const own = new ShowLink<ToPresenter, ToAudience>(deck.id, session, 'audience', message => {
      heard.current = performance.now();
      switch (message.t) {
        case 'state':
          if (!newest.take(message.at)) break;
          controller.follow = true;
          setOver(false);
          setReduceMotion(message.calm);
          controller.apply(message.snapshot);
          break;
        case 'ink': ink.apply(message.change); break;
        case 'laser': ink.setLaser(message.laser); break;
        case 'ping':
          own.send({ t: 'pong', fullscreen: isFullscreen() });
          // The presenter is there after all, so ask to be taken back.
          if (!controller.follow) own.send({ t: 'hello' });
          break;
        case 'end': setOver(true); window.close(); break;
      }
    });
    link.current = own;
    own.send({ t: 'hello' });
    const tell = () => own.send({ t: 'pong', fullscreen: isFullscreen() }), bye = () => own.send({ t: 'bye' });
    document.addEventListener('fullscreenchange', tell);
    window.addEventListener('pagehide', bye);
    return () => {
      bye();
      document.removeEventListener('fullscreenchange', tell);
      window.removeEventListener('pagehide', bye);
      own.close();
    };
  }, [deck.id, session, controller, ink]);

  // The presenter's window may be covered or in the background, where browsers hold its clocks back. This one is on screen, so
  // it says when a slide that moves on by itself is due. A moment late, so a presenter's window that is awake has done it by then.
  useEffect(() => {
    let timer = 0;
    const say = () => { link.current?.send({ t: 'due' }); timer = window.setTimeout(say, 1000); };
    const plan = () => {
      const due = controller.follow ? controller.dueAt() : null;
      clearTimeout(timer);
      if (due !== null) timer = window.setTimeout(say, Math.max(0, due - controller.now()) + 40);
    };
    plan();
    const off = controller.subscribe(plan);
    return () => { off(); clearTimeout(timer); };
  }, [controller]);

  useEffect(() => onFillScreen(() => void enterFullscreen()), []);

  const onCommand = useCallback((command: Command) => {
    if (!controller.follow) { run(controller, command); return; }
    const sent = performance.now();
    link.current?.send({ t: 'command', command });
    setTimeout(() => {
      if (heard.current >= sent || !controller.follow) return;
      // Nobody answers, so this window carries on by itself instead of freezing in front of the audience.
      controller.follow = false;
      run(controller, command);
    }, ANSWER);
  }, [controller]);

  if (over) return <div className="pl-blank is-black pl-end"><p>{t('End of the show', 'จบการนำเสนอ')}</p><span>{t('You can close this window.', 'ปิดหน้าต่างนี้ได้')}</span></div>;
  return <ShowSurface audience controller={controller} assets={assets} ink={ink} onCommand={onCommand} onExit={() => undefined} />;
}
