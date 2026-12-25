import type { Playhead, Timeline } from '../engine/timeline';
import { findElement } from '../model/transform';
import type { Deck, ElementBase, Id, Slide } from '../model/types';
import { readPlay, rebase, writePlay, type PlaySnapshot } from './snapshot';
import { finishedStarts, timelineOf } from './timelines';

export type { PlaySnapshot } from './snapshot';
export type Screen = 'slide' | 'black' | 'white';

/** How far one slide has played. Times are on the controller's clock. */
export interface SlidePlay {
  slideId: Id;
  /** when each step began; the last one is the current step. The first can lie ahead, while a transition runs. */
  starts: number[];
  /** steps before this one are over, whatever their start times say */
  settled: number;
  sequences: Playhead['sequences'];
}
export interface PlayState {
  current: SlidePlay;
  /** The slide being left. Null at the start of a show, where a transition begins on an empty stage. */
  from: SlidePlay | null;
  /** when the running transition began, or null */
  transition: number | null;
  screen: Screen;
  /** past the last slide */
  ended: boolean;
}
/** What a request to go on led to. 'exit' means the end screen was already showing. */
export type Outcome = 'step' | 'slide' | 'end' | 'exit' | 'screen' | 'none';
export type Hit = { kind: 'sequence'; id: Id } | { kind: 'link'; link: NonNullable<ElementBase['link']> };

export interface ControllerOptions {
  /** index of the first slide */
  start?: number;
  /** ms on any steady clock */
  now?: () => number;
  /** Another window decides. This one only shows what snapshots say and never moves on by itself. */
  follow?: boolean;
}
type Arrive = 'transition' | 'cut' | 'finished';

/** Plays a deck: which slide, which step, since when. Knows nothing about drawing, so it can be tested without a screen. */
export class PlayController {
  private deckValue: Deck;
  private state: PlayState;
  private readonly clock: () => number;
  private readonly listeners = new Set<() => void>();
  /** automatic advance waits its full time again after a blank screen */
  private heldUntil = -Infinity;
  /** A snapshot about a slide this deck does not have yet, kept until an edited copy brings it. */
  private early: { snapshot: PlaySnapshot; at: number } | null = null;
  follow: boolean;

  constructor(deck: Deck, options: ControllerOptions = {}) {
    this.deckValue = deck;
    this.clock = options.now ?? (() => performance.now());
    this.follow = options.follow ?? false;
    const index = Math.min(Math.max(0, options.start ?? 0), deck.slides.length - 1);
    const slide = deck.slides[index].hidden && options.start === undefined ? deck.slides[this.visible()[0]] : deck.slides[index];
    this.state = { current: { slideId: slide.id, starts: [], settled: 0, sequences: {} }, from: null, transition: null, screen: 'slide', ended: false };
    this.state = this.arrive(slide, 'transition', null);
  }

  /* -------------------------------------------------------------- reading */

  readonly subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  readonly getState = (): PlayState => this.state;
  now(): number { return this.clock(); }

  get deck(): Deck { return this.deckValue; }
  get index(): number { return this.indexOf(this.state.current.slideId); }
  get slide(): Slide { return this.deck.slides[this.index]; }
  get timeline(): Timeline { return timelineOf(this.slide); }
  /** clicks made on this slide so far */
  get step(): number { return this.state.current.starts.length - 1; }
  get stepCount(): number { return this.timeline.steps.length - 1; }

  private indexOf(id: Id): number { return Math.max(0, this.deck.slides.findIndex(s => s.id === id)); }
  slideOf(play: SlidePlay): Slide { return this.deck.slides[this.indexOf(play.slideId)]; }

  /** Slides that are shown in order. A deck whose slides are all hidden plays them all. */
  visible(): number[] {
    const all = this.deck.slides.map((_, i) => i), shown = all.filter(i => !this.deck.slides[i].hidden);
    return shown.length ? shown : all;
  }
  /** The slide after this one, or null when the show ends here. */
  following(index = this.index): number | null {
    const shown = this.visible();
    return shown.find(i => i > index) ?? (this.deck.settings.loop ? shown[0] : null);
  }
  preceding(index = this.index): number | null {
    const shown = this.visible();
    return shown.filter(i => i < index).at(-1) ?? null;
  }

  head(play: SlidePlay = this.state.current, now = this.now()): Playhead {
    return { now, starts: play.starts, sequences: play.sequences, settled: play.settled };
  }

  /** What a click on these elements would do. Ids run from the innermost element outwards. */
  hit(ids: Id[]): Hit | null {
    const { slide, timeline } = this;
    for (const id of ids) {
      const link = findElement(slide, id)?.el.link;
      if (timeline.sequences.some(s => s.elementId === id) && link?.type !== 'slide' && link?.type !== 'action') return { kind: 'sequence', id };
      if (link) return { kind: 'link', link };
    }
    return null;
  }

