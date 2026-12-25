import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine';
import { makeAnimation, makeDeck, makeShape, makeSlide, RECT } from '../src/model/factory';
import type { Animation, Deck, Slide, SlideElement, Transition } from '../src/model/types';
import { run } from '../src/player/commands';
import { PlayController } from '../src/player/controller';
import { isMoving, timelineOf } from '../src/player/timelines';

const box = (id: string, over: object = {}): SlideElement => makeShape(RECT, 100, 100, 100, 100, { id, morphKey: id, ...over });
const transition = (over: Partial<Transition>): Transition => ({ type: 'none', duration: 600, direction: 'left', easing: 'linear', autoAdvance: null, ...over });
const slide = (id: string, animations: Partial<Animation>[] = [], over: Partial<Slide> = {}): Slide => makeSlide({
  id, elements: [box(`${id}-a`), box(`${id}-b`)],
  animations: animations.map((a, i) => makeAnimation(a.target ?? `${id}-a`, { id: `${id}-${i}`, duration: 400, easing: 'linear', ...a })), ...over,
});
const along = { on: 'with' } as const;

function play(slides: Slide[], options: { settings?: Partial<Deck['settings']>; start?: number; follow?: boolean } = {}) {
  let time = 1000;
  const deck = makeDeck({ slides });
  Object.assign(deck.settings, options.settings);
  const c = new PlayController(deck, { now: () => time, start: options.start, follow: options.follow });
  return {
    c, deck, pass: (ms: number) => { time += ms; c.tick(); }, at: () => time,
    where: () => `${c.slide.id}:${c.step}`,
    frame: (id: string) => evaluate(c.timeline, c.slide, c.deck, c.head()).get(id),
  };
}

describe('steps', () => {
  it('plays the automatic step at once and one step per click, then the next slide', () => {
    const { c, where } = play([slide('one', [{ start: along }, {}, {}]), slide('two')]);
    expect([c.step, c.stepCount]).toEqual([0, 2]);
    expect(c.next()).toBe('step'); expect(where()).toBe('one:1');
    expect(c.next()).toBe('step'); expect(where()).toBe('one:2');
    expect(c.next()).toBe('slide'); expect(where()).toBe('two:0');
  });
  it('hides what waits for its entrance and shows it after the click', () => {
    const { c, frame, pass } = play([slide('one', [{ effect: 'fade' }])]);
    expect(frame('one-a')!.visible).toBe(false);
    c.next(); pass(200);
    expect(frame('one-a')!.opacity).toBeCloseTo(0.5);
    pass(200);
    expect(frame('one-a')).toMatchObject({ visible: true, opacity: 1 });
  });
  it('counts every fast click', () => {
    const { c, where } = play([slide('one', [{}, {}]), slide('two', [{}]), slide('three')]);
    for (let i = 0; i < 4; i++) c.next();
    expect(where()).toBe('two:1');
  });
  it('jumps running effects to their end, or lets them overlap', () => {
    const slides = () => [slide('one', [{ effect: 'fade' }, { target: 'one-b', effect: 'fade' }])];
    const cut = play(slides()); cut.c.next(); cut.pass(100); cut.c.next();
    expect(cut.frame('one-a')!.opacity).toBe(1);
    const both = play(slides(), { settings: { overlapClicks: true } }); both.c.next(); both.pass(100); both.c.next();
    expect(both.frame('one-a')!.opacity).toBeCloseTo(0.25);
  });
});

describe('going back', () => {
  it('returns to the state before the last step', () => {
    const { c, pass, frame, where } = play([slide('one', [{ effect: 'fade' }, { target: 'one-b', effect: 'fade' }])]);
    c.next(); pass(500); c.next(); pass(500);
    expect(c.previous()).toBe('step');
    expect(where()).toBe('one:1');
    expect(frame('one-a')).toMatchObject({ visible: true, opacity: 1 });
    expect(frame('one-b')!.visible).toBe(false);
    c.previous();
    expect(frame('one-a')!.visible).toBe(false);
  });
  it('shows the previous slide finished, without a transition and with its loops alive', () => {
    const slides = [slide('one', [{ effect: 'fade' }, { cls: 'emphasis', effect: 'spin', target: 'one-b', repeat: { mode: 'until-next' }, options: { degrees: 360 } }]),
      slide('two', [], { transition: transition({ type: 'fade' }) })];
    const { c, pass, frame, where } = play(slides);
    c.next(); c.next(); c.next(); pass(1000);
    expect(where()).toBe('two:0');
    expect(c.previous()).toBe('slide');
    expect(where()).toBe('one:2');
    expect(c.getState().transition).toBeNull();
    expect(frame('one-a')).toMatchObject({ visible: true, opacity: 1 });
    pass(100);
    expect(frame('one-b')!.rotate).toBeCloseTo(90);
    expect(isMoving(c.timeline, c.head(), false)).toBe(true);
  });
  it('does nothing before the first slide', () => {
    const { c, where } = play([slide('one'), slide('two')]);
    expect(c.previous()).toBe('none');
    expect(where()).toBe('one:0');
  });
});

