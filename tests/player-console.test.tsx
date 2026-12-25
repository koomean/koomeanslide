// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTransition } from '../src/engine';
import { makeDeck, makeSlide } from '../src/model/factory';
import type { Deck } from '../src/model/types';
import { setAudienceStatus, showSession } from '../src/player/audienceWindow';
import { PlayController } from '../src/player/controller';
import { Newest, ShowLink, type AudienceLink, type PresenterLink, type ToAudience, type ToPresenter } from '../src/player/link';
import { useConsole, type ConsoleShow } from '../src/player/useConsole';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const wait = (ms: number) => act(() => new Promise<void>(done => { setTimeout(done, ms); }));
const roots: Root[] = [], links: AudienceLink[] = [];
let deck: Deck;
beforeEach(() => { sessionStorage.clear(); setAudienceStatus('closed'); deck = makeDeck({ slides: Array.from({ length: 6 }, () => makeSlide()) }); });
afterEach(async () => { await act(async () => roots.splice(0).forEach(r => r.unmount())); links.splice(0).forEach(l => l.close()); vi.restoreAllMocks(); });

async function open(start = 0, now?: () => number) {
  const controller = new PlayController(deck, { start, now }), ended = vi.fn(), root = createRoot(document.createElement('div'));
  let show!: ConsoleShow;
  const Console = () => { show = useConsole(deck, controller, ended); return null; };
  roots.push(root);
  await act(async () => root.render(<Console />));
  return { controller, ended, at: () => controller.index, show: () => show };
}
function audience() {
  const controller = new PlayController(deck, { follow: true }), heard: string[] = [], newest = new Newest();
  const link: AudienceLink = new ShowLink<ToPresenter, ToAudience>(deck.id, '', 'audience', m => { heard.push(m.t); if (m.t === 'state' && newest.take(m.at)) controller.apply(m.snapshot); });
  links.push(link);
  return { link, heard, at: () => controller.index };
}

describe('the console', () => {
  it('answers a command that changes nothing, so the audience window does not go on alone', async () => {
    const screen = audience(), first = await open();
    await wait(450);
    screen.heard.length = 0;
    screen.link.send({ t: 'command', command: { do: 'previous' } });
    await wait(50);
    expect(first.at()).toBe(0);
    expect(screen.heard).toContain('state');
  });
  it('moves on when the audience window says that a slide is due, and not before', async () => {
    deck.slides[0].transition = { ...createTransition('none'), autoAdvance: 5000 };
    let time = 0;
    const screen = audience(), first = await open(0, () => time);
    await wait(450);
    time = 4000; screen.link.send({ t: 'due' }); await wait(50); expect(first.at()).toBe(0);
    time = 5000; screen.link.send({ t: 'due' }); await wait(50); expect([first.at(), screen.at()]).toEqual([1, 1]);
  });
});

describe('a second console', () => {
  it('joins where the show is and keeps in step, whichever window is used', async () => {
    const screen = audience(), first = await open();
    await wait(450);
    await act(async () => { for (let i = 0; i < 4; i++) first.show().command({ do: 'next' }); });
    await wait(50);
    const second = await open(1), all = () => [first.at(), second.at(), screen.at()];
    await wait(450); expect(all()).toEqual([4, 4, 4]);
    await act(async () => second.show().command({ do: 'previous' })); await wait(50); expect(all()).toEqual([3, 3, 3]);
    await act(async () => first.show().command({ do: 'first' })); await wait(50); expect(all()).toEqual([0, 0, 0]);
    screen.link.send({ t: 'command', command: { do: 'next' } }); await wait(50); expect(all()).toEqual([1, 1, 1]);
    for (let i = 0; i < 20; i++) {
      await act(async () => { first.show().command({ do: i % 2 ? 'last' : 'first' }); second.show().command({ do: 'goTo', index: 2 }); });
      await wait(10);
      expect(new Set(all()).size).toBe(1);
    }
    await act(async () => { second.show().draw({ op: 'begin', slideId: deck.slides[0].id, stroke: { id: 's', tool: 'pen', color: '#ff0000', width: 4, points: [{ x: 0, y: 0 }] } }); }); await wait(50);
    expect(first.show().ink.on(deck.slides[0].id)).toHaveLength(1);
    expect(second.show().timer.waiting).toBe(first.show().timer.waiting);
    await act(async () => first.show().end()); await wait(50);
    expect(second.ended).toHaveBeenCalledOnce();
  });
  it('of another tab is told of a show only when that has an audience, and joins it', async () => {
    const first = await open(2), heard: string[] = [];
    const stranger = new ShowLink<ToAudience, ToPresenter>(deck.id, 'other', 'presenter', () => undefined, m => { heard.push(m.t); });
    await wait(450);
    stranger.send({ t: 'join' }); await wait(50); expect(heard).not.toContain('running');
    setAudienceStatus('open'); stranger.send({ t: 'join' }); await wait(50); expect(heard).toContain('running');
    stranger.close();
    await act(async () => roots.splice(0).forEach(r => r.unmount()));
    expect(first.at()).toBe(2);

    // The other side of it: this tab is the new one.
    sessionStorage.clear(); setAudienceStatus('closed');
    const there = new PlayController(deck, { start: 4 });
    const running: PresenterLink = new ShowLink<ToAudience, ToPresenter>(deck.id, 'theirs', 'presenter', () => undefined, (m, session) => {
      if (m.t === 'join') running.send(session === 'theirs' ? { t: 'state', snapshot: there.snapshot(), calm: false, at: Date.now() } : { t: 'running' });
    });
    const joined = await open(0); await wait(450);
    expect([joined.at(), showSession(deck.id)]).toEqual([4, 'theirs']);
    await act(async () => roots.splice(0).forEach(r => r.unmount()));

    // Not when it has a window for the audience itself.
    sessionStorage.clear(); setAudienceStatus('opening');
    const own = await open(1); await wait(450);
    expect(own.at()).toBe(1);
    expect(showSession(deck.id)).not.toBe('theirs');
    running.close();
  });
});
