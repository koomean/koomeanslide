import { startTransition, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { morphElement } from '../engine';
import type { Deck, Id, Pt, Slide, SlideElement, Theme } from '../model/types';
import { AssetProvider } from '../render/assets';
import { ElementView } from '../render/ElementView';
import { SlideView } from '../render/SlideView';
import type { PlayController } from './controller';
import type { MorphItem } from './morphPlan';
import { type Layer, type MorphStage, Painter } from './painter';
import { useReduceMotion } from './preferences';
import { splitsOf } from './timelines';
import { useFontsReady } from './useFontsReady';
import './player.css';

export interface SlidePlayerHandle {
  /** Screen position to slide px. Null before the first layout. */
  toSlide(clientX: number, clientY: number): Pt | null;
  /** Ids of the elements at an event's target, innermost first. */
  idsAt(target: EventTarget | null): Id[];
}
export interface SlidePlayerProps {
  deck: Deck;
  controller: PlayController;
  /** picture URLs, from useDeckAssets or the files of a shared deck */
  assets: (id: Id) => string | undefined;
  /** drawn on top of the slide, in slide px */
  children?: ReactNode;
  className?: string;
  /** keeps the following slide mounted, so it starts without a hitch */
  preload?: boolean;
  ref?: Ref<SlidePlayerHandle>;
}

/** One deck playing, driven by a controller. Fills its parent and keeps the slide's shape. */
export function SlidePlayer({ deck, controller, assets, children, className, preload = true, ref }: SlidePlayerProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const ready = useFontsReady(deck), calm = useReduceMotion();
  const box = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), cover = useRef<HTMLDivElement>(null);
  const layers = useRef(new Map<Id, Layer>()), morph = useRef<MorphStage | null>(null), calmRef = useRef(calm);
  calmRef.current = calm;
  const painter = useMemo(() => new Painter(controller, {
    layers: layers.current, morph: () => morph.current, cover: () => cover.current, calm: () => calmRef.current,
  }), [controller]);

  /* ---------------------------------------------------------------- size */
  const scale = useRef(0);
  useLayoutEffect(() => {
    const node = box.current!, inner = stage.current!;
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = node;
      const s = Math.min(w / deck.size.w, h / deck.size.h);
      scale.current = s;
      // Whole device pixels, so the edges of the slide are sharp.
      const ratio = window.devicePixelRatio || 1, snap = (v: number) => Math.round(v * ratio) / ratio;
      inner.style.transform = `translate(${snap((w - deck.size.w * s) / 2)}px, ${snap((h - deck.size.h * s) / 2)}px) scale(${s})`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(node);
    return () => watch.disconnect();
  }, [deck.size.w, deck.size.h]);

  useImperativeHandle(ref, () => ({
    toSlide(clientX, clientY) {
      const rect = stage.current?.getBoundingClientRect();
      return rect && scale.current ? { x: (clientX - rect.left) / scale.current, y: (clientY - rect.top) / scale.current } : null;
    },
    idsAt(target) {
      const ids: Id[] = [];
      for (let node = target instanceof Element ? target.closest<HTMLElement>('.ks-el') : null; node; node = node.parentElement?.closest<HTMLElement>('.ks-el') ?? null) {
        if (node.dataset.id) ids.push(node.dataset.id);
      }
      return ids;
    },
  }), []);

  /* ------------------------------------------------------------ mounted slides */
  const [warm, setWarm] = useState<Id | null>(null);
  const current = state.current.slideId, leaving = state.from?.slideId ?? null;
  useEffect(() => {
    if (!preload || leaving) return;
    const next = controller.following();
    const id = next === null ? null : deck.slides[next].id;
    // A moment later and in small pieces, so the slide that has just arrived is not held up.
    const timer = setTimeout(() => startTransition(() => setWarm(id)), 350);
    return () => clearTimeout(timer);
  }, [preload, current, leaving, controller, deck]);
  // In deck order, so no mounted slide is ever moved in the page.
  const mounted = deck.slides.filter(s => s.id === current || s.id === leaving || s.id === warm);
  const slide = controller.slide;
  const morphing = ready && !calm && leaving !== null && slide.transition.type === 'morph';
  // The plan belongs to one departure. `state.from` is a new object for each.
  const plan = useMemo(() => (morphing ? painter.plan() : null), [morphing, state.from, painter]);

  useLayoutEffect(() => { if (ready) { painter.paint(false); painter.wake(); } }, [painter, ready, state, deck, plan, calm, warm]);
  useEffect(() => { if (!ready) return; painter.start(); return () => painter.stop(); }, [painter, ready]);

  return (
    <div ref={box} className={`pl-box${className ? ` ${className}` : ''}`}>
      <div ref={stage} className="pl-stage" style={{ width: deck.size.w, height: deck.size.h, visibility: ready ? undefined : 'hidden' }}>
        <AssetProvider value={assets}>
          {mounted.map(s => <SlideLayer key={s.id} slide={s} deck={deck} layers={layers.current} />)}
          {plan && state.from && <MorphLayer key={`${state.from.slideId}>${current}@${state.transition}`} items={plan} from={controller.slideOf(state.from)} to={slide} deck={deck} stage={morph} />}
        </AssetProvider>
        <div ref={cover} className="pl-cover" />
        {children}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- layers */

/** Nodes of one mounted slide, in a form the painter can use. */
function useLayer(): { layer: Layer; root: Ref<HTMLDivElement>; side: Ref<HTMLDivElement>; onRef: (id: Id, node: HTMLElement | null) => void } {
  const [layer] = useState<Layer>(() => ({ root: null!, side: null!, nodes: new Map() }));
  const onRef = useCallback((id: Id, node: HTMLElement | null) => { if (node) layer.nodes.set(id, node); else layer.nodes.delete(id); }, [layer]);
  const root = useCallback((node: HTMLDivElement | null) => { if (node) layer.root = node; }, [layer]);
  const side = useCallback((node: HTMLDivElement | null) => { if (node) layer.side = node; }, [layer]);
  return { layer, root, side, onRef };
}

function SlideLayer({ slide, deck, layers }: { slide: Slide; deck: Deck; layers: Map<Id, Layer> }) {
  const { layer, root, side, onRef } = useLayer(), { id } = slide;
  useLayoutEffect(() => {
    layers.set(id, layer);
    return () => { if (layers.get(id) === layer) layers.delete(id); };
  }, [id, layer, layers]);
  // Hidden until the painter has written the first frame, so nothing shows at rest for a moment.
  return (
    <div ref={root} className="pl-layer" style={HIDDEN}>
      <div ref={side} className="pl-side"><SlideView slide={slide} deck={deck} mode="play" splits={splitsOf(slide)} elementRef={onRef} /></div>
    </div>
  );
}
const HIDDEN = { visibility: 'hidden' } as const;

/** Tells the elements that change their look how far the morph has come. */
class Progress {
  value = 0;
  private listeners = new Set<() => void>();
  readonly subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  readonly get = () => this.value;
  set(value: number): void { this.value = value; for (const l of [...this.listeners]) l(); }
}

function MorphLayer({ items, from, to, deck, stage }: { items: MorphItem[]; from: Slide; to: Slide; deck: Deck; stage: { current: MorphStage | null } }) {
  const { layer, root, side, onRef } = useLayer(), backdrop = useRef<HTMLDivElement>(null);
  const [progress] = useState(() => new Progress());
  const anyRedraw = items.some(i => i.how === 'redraw');
  const empty = useMemo(() => ({ from: { ...from, elements: [] }, to: { ...to, elements: [] } }), [from, to]);
  useLayoutEffect(() => {
    stage.current = {
      layer, items, backdrop: backdrop.current,
      redraw: (p, own) => {
        if (!anyRedraw || p === progress.value) return;
        // Inside an effect React draws again by itself before the screen does.
        if (own) flushSync(() => progress.set(p)); else progress.set(p);
      },
    };
    return () => { stage.current = null; };
  }, [items, layer, stage, progress, anyRedraw]);
  return (
    <div ref={root} className="pl-layer" style={HIDDEN}>
      <div ref={side} className="pl-side">
        <div className="pl-back"><SlideView slide={empty.from} deck={deck} mode="play" /></div>
        <div className="pl-back" ref={backdrop} style={{ opacity: 0 }}><SlideView slide={empty.to} deck={deck} mode="play" /></div>
        <div className="pl-back ks-slide ks-play">
          {items.map(item => (item.how === 'redraw'
            ? <Changing key={item.el.id} a={item.a} b={item.el} theme={deck.theme} progress={progress} />
            : <ElementView key={`${item.how}${item.el.id}`} el={item.el} theme={deck.theme} mode="play" onRef={onRef} />))}
        </div>
      </div>
    </div>
  );
}

function Changing({ a, b, theme, progress }: { a: SlideElement; b: SlideElement; theme: Theme; progress: Progress }) {
  const p = useSyncExternalStore(progress.subscribe, progress.get);
  return <ElementView el={morphElement(a, b, p, theme)} theme={theme} mode="play" />;
}
