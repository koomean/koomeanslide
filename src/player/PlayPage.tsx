import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearch } from 'wouter';
import type { Deck } from '../model/types';
import { useDeckAssets } from '../render/useDeck';
import { Button, EmptyState, t } from '../ui';
import { AudienceView } from './AudienceView';
import { run, type Command } from './commands';
import { PlayController } from './controller';
import { useWakeLock } from './fullscreen';
import { InkStore } from './ink';
import { leaveShow } from './present';
import { ShowSurface } from './ShowSurface';
import { useStoredDeck, type StoredDeck } from './useStoredDeck';

/** /play/:id?slide=&follow=&session= : a deck filling the screen. With follow, it is the window for the audience. */
export default function PlayPage({ id }: { id: string }) {
  const stored = useStoredDeck(id), query = new URLSearchParams(useSearch());
  const slide = Math.max(0, (parseInt(query.get('slide') ?? '1', 10) || 1) - 1);
  if (stored.status !== 'ready') return <DeckProblem stored={stored} id={id} />;
  return query.has('follow')
    ? <AudienceView deck={stored.deck} session={query.get('session') ?? ''} slide={slide} />
    : <Show deck={stored.deck} slide={slide} />;
}

/** A controller that lives as long as the page and takes on edited copies of its deck. `prepare` runs once, before it is drawn. */
export function useController(deck: Deck, start: number, follow = false, prepare?: (controller: PlayController) => void): PlayController {
  const [controller] = useState(() => { const made = new PlayController(deck, { start, follow }); prepare?.(made); return made; });
  useEffect(() => { if (controller.deck !== deck) controller.setDeck(deck); }, [controller, deck]);
  return controller;
}

function Show({ deck, slide }: { deck: Deck; slide: number }) {
  const controller = useController(deck, slide), assets = useDeckAssets(deck), ink = useMemo(() => new InkStore(), []);
  useWakeLock();
  useTitle(deck.title);
  const exit = useCallback(() => leaveShow(deck.id), [deck.id]);
  const onCommand = useCallback((command: Command) => { if (run(controller, command) === 'exit') exit(); }, [controller, exit]);
  // The controller's own copy, so the slides drawn always belong to the state they are drawn from.
  return <ShowSurface deck={controller.deck} controller={controller} assets={assets} ink={ink} onCommand={onCommand} onExit={exit} />;
}

export function useTitle(title: string): void {
  useEffect(() => {
    const before = document.title;
    document.title = title || t('Untitled', 'ไม่มีชื่อ');
    return () => { document.title = before; };
  }, [title]);
}

export function DeckProblem({ stored, id }: { stored: StoredDeck; id: string }) {
  if (stored.status === 'loading' || stored.status === 'ready') return <div className="pl-wait" aria-busy="true" />;
  const missing = stored.status === 'missing';
  return (
    <div className="app-loading">
      <EmptyState title={missing ? t('This presentation is not on this device', 'ไม่พบงานนำเสนอนี้ในเครื่อง') : t('The presentation could not be read', 'อ่านงานนำเสนอนี้ไม่ได้')}
        action={missing
          ? <Button variant="primary" onClick={() => location.assign('/')}>{t('Go to your slides', 'ไปที่งานของคุณ')}</Button>
          : <Button variant="primary" onClick={() => location.reload()}>{t('Try again', 'ลองอีกครั้ง')}</Button>}>
        {missing
          ? t('Presentations are kept in the browser they were made in. It may have been deleted, or made on another device.', 'งานนำเสนอเก็บอยู่ในเบราว์เซอร์ที่สร้าง อาจถูกลบไปแล้ว หรือสร้างจากอุปกรณ์อื่น')
          : t('This browser did not allow access to saved work. Check that site data is not blocked, then try again.', 'เบราว์เซอร์ไม่ให้เข้าถึงงานที่บันทึกไว้ ตรวจว่าไม่ได้ปิดกั้นข้อมูลเว็บไซต์ แล้วลองอีกครั้ง')}
      </EmptyState>
      <span hidden data-deck={id} />
    </div>
  );
}
