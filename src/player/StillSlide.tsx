import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyFrame } from '../engine';
import { headAt } from '../engine/timeline';
import type { Deck, Id, Slide } from '../model/types';
import { SlideView } from '../render/SlideView';
import { useFontsVersion } from '../render/live';
import { keySlide } from './keySlide';
import { framesAt } from './painter';
import { elementsById, splitsOf, timelineOf } from './timelines';
import './still.css';

/** A slide as it looks once `step` has played, scaled to the width of its parent. Without a step it shows the picture `keySlide` picks. */
export const StillSlide = memo(function StillSlide({ slide, deck, step }: { slide: Slide; deck: Deck; step?: number }) {
  const nodes = useRef(new Map<Id, HTMLElement>());
  const onRef = useCallback((id: Id, node: HTMLElement | null) => { if (node) nodes.current.set(id, node); else nodes.current.delete(id); }, []);
  const fonts = useFontsVersion();
  useLayoutEffect(() => {
    if (step === undefined) return;
    const tl = timelineOf(slide), at = Math.min(step, tl.steps.length - 1), elements = elementsById(slide);
    for (const [id, frame] of framesAt(deck, slide, { ...headAt(tl, at, tl.steps[at].duration), frozen: true })) {
      const node = nodes.current.get(id), el = elements.get(id);
      if (node && el) applyFrame(node, el, frame);
    }
  }, [slide, deck, step, fonts]);
  return (
    <Scaled deck={deck}>
      {step === undefined ? <SlideView slide={keySlide(deck, slide)} deck={deck} mode="static" /> : <SlideView slide={slide} deck={deck} mode="play" splits={splitsOf(slide)} elementRef={onRef} />}
    </Scaled>
  );
});

function Scaled({ deck: { size }, children }: { deck: Deck; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = box.current!, fit = () => { inner.current!.style.transform = `scale(${node.clientWidth / size.w})`; };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(node);
    return () => watch.disconnect();
  }, [size.w]);
  return <div ref={box} className="pl-still" style={{ aspectRatio: `${size.w} / ${size.h}` }}><div ref={inner} className="pl-still-inner">{children}</div></div>;
}

/** Draws its slide once it comes near the screen, so a grid of 300 slides opens at once. */
export function LazySlide({ slide, deck }: { slide: Slide; deck: Deck }) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '300px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} className="pl-lazy" style={{ aspectRatio: `${deck.size.w} / ${deck.size.h}` }}>{near && <StillSlide slide={slide} deck={deck} />}</div>;
}