describe('order of slides', () => {
  const four = () => [slide('one', [], { hidden: true }), slide('two'), slide('three', [], { hidden: true }), slide('four')];
  it('skips hidden slides both ways', () => {
    const { c, where } = play(four());
    expect(where()).toBe('two:0');
    c.next(); expect(where()).toBe('four:0');
    c.previous(); expect(where()).toBe('two:0');
    expect(c.previous()).toBe('none');
  });
  it('opens a hidden slide when asked for by number, and goes on from there', () => {
    const { c, where } = play(four());
    c.goTo(2); expect(where()).toBe('three:0');
    c.next(); expect(where()).toBe('four:0');
    expect(play(four(), { start: 2 }).where()).toBe('three:0');
  });
  it('plays a deck in which every slide is hidden', () => {
    const { c, where } = play([slide('one', [], { hidden: true }), slide('two', [], { hidden: true })]);
    c.next(); expect(where()).toBe('two:0');
  });
  it('ends after the last slide and can come back', () => {
    const { c, where } = play([slide('one', [{}])]);
    c.next();
    expect(c.next()).toBe('end');
    expect(c.getState().ended).toBe(true);
    expect(c.next()).toBe('exit');
    expect(c.previous()).toBe('slide');
    expect([where(), c.getState().ended]).toEqual(['one:1', false]);
  });
  it('starts over when the deck loops', () => {
    const { c, where } = play([slide('one', [{}]), slide('two')], { settings: { loop: true } });
    c.next(); c.next(); expect(where()).toBe('two:0');
    expect(c.next()).toBe('slide'); expect(where()).toBe('one:0');
  });
  it('goes to the first and last slide that are shown', () => {
    const { c, where } = play([...four(), slide('five', [], { hidden: true })]);
    c.last(); expect(where()).toBe('four:0');
    c.first(); expect(where()).toBe('two:0');
  });
});

describe('transitions', () => {
  const two = () => [slide('one'), slide('two', [{ start: along, effect: 'fade' }, { target: 'two-b' }], { transition: transition({ type: 'push', duration: 600 }) }), slide('three')];
  it('starts the automatic step when the transition is over', () => {
    const { c, pass, frame, at } = play(two());
    c.next();
    expect(c.getState()).toMatchObject({ transition: at(), from: { slideId: 'one' } });
    pass(500);
    expect(frame('two-a')!.visible).toBe(false);
    pass(300);
    expect(c.getState()).toMatchObject({ transition: null, from: null });
    expect(frame('two-a')!.opacity).toBeCloseTo(0.5);
  });
  it('a click during the transition ends it and plays the step', () => {
    const { c, pass, frame, where } = play(two());
    c.next(); pass(100);
    expect(c.next()).toBe('step');
    expect(where()).toBe('two:1');
    expect(c.getState().transition).toBeNull();
    expect(frame('two-a')).toMatchObject({ visible: true, opacity: 1 });
  });
  it('a slide left in the middle of its transition is shown as it arrived', () => {
    const { c } = play([slide('one'), slide('two', [{ start: along }], { transition: transition({ type: 'push' }) }), slide('three', [], { transition: transition({ type: 'fade' }) })]);
    c.next(); c.next();
    const { from } = c.getState();
    expect(from!.slideId).toBe('two');
    expect(evaluate(timelineOf(c.slideOf(from!)), c.slideOf(from!), c.deck, c.head(from!)).get('two-a')!.visible).toBe(false);
  });
  it('a morph at the very start, and a jump to the same slide, have nothing to start from', () => {
    const { c } = play([slide('one', [], { transition: transition({ type: 'morph' }) })]);
    expect(c.getState().transition).toBeNull();
    c.goTo(0);
    expect(c.getState().transition).toBeNull();
  });
});

