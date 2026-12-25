import { useRef, useSyncExternalStore, type PointerEvent } from 'react';
import type { Deck, Id } from '../model/types';
import { t } from '../ui';
import { openWebLink } from './commands';
import type { PlayController } from './controller';
import { InkLayer } from './InkLayer';
import { SlidePlayer, type SlidePlayerHandle } from './SlidePlayer';
import type { ConsoleShow } from './useConsole';
import { useInkTool, type Brush } from './useInkTool';

const SWIPE = 46;

/** The slide the audience sees, playing live. A click goes on, a swipe turns the page, a chosen tool draws. */
export function ConsoleStage({ deck, controller, assets, show, brush }: {
  deck: Deck; controller: PlayController; assets: (id: Id) => string | undefined; show: ConsoleShow; brush: Brush;
}) {
  const { screen, ended } = useSyncExternalStore(controller.subscribe, controller.getState);
  const player = useRef<SlidePlayerHandle>(null), slideId = controller.slide.id, press = useRef<{ x: number; y: number; id: number } | null>(null);
  const tool = useInkTool({ player, slideId, size: deck.size, brush, onInk: show.draw, onLaser: show.point });
  const down = (e: PointerEvent) => {
    if (!e.isPrimary) press.current = null;   // a second finger: a pinch, not a turn of the page
    if (tool.down(e)) { press.current = null; return; }
    if (e.isPrimary && e.button === 0) press.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const up = (e: PointerEvent) => {
    if (tool.up(e)) return;
    const start = press.current;
    press.current = null;
    if (start?.id !== e.pointerId) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (e.pointerType !== 'mouse' && Math.abs(dx) > SWIPE && Math.abs(dx) > 1.4 * Math.abs(dy)) { show.command({ do: dx < 0 ? 'next' : 'previous' }); return; }
    if (Math.hypot(dx, dy) > 14) return;
    const ids = player.current?.idsAt(document.elementFromPoint(e.clientX, e.clientY)) ?? [];
    if (openWebLink(controller, ids)) return;
    show.command(controller.getState().screen === 'slide' && controller.hit(ids) ? { do: 'press', ids } : { do: 'next' });
  };
  return (
    <div className={`pl-c-stage${brush.tool ? ` has-${brush.tool}` : ''}`} style={{ '--ratio': deck.size.w / deck.size.h } as React.CSSProperties}
      onPointerDown={down} onPointerMove={e => tool.move(e)} onPointerUp={up} onPointerCancel={e => { press.current = null; tool.cancel(e); }} onPointerLeave={() => tool.leave()}>
      <div className="pl-c-screen">
        <SlidePlayer ref={player} deck={deck} controller={controller} assets={assets}>
          <InkLayer ink={show.ink} slideId={slideId} size={deck.size} />
        </SlidePlayer>
        {(screen !== 'slide' || ended) && (
          <div className={`pl-c-veil is-${screen}`}>
            <span>{ended ? t('End of the show', 'จบการนำเสนอ') : screen === 'black' ? t('The audience sees a black screen', 'ผู้ชมเห็นจอดำ') : t('The audience sees a white screen', 'ผู้ชมเห็นจอขาว')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