  /* ------------------------------------------------------------- changing */

  private set(patch: Partial<PlayState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  /** The state in which `slide` is on screen. `leaving` is the slide a transition starts from. */
  private arrive(slide: Slide, how: Arrive, leaving: SlidePlay | null): PlayState {
    const now = this.now(), base = { screen: 'slide', ended: false } as const;
    const play = { slideId: slide.id, sequences: {} };
    if (how === 'finished') {
      const tl = timelineOf(slide);
      return { ...base, current: { ...play, ...finishedStarts(tl, tl.steps.length - 1, now) }, from: null, transition: null };
    }
    const { type, duration } = slide.transition;
    // A morph needs a slide to start from, and a slide cannot make room for itself.
    const plays = how === 'transition' && type !== 'none' && duration > 0 && leaving?.slideId !== slide.id && (type !== 'morph' || leaving !== null);
    return { ...base, current: { ...play, starts: [plays ? now + duration : now], settled: 0 }, from: plays ? leaving : null, transition: plays ? now : null };
  }

  /** By the clock, not by tick(): a window in the background is not drawn, so nobody calls that in time. */
  private get arriving(): boolean {
    const { transition } = this.state;
    return transition !== null && this.now() < transition + this.slide.transition.duration;
  }

  private leaving(): SlidePlay | null {
    const { current, ended } = this.state;
    if (ended) return null;
    if (!this.arriving) return current;
    // The slide never finished arriving, so what it starts by itself has not happened.
    return { ...current, starts: [Infinity] };
  }

  private show(index: number, how: Arrive): void {
    this.heldUntil = -Infinity;
    this.set(this.arrive(this.deck.slides[index], how, how === 'transition' ? this.leaving() : null));
  }

  /** Next step, or the next slide after the last step. Every call counts, however fast they come. */
  next(): Outcome {
    const { screen, ended, current } = this.state;
    if (screen !== 'slide') { this.setScreen('slide'); return 'screen'; }
    if (ended) return 'exit';
    const { steps } = this.timeline, now = this.now();
    if (this.step >= steps.length - 1) return this.nextSlide();
    const starts = [...current.starts];
    // Clicked before the slide had arrived: what would have played by itself counts as done.
    if (this.arriving) starts[0] = now - steps[0].duration;
    starts.push(now);
    this.set({ current: { ...current, starts }, from: null, transition: null });
    return 'step';
  }

  /** The next slide, leaving out steps that are still to come. */
  nextSlide(): Outcome {
    if (this.state.ended) return 'exit';
    const index = this.following();
    if (index === null) { this.set({ ended: true, screen: 'slide', from: null, transition: null }); return 'end'; }
    if (index === this.index) this.show(index, 'cut'); else this.show(index, 'transition');
    return 'slide';
  }

  /** Back to before the last step, or to the finished previous slide. */
  previous(): Outcome {
    const { screen, ended, current } = this.state;
    if (screen !== 'slide') { this.setScreen('slide'); return 'screen'; }
    if (ended) { this.show(this.index, 'finished'); return 'slide'; }
    if (this.step > 0) {
      const back = finishedStarts(this.timeline, this.step - 1, this.now());
      this.heldUntil = -Infinity;
      this.set({ current: { ...current, ...back }, from: null, transition: null });
      return 'step';
    }
    return this.previousSlide();
  }

  previousSlide(): Outcome {
    if (this.state.ended) { this.show(this.index, 'finished'); return 'slide'; }
    const index = this.preceding();
    if (index === null) return 'none';
    this.show(index, 'finished');
    return 'slide';
  }

  goTo(target: number | Id, how: Arrive = 'transition'): Outcome {
    const index = typeof target === 'number' ? target : this.deck.slides.findIndex(s => s.id === target);
    if (!this.deck.slides[index]) return 'none';
    this.show(index, how);
    return 'slide';
  }
  first(): Outcome { return this.goTo(this.visible()[0]); }
  last(): Outcome { return this.goTo(this.visible().at(-1)!); }

  /** Asking for the screen that is already showing brings the slide back. */
  setScreen(screen: Screen): void {
    const next = screen === this.state.screen ? 'slide' : screen;
    if (next === this.state.screen) return;
    if (next === 'slide') this.hold();
    this.set({ screen: next });
  }

  /** Plays the next part of an element's own sequence. After the last part the next click starts it over. */
  trigger(id: Id): Outcome {
    const seq = this.timeline.sequences.find(s => s.elementId === id);
    if (!seq || this.state.ended) return 'none';
    const { current } = this.state, old = current.sequences[id], now = this.now();
    const begun = old && old.starts.length < seq.steps.length ? old.starts : [];
    const starts = [...begun, now];
    this.set({ current: { ...current, sequences: { ...current.sequences, [id]: { step: starts.length - 1, starts } } } });
    return 'step';
  }

  /** Follows a link inside the deck. Web addresses are left to the caller, who has the user's click to open them with. */
  followLink(link: NonNullable<ElementBase['link']>): Outcome {
    if (link.type === 'slide') return this.goTo(link.slideId);
    if (link.type !== 'action') return 'none';
    if (link.action === 'first') return this.first();
    if (link.action === 'last') return this.last();
    return link.action === 'next' ? this.nextSlide() : this.previousSlide();
  }

  /* ----------------------------------------------------------------- time */

  /** When a slide that moves on by itself has been shown for its time, whoever decides. Null when it waits for a click. */
  dueAt(): number | null {
    const { current, ended, screen } = this.state, { autoAdvance } = this.slide.transition;
    if (autoAdvance === null || ended || screen !== 'slide') return null;
    const step = this.timeline.steps[this.step];
    return Math.max(current.starts[this.step] + (step?.duration ?? 0), this.heldUntil) + autoAdvance;
  }
  /** When this window has to move the show on by itself. */
  advanceAt(): number | null { return this.follow ? null : this.dueAt(); }
  /** Automatic advance starts waiting anew, because nobody could see the slide until now. */
  hold(): void { this.heldUntil = this.now(); }

  /** Does what is due by now. Call it on every frame and at the time advanceAt() names. */
  tick(): void {
    if (this.state.transition !== null && !this.arriving) this.set({ from: null, transition: null });
    const due = this.advanceAt();
    if (due !== null && this.now() >= due) this.next();
  }

  /* ------------------------------------------------------- other windows */

  /** The whole state with times as ms that have passed, so a window with another clock can follow exactly. */
  snapshot(): PlaySnapshot {
    const { current, screen, ended } = this.state, now = this.now(), { from, transition } = this.arriving ? this.state : { from: null, transition: null };
    return { v: 1, play: writePlay(current, now), from: from && writePlay(from, now), transition: transition === null ? null : now - transition, screen, ended };
  }

  /**
   * Takes over a snapshot that came at `now`. False when it is about a slide this deck does not have. That happens when the
   * other window was first to load an edited deck, so setDeck tries again.
   */
  apply(snapshot: PlaySnapshot, now = this.now()): boolean {
    const known = (id: Id) => this.deck.slides.some(s => s.id === id);
    if (snapshot.v !== 1) return false;
    this.early = known(snapshot.play.slideId) ? null : { snapshot, at: now };
    if (this.early) return false;
    const { state } = this, current = rebase(state.current, readPlay(snapshot.play, now));
    const from = snapshot.from && known(snapshot.from.slideId) ? rebase(state.from, readPlay(snapshot.from, now)) : null;
    const begun = snapshot.transition === null ? null : now - snapshot.transition;
    const transition = begun !== null && state.transition !== null && current === state.current ? state.transition : begun;
    const { screen, ended } = snapshot;
    if (screen === 'slide' && state.screen !== 'slide') this.hold();
    if (current !== state.current || from !== state.from || transition !== state.transition || screen !== state.screen || ended !== state.ended) {
      this.set({ current, from, transition, screen, ended });
    }
    return true;
  }

  /** Goes on with an edited copy of the deck, on the same slide where possible. */
  setDeck(deck: Deck): void {
    const old = this.deckValue, { current, screen, ended } = this.state, same = deck.slides.find(s => s.id === current.slideId), { early } = this;
    this.deckValue = deck;
    if (early && this.apply(early.snapshot, early.at)) return;
    if (!same) {
      // The slide is gone. What now stands in its place comes up, or the finished slide before when it was the last one.
      const before = old.slides.slice(0, old.slides.findIndex(s => s.id === current.slideId)).reverse().find(s => deck.slides.some(d => d.id === s.id));
      const place = before ? deck.slides.findIndex(d => d.id === before.id) + 1 : 0, shown = this.visible(), next = ended ? undefined : shown.find(i => i >= place);
      this.heldUntil = -Infinity;
      this.set({ ...this.arrive(deck.slides[next ?? shown.at(-1)!], next === undefined ? 'finished' : 'cut', null), screen, ended });
      return;
    }
    // A slide that has only now been told to move on by itself does not do so at once.
    if (same.transition.autoAdvance !== old.slides.find(s => s.id === same.id)?.transition.autoAdvance) this.hold();
    const steps = timelineOf(same).steps.length;
    this.set({
      from: null, transition: null,
      current: { ...current, starts: current.starts.slice(0, steps).map(at => Math.min(at, this.now())), settled: Math.min(current.settled, steps - 1) },
    });
  }
}