describe('moving on by itself', () => {
  it('waits for the automatic animations, then the set time', () => {
    const { c, pass, where } = play([slide('one', [{ start: along }], { transition: transition({ autoAdvance: 1000 }) }), slide('two')]);
    expect(c.advanceAt()).toBe(1000 + 400 + 1000);
    pass(1399); expect(where()).toBe('one:0');
    pass(1); expect(where()).toBe('two:0');
    expect(c.advanceAt()).toBeNull();
  });
  it('plays the click steps too instead of leaving them out', () => {
    const { pass, where } = play([slide('one', [{}], { transition: transition({ autoAdvance: 100 }) }), slide('two')]);
    pass(100); expect(where()).toBe('one:1');
    pass(499); expect(where()).toBe('one:1');
    pass(1); expect(where()).toBe('two:0');
  });
  it('holds while the screen is black and then waits its full time', () => {
    const { c, pass, where } = play([slide('one', [], { transition: transition({ autoAdvance: 1000 }) }), slide('two')]);
    c.setScreen('black'); pass(5000); expect(where()).toBe('one:0');
    c.setScreen('black'); pass(900); expect(where()).toBe('one:0');
    pass(100); expect(where()).toBe('two:0');
  });
  it('is left to the presenter in a window that follows', () => {
    const { c, pass, where } = play([slide('one', [], { transition: transition({ autoAdvance: 10 }) }), slide('two')], { follow: true });
    pass(5000);
    expect([c.advanceAt(), where()]).toEqual([null, 'one:0']);
  });
});

describe('screens, links and objects', () => {
  it('any move brings the slide back from black without going on', () => {
    const { c, where } = play([slide('one'), slide('two')]);
    c.setScreen('black'); expect(c.getState().screen).toBe('black');
    c.setScreen('white'); expect(c.getState().screen).toBe('white');
    expect(c.next()).toBe('screen');
    expect([where(), c.getState().screen]).toEqual(['one:0', 'slide']);
    c.setScreen('white'); c.setScreen('white');
    expect(c.getState().screen).toBe('slide');
  });
  it('runs an object sequence click by click and starts it over', () => {
    const on = { on: 'object', elementId: 'one-b' } as const;
    const { c, frame, pass, where } = play([slide('one', [{ start: on, effect: 'fade' }, { start: on, cls: 'exit', effect: 'fadeOut' }]), slide('two')]);
    expect(c.hit(['one-a'])).toBeNull();
    expect(c.hit(['one-b'])).toEqual({ kind: 'sequence', id: 'one-b' });
    expect(frame('one-a')!.visible).toBe(false);
    run(c, { do: 'press', ids: ['one-b'] }); pass(400);
    expect(frame('one-a')).toMatchObject({ visible: true, opacity: 1 });
    run(c, { do: 'press', ids: ['one-b'] }); pass(400);
    expect(frame('one-a')!.visible).toBe(false);
    run(c, { do: 'press', ids: ['one-b'] }); pass(200);
    expect(frame('one-a')!.opacity).toBeCloseTo(0.5);
    expect(where()).toBe('one:0');
    run(c, { do: 'press', ids: ['one-a'] });
    expect(where()).toBe('two:0');
  });
  it('follows links from the innermost element out', () => {
    const slides = [slide('one'), slide('two'), slide('three')];
    slides[0].elements = [box('jump', { link: { type: 'slide', slideId: 'three' } }), box('end', { link: { type: 'action', action: 'last' } }), box('web', { link: { type: 'url', url: 'https://koomean.com' } })];
    slides[2].elements = [box('back', { link: { type: 'action', action: 'prev' } })];
    const { c, where } = play(slides);
    expect(c.hit(['inner', 'web'])).toEqual({ kind: 'link', link: { type: 'url', url: 'https://koomean.com' } });
    run(c, { do: 'press', ids: ['inner', 'jump'] }); expect(where()).toBe('three:0');
    run(c, { do: 'press', ids: ['back'] }); expect(where()).toBe('two:0');
  });
});

