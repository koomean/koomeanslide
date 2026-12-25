import { applyFrame, applySideFrame, ease, evaluate, type Frame, transitionFrame } from '../engine';
import type { Playhead } from '../engine/timeline';
import type { Deck, Id, Slide } from '../model/types';
import type { PlayController, SlidePlay } from './controller';
import { type MorphItem, morphFrame, planMorph } from './morphPlan';
import { elementsById, isMoving, timelineOf } from './timelines';

/** The DOM of one mounted slide. `side` is moved by transitions, `nodes` are its .ks-el boxes. */
export interface Layer { root: HTMLElement; side: HTMLElement; nodes: Map<Id, HTMLElement> }
/** Where a morph is drawn. `redraw` shows the elements that change their look at p; `own` is false inside a React effect. */
export interface MorphStage { layer: Layer; items: MorphItem[]; redraw(p: number, own: boolean): void; backdrop: HTMLElement | null }

export interface PainterHost {
  layers: ReadonlyMap<Id, Layer>;
  morph(): MorphStage | null;
  cover(): HTMLElement | null;
  /** shows finished states only, for people who do not want movement */
  calm(): boolean;
}

/** Frames drawn after the last change. applyFrame gives layers back, and text sharp again, once nothing moved for three. */
const SETTLE = 5;

export type FrameDeck = Pick<Deck, 'size' | 'theme' | 'settings'>;
export function framesAt(deck: FrameDeck, slide: Slide, head: Playhead): Map<Id, Frame> {
  return evaluate(timelineOf(slide), slide, deck, head);
}

/** Every element, also those without a frame: an edit during the show can have taken their animations away. */
export function draw(nodes: ReadonlyMap<Id, HTMLElement>, slide: Slide, frames: Map<Id, Frame>): void {
  const elements = elementsById(slide);
  for (const [id, node] of nodes) {
    const el = elements.get(id);
    if (el) applyFrame(node, el, frames.get(id));
  }
}
const show = (node: HTMLElement, visible: boolean): void => {
  const value = visible ? '' : 'hidden';
  if (node.style.visibility !== value) node.style.visibility = value;
};

/** Draws a controller's state onto mounted slides, and keeps drawing for as long as something moves. */
export class Painter {
  private raf = 0;
  private timer = 0;
  private quiet = 0;
  private running = false;
  private readonly controller: PlayController;
  private readonly host: PainterHost;
  /** frame times for the performance check, filled only when someone set it to a list */
  static trace: number[] | null = null;

  constructor(controller: PlayController, host: PainterHost) { this.controller = controller; this.host = host; }

  start(): void { this.running = true; this.wake(); }
  stop(): void { this.running = false; cancelAnimationFrame(this.raf); clearTimeout(this.timer); this.raf = 0; }
  /** Something changed: draw now and go on drawing. */
  wake(): void {
    if (!this.running) return;
    this.quiet = 0;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (): void => {
    this.raf = 0;
    if (!this.running) return;
    const began = Painter.trace ? performance.now() : 0;
    const { controller } = this;
    controller.tick();
    const moving = this.paint();
    if (Painter.trace) Painter.trace.push(performance.now() - began);
    this.quiet = moving ? 0 : this.quiet + 1;
    clearTimeout(this.timer);
    if (this.quiet < SETTLE) { this.raf ||= requestAnimationFrame(this.frame); return; }
    const { transition } = controller.getState(), advance = controller.advanceAt();
    const due = transition === null ? advance : transition + controller.slide.transition.duration;
    if (due !== null) this.timer = window.setTimeout(() => this.wake(), Math.max(0, due - controller.now()));
  };

  private head(play: SlidePlay, now: number): Playhead {
    const head = this.controller.head(play, now);
    return this.host.calm() ? { ...head, starts: head.starts.map(at => Math.min(at, now)), frozen: true } : head;
  }

  /** Writes the state of this moment. True while something is still moving. `own` is false when React called. */
  paint(own = true): boolean {
    const { controller, host } = this, { deck } = controller, now = controller.now(), state = controller.getState();
    const slide = controller.slide, layer = host.layers.get(slide.id);
    if (!layer) return true;   // React has not mounted it yet
    const head = this.head(state.current, now), overlap = deck.settings.overlapClicks;
    let moving = isMoving(timelineOf(slide), head, overlap);

    const { duration, type } = slide.transition;
    const passed = state.transition === null || host.calm() ? 1 : Math.min(1, Math.max(0, (now - state.transition) / Math.max(1, duration)));
    const busy = passed < 1, morph = busy && type === 'morph' ? host.morph() : null;
    const cover = host.cover(), shade = (color: string) => { if (cover && cover.style.backgroundColor !== color) cover.style.backgroundColor = color; };
    if (busy) moving = true;
    const old = busy && state.from ? controller.slideOf(state.from) : null, oldLayer = old ? host.layers.get(old.id) : undefined;
    for (const other of host.layers.values()) if (other !== layer && other !== oldLayer) show(other.root, false);

    if (morph) {
      shade('');   // the slide before may have been left while it was still coming out of black
      const p = ease(slide.transition.easing, passed);
      show(layer.root, false);
      if (oldLayer) show(oldLayer.root, false);
      show(morph.layer.root, true);
      if (morph.backdrop) morph.backdrop.style.opacity = String(Math.min(1, Math.max(0, p)));
      for (const item of morph.items) {
        const node = item.how === 'redraw' ? undefined : morph.layer.nodes.get(item.el.id);
        if (node) applyFrame(node, item.el, morphFrame(item, p));
      }
      morph.redraw(p, own);
      return true;
    }

    draw(layer.nodes, slide, framesAt(deck, slide, head));
    show(layer.root, true);
    if (!busy || type === 'morph') { applySideFrame(layer.side, undefined, deck.size); shade(''); return moving; }
    const { from, to, cover: dark } = transitionFrame(slide.transition, passed, deck.size);
    applySideFrame(layer.side, to, deck.size);
    if (oldLayer && old && state.from) {
      show(oldLayer.root, from !== null);
      if (from) {
        draw(oldLayer.nodes, old, framesAt(deck, old, this.head(state.from, now)));
        applySideFrame(oldLayer.side, from, deck.size);
      }
    }
    shade(dark ?? '');
    return moving;
  }

  /** Works out a morph from the moment the old slide was left. */
  plan(): MorphItem[] {
    const { controller } = this, state = controller.getState(), slide = controller.slide, { deck } = controller;
    if (!state.from) return [];
    const old = controller.slideOf(state.from), at = state.transition ?? controller.now();
    const waiting: Playhead = { now: at, starts: [], sequences: {} };
    return planMorph(old, framesAt(deck, old, this.head(state.from, at)), slide, framesAt(deck, slide, waiting));
  }
}