describe('snapshots', () => {
  const slides = () => [slide('one', [{ start: along, cls: 'emphasis', effect: 'spin', options: { degrees: 360 }, repeat: { mode: 'until-slide-end' } }, { target: 'one-b' }]),
    slide('two', [], { transition: transition({ type: 'push', duration: 1000 }) })];
  const follower = (from: Slide[]) => {
    let time = 777_000;
    const deck = makeDeck({ slides: from }), c = new PlayController(deck, { now: () => time, follow: true });
    return { c, pass: (ms: number) => { time += ms; c.tick(); } };
  };
  it('carry the running clocks over to a window with another clock', () => {
    const list = slides(), lead = play(list), other = follower(list);
    lead.pass(130); lead.c.next(); lead.pass(70);
    expect(other.c.apply(JSON.parse(JSON.stringify(lead.c.snapshot())))).toBe(true);
    expect(other.c.step).toBe(1);
    const now = evaluate(other.c.timeline, other.c.slide, other.c.deck, other.c.head()).get('one-a')!;
    expect(now.rotate).toBeCloseTo(lead.frame('one-a')!.rotate);
    lead.c.next(); lead.pass(250);
    other.pass(250);
    other.c.apply(lead.c.snapshot());
    expect(other.c.now() - other.c.getState().transition!).toBeCloseTo(250);
    expect(other.c.getState().from!.slideId).toBe('one');
    other.pass(750);
    expect(other.c.getState().transition).toBeNull();
  });
  it('a repeated snapshot changes nothing, so the picture does not jump', () => {
    const list = slides(), lead = play(list), other = follower(list);
    lead.c.next(); other.c.apply(lead.c.snapshot());
    const before = other.c.getState();
    let calls = 0; other.c.subscribe(() => { calls++; });
    lead.pass(500); other.pass(512);
    other.c.apply(lead.c.snapshot());
    expect(other.c.getState()).toBe(before);
    expect(calls).toBe(0);
  });
  it('carry screens, the end and object sequences, and refuse unknown slides', () => {
    const on = { on: 'object', elementId: 'one-b' } as const, list = [slide('one', [{ start: on }])];
    const lead = play(list), other = follower(list);
    lead.c.trigger('one-b'); lead.c.setScreen('black');
    other.c.apply(lead.c.snapshot());
    expect(other.c.getState()).toMatchObject({ screen: 'black', current: { sequences: { 'one-b': { step: 0 } } } });
    lead.c.next(); lead.c.next(); other.c.apply(lead.c.snapshot());
    expect(other.c.getState()).toMatchObject({ screen: 'slide', ended: true });
    expect(follower([slide('other')]).c.apply(lead.c.snapshot())).toBe(false);
  });
  it('survive a slide left before it had arrived', () => {
    const list = [slide('one'), slide('two', [{ start: along }], { transition: transition({ type: 'push' }) }), slide('three', [], { transition: transition({ type: 'push' }) })];
    const lead = play(list), other = follower(list);
    lead.c.next(); lead.c.next();
    other.c.apply(JSON.parse(JSON.stringify(lead.c.snapshot())));
    expect(other.c.getState().from!.starts).toEqual([Infinity]);
  });
});

describe('an edited deck', () => {
  it('stays on the same slide and step', () => {
    const { c, deck, where } = play([slide('one'), slide('two', [{}, {}])]);
    c.next(); c.next(); c.next(); expect(where()).toBe('two:2');
    c.setDeck({ ...deck, slides: [slide('new'), deck.slides[0], { ...deck.slides[1], animations: deck.slides[1].animations.slice(0, 1) }] });
    expect([where(), c.index]).toEqual(['two:1', 2]);
    c.setDeck({ ...deck, slides: [slide('other')] });
    expect(where()).toBe('other:0');
  });
  it('goes on in the place of a slide that was deleted, and stays dark or ended', () => {
    const list = [slide('one'), slide('two'), slide('three', [{}]), slide('four', [], { hidden: true }), slide('five')];
    const without = (...ids: string[]) => ({ ...makeDeck({ slides: list.filter(s => !ids.includes(s.id)) }) });
    const middle = play(list, { start: 1 });
    middle.c.setScreen('black'); middle.c.setDeck(without('two'));
    expect([middle.where(), middle.c.getState().screen]).toEqual(['three:0', 'black']);
    const both = play(list, { start: 2 });
    both.c.setDeck(without('two', 'three')); expect(both.where()).toBe('five:0');
    const last = play(list, { start: 4 });
    last.c.next(); last.c.setDeck(without('five'));
    expect([last.where(), last.c.getState().ended]).toEqual(['three:1', true]);
  });
  it('waits the full time when the slide is told to move on by itself', () => {
    const { c, deck, pass, where } = play([slide('one'), slide('two')]);
    pass(60_000);
    c.setDeck({ ...deck, slides: [{ ...deck.slides[0], transition: transition({ autoAdvance: 2000 }) }, deck.slides[1]] });
    pass(1900); expect(where()).toBe('one:0');
    pass(200); expect(where()).toBe('two:0');
  });
  it('shows a slide the presenter was first to know, as soon as the edited copy is here', () => {
    const list = [slide('one'), slide('two')], edited = [list[0], slide('new', [{}]), list[1]];
    const lead = play(edited), other = play(list, { follow: true });
    lead.c.next(); lead.c.next();
    expect(other.c.apply(lead.c.snapshot())).toBe(false);
    lead.pass(200); other.pass(200);
    other.c.setDeck(lead.deck);
    expect(other.where()).toBe('new:1');
    expect(other.frame('new-a')).toEqual(lead.frame('new-a'));
    // An answer that came later counts, not the one that was kept.
    other.c.setDeck({ ...lead.deck, slides: list }); other.c.apply(lead.c.snapshot()); lead.c.first(); other.c.apply(lead.c.snapshot());
    other.c.setDeck(lead.deck);
    expect(other.where()).toBe('one:0');
  });
});

describe('a window that is not drawn', () => {
  it('does not take a transition for running because nobody looked', () => {
    // No tick() after the time has passed, as in a covered window.
    let time = 1000;
    const list = [slide('one', [], { transition: transition({ type: 'push' }) }), slide('two', [{ start: along }, {}], { transition: transition({ type: 'push' }) }), slide('three', [], { transition: transition({ type: 'push' }) })];
    const c = new PlayController(makeDeck({ slides: list }), { now: () => time });
    time += 5000; c.next(); time += 5000;
    expect(c.snapshot().transition).toBeNull();
    c.next();
    expect(evaluate(c.timeline, c.slide, c.deck, c.head()).get('two-a')).toMatchObject({ visible: true });
    expect(c.getState().current.starts[0]).toBe(6600);
    time += 5000; c.next();
    expect(c.getState().from!.starts).toEqual([6600, 11000]);
  });
  it('is told by the audience window when a slide is due', () => {
    const list = [slide('one', [], { transition: transition({ autoAdvance: 1000 }) }), slide('two')];
    const lead = play(list), other = play(list, { follow: true });
    other.c.apply(lead.c.snapshot());
    expect([other.c.advanceAt(), other.c.dueAt()]).toEqual([null, 2000]);
    other.pass(1500); expect(other.where()).toBe('one:0');
    lead.c.hold(); expect(lead.c.dueAt()).toBe(2000);
    lead.pass(500); lead.c.hold(); expect(lead.c.dueAt()).toBe(2500);
  });
});

describe('isMoving', () => {
  it('stops once everything has played', () => {
    const { c, pass } = play([slide('one', [{ start: along }, {}])]);
    const moving = () => isMoving(c.timeline, c.head(), false);
    expect(moving()).toBe(true); pass(400); expect(moving()).toBe(false);
    c.next(); expect(moving()).toBe(true); pass(400); expect(moving()).toBe(false);
  });
  it('lets a loop finish its pass after the next click', () => {
    const { c, pass } = play([slide('one', [{ start: along, cls: 'emphasis', effect: 'pulse', repeat: { mode: 'until-next' } }, { duration: 10 }])]);
    pass(2100); c.next(); pass(20);
    expect(isMoving(c.timeline, c.head(), false)).toBe(true);
    pass(400);
    expect(isMoving(c.timeline, c.head(), false)).toBe(false);
  });
  it('draws a loop to the end of its pass when the click came before its turn', () => {
    const late = { start: { on: 'after' }, cls: 'emphasis', effect: 'pulse', duration: 1000, repeat: { mode: 'until-next' } } as const;
    const list = () => [slide('one', [{ duration: 1000 }, { ...late, target: 'one-b' }, { duration: 10 }])];
    const both = play(list(), { settings: { overlapClicks: true } });
    both.c.next(); both.pass(200); both.c.next(); both.pass(1700);
    expect(isMoving(both.c.timeline, both.c.head(), true)).toBe(true);
    both.pass(100);
    expect(isMoving(both.c.timeline, both.c.head(), true)).toBe(false);
    const cut = play(list());
    cut.c.next(); cut.pass(200); cut.c.next(); cut.pass(50);
    expect(isMoving(cut.c.timeline, cut.c.head(), false)).toBe(false);
  });
});
