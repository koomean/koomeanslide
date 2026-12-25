/** The editing canvas: the slide on its table, everything drawn over it, and the first look at every press. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Deck } from '../../model/types';
import { AssetProvider } from '../../render/assets';
import { SlideView } from '../../render/SlideView';
import { useDeckAssets } from '../../render/useDeck';
import { t } from '../../ui';
import { CanvasPreview, MotionPathOverlay, usePreviewSplits } from '../animate';
import { currentSlide, selectedElements, useEditor } from '../store';
import { useCanvas } from './canvasStore';
import { onDrop, onDragOver } from './drop';
import { hoverAt, pressCanvas, takePress, isDouble, selectForMenu } from './gestures/press';
import { cancelSession, inSession, startSession } from './gestures/session';
import { onWheel, panSession, trackTouch, watchSafariPinch } from './gestures/viewDrag';
import { CanvasMenu } from './menu/CanvasMenu';
import { LinkDialog } from './menu/LinkDialog';
import { TouchBar } from './menu/TouchBar';
import { CropLayer } from './overlay/CropLayer';
import { GridLayer, HoverLayer, MarqueeLayer, SmartGuides } from './overlay/GuideLayer';
import { SelectionLayer } from './overlay/SelectionLayer';
import { ToolBars } from './overlay/ToolBars';
import { ToolLayers } from './overlay/ToolLayers';
import { useViewBox } from './overlay/useViewBox';
import { nodeOf, registerNode, setStageRoot, stageRoot, toSlide } from './onScreen';
import { StageContext, type StageApi } from './StageContext';
import { editsFlat, TextEditor } from './text/TextEditor';
import { canHoldText, textSession } from './text/session';
import { pressCreate } from './tools/create';
import { pressDraw } from './tools/draw';
import { hoverOutline, pressNodesArea } from './tools/nodes';
import { movePen, pressPen } from './tools/pen';
import { locate } from './tree';
import { fitView } from './view';
import './stage.css';

export function Stage() {
  return <Resources><div className="cv-root"><CanvasMenu><Surface /></CanvasMenu><Readout /><TouchBar /><ToolBars /><LinkDialog /><Announcer /></div></Resources>;
}

/** Pictures for the canvas. Children are passed through, so an edit does not redraw them from here. */
function Resources({ children }: { children: React.ReactNode }) {
  const assets = useEditor(s => s.deck?.assets), holder = useMemo(() => (assets ? ({ assets } as Deck) : null), [assets]);
  return <AssetProvider value={useDeckAssets(holder)}>{children}</AssetProvider>;
}

/** Parts of the editor that lie on the canvas and look after their own presses. */
const isOwn = (node: EventTarget | null) => !!(node as Element | null)?.closest?.('.cv-text, .cv-flat');

/** The focus ring is for people who arrive with the keyboard. */
let tabbedAt = -1e4;
if (typeof window !== 'undefined') window.addEventListener('keydown', e => { if (e.key === 'Tab') tabbedAt = performance.now(); }, true);

function onFocus(e: React.FocusEvent): void {
  if (e.target !== e.currentTarget) return;
  // A closing menu hands the focus back to the canvas, although it has just opened a text.
  if (useEditor.getState().editingId) { textSession()?.view.focus(); return; }
  e.currentTarget.classList.toggle('is-keyed', performance.now() - tabbedAt < 400);
}

function onPressCapture(e: React.PointerEvent): void {
  e.currentTarget.classList.remove('is-keyed');
  if (trackTouch(e.nativeEvent)) { e.preventDefault(); e.stopPropagation(); return; }
  const { space } = useCanvas.getState(), hand = useEditor.getState().tool.id === 'hand';
  if (e.button === 1 || (e.button === 0 && (space || hand))) {
    e.preventDefault(); e.stopPropagation();
    startSession(panSession(e.nativeEvent), e.nativeEvent);
  }
}

function onPress(e: React.PointerEvent): void {
  if (isOwn(e.target)) return;
  const event = e.nativeEvent, { tool } = useEditor.getState();
  if (e.button === 2) { selectForMenu(event); return; }
  if (tool.id === 'motion' || !takePress(event)) return;
  switch (tool.id) {
    case 'text': case 'shape': case 'line': pressCreate(event, tool); break;
    case 'pen': pressPen(event); break;
    case 'draw': pressDraw(event); break;
    case 'nodes': pressNodesArea(event, () => isDouble(event, tool.elementId)); break;
    default: pressCanvas(event);
  }
}

let hovering = 0;
function onHover(e: React.PointerEvent): void {
  if (e.pointerType === 'touch' || inSession() || e.buttons) return;
  const event = e.nativeEvent, own = isOwn(e.target) || !!(e.target as Element).closest('[data-cv]');
  cancelAnimationFrame(hovering);
  hovering = requestAnimationFrame(() => {
    const { tool } = useEditor.getState();
    if (tool.id === 'pen') movePen(event);
    else if (tool.id === 'nodes') hoverOutline(event);
    const hover = tool.id === 'select' && !own ? hoverAt(event) : null;
    if (hover !== useCanvas.getState().hover) useCanvas.setState({ hover });
  });
}
const onLeave = () => { cancelAnimationFrame(hovering); if (useCanvas.getState().hover) useCanvas.setState({ hover: null }); };

function onMenu(e: React.MouseEvent): void {
  // The text editor keeps the browser's own menu, with its spelling and paste entries.
  if (isOwn(e.target)) { e.stopPropagation(); return; }
  const { tool } = useEditor.getState();
  if (tool.id !== 'select' || inSession()) { e.preventDefault(); e.stopPropagation(); if (tool.id === 'pen') cancelSession(); }
}

const CURSORS: Partial<Record<string, string>> = { hand: 'grab', text: 'text', shape: 'crosshair', line: 'crosshair', pen: 'crosshair', draw: 'crosshair', motion: 'crosshair' };

/** ref and the other props come from the context menu, which wraps this element. */
function Surface({ ref, ...rest }: React.ComponentProps<'div'>) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null), forward = useRef(ref);
  forward.current = ref;
  const attach = useRef((node: HTMLDivElement | null) => {
    setRoot(node); setStageRoot(node);
    if (typeof forward.current === 'function') forward.current(node); else if (forward.current) forward.current.current = node;
  });
  useStageSize(root);
  useEffect(() => {
    if (!root) return;
    root.addEventListener('wheel', onWheel, { passive: false });
    const off = watchSafariPinch(root);
    return () => { root.removeEventListener('wheel', onWheel); off(); };
  }, [root]);
  // Before the canvas is gone from the page. A release after that would put the element somewhere else.
  useLayoutEffect(() => () => { cancelSession(); }, []);
  const tool = useEditor(s => s.tool.id), space = useCanvas(s => s.space), over = useCanvas(s => s.hover !== null);
  const cursor = space ? 'grab' : CURSORS[tool] ?? (over ? 'move' : undefined);
  return (
    <div {...rest} ref={attach.current} className="cv-stage" style={{ cursor }} tabIndex={0} role="application" aria-label={t('Slide canvas. Tab moves between elements, arrow keys move them.', 'พื้นที่สไลด์ กด Tab เพื่อเลื่อนไปทีละชิ้น ใช้ปุ่มลูกศรเพื่อขยับ')}
      onFocus={onFocus}
      onPointerDownCapture={onPressCapture} onPointerDown={onPress} onPointerMove={onHover} onPointerLeave={onLeave} onContextMenuCapture={onMenu}
      onMouseDown={e => { if (!isOwn(e.target)) e.preventDefault(); }} onDragOver={onDragOver} onDrop={onDrop}>
      <StageParts />
    </div>
  );
}

/** Follows the size of the canvas and keeps the slide fitted while it is meant to be. */
function useStageSize(root: HTMLElement | null): void {
  useLayoutEffect(() => {
    if (!root) return;
    const read = () => {
      const w = root.clientWidth, h = root.clientHeight, { size } = useCanvas.getState();
      if (!w || !h || (size.w === w && size.h === h)) return;
      useCanvas.setState({ size: { ...size, w, h } });
      if (useEditor.getState().view.fit) fitView();
    };
    read();
    if (useEditor.getState().view.fit) fitView();
    const watch = new ResizeObserver(read);
    watch.observe(root);
    // The zoom menu and other parts set the view directly: asking for fit fits, a new zoom ends it.
    const off = useEditor.subscribe((s, old) => {
      if (s.deck?.id !== old.deck?.id || s.deck?.size !== old.deck?.size) { if (s.view.fit) fitView(); return; }
      if (s.view === old.view) return;
      if (s.view.fit && !old.view.fit) fitView();
      else if (s.view.fit && s.view.zoom !== old.view.zoom && (s.view.x || s.view.y)) useEditor.setState({ view: { ...s.view, fit: false } });
    });
    return () => { watch.disconnect(); off(); };
  }, [root]);
}

const StageParts = memo(function StageParts() {
  const zoom = useEditor(s => s.view.zoom);
  // Overlays only turn positions into slide coordinates while handling events, so panning need not tell them.
  const api = useMemo<StageApi>(() => ({ toSlide, scale: zoom, node: nodeOf }), [zoom]);
  return (
    <StageContext value={api}>
      <World />
      <Table />
      <TextEditor />
      <Overlay />
      <CanvasPreview />
    </StageContext>
  );
});

const place = (o: { x: number; y: number }, zoom: number): CSSProperties => ({ transform: `translate(${o.x}px, ${o.y}px) scale(${zoom})` });

function World() {
  const { o, zoom } = useViewBox();
  return <div className="cv-world" style={place(o, zoom)}><Slide /></div>;
}

/** Redrawn only when the deck changes, not when the view moves. */
const Slide = memo(function Slide() {
  const deck = useEditor(s => s.deck), slide = useEditor(currentSlide), splits = usePreviewSplits();
  // Curved and stretched text stays visible, because it is typed on a panel beside it.
  const hide = useEditor(s => {
    const now = s.editingId ? currentSlide(s) : undefined, el = now && s.editingId ? locate(now, s.editingId)?.el : null;
    return canHoldText(el) && el.text && !editsFlat(el.text) ? s.editingId! : undefined;
  });
  return deck && slide ? <SlideView key={slide.id} slide={slide} deck={deck} mode="edit" hideTextId={hide} splits={splits} elementRef={registerNode} /> : null;
});

/** Dims what hangs over the edge of the slide, and draws the slide's shadow. */
function Table() {
  const { o, zoom, slide, canvas } = useViewBox(), w = slide.w * zoom, h = slide.h * zoom;
  return (
    <>
      <svg className="cv-dim" aria-hidden><path fillRule="evenodd" d={`M0 0H${canvas.w}V${canvas.h}H0ZM${o.x} ${o.y}V${o.y + h}H${o.x + w}V${o.y}Z`} /></svg>
      <div className="cv-edge" style={{ transform: `translate(${o.x}px, ${o.y}px)`, width: w, height: h }} />
    </>
  );
}

function Overlay() {
  const { o, zoom } = useViewBox(), tool = useEditor(s => s.tool.id);
  return (
    <svg className={`cv-overlay is-${tool}`}>
      <GridLayer />
      <HoverLayer />
      <SelectionLayer />
      <g className="cv-motion" transform={`translate(${o.x} ${o.y}) scale(${zoom})`}><MotionPathOverlay /></g>
      <ToolLayers />
      <CropLayer />
      <SmartGuides />
      <MarqueeLayer />
    </svg>
  );
}

/** Size, position or angle beside the pointer. Above the finger on touch, where a hand would cover it. */
function Readout() {
  const it = useCanvas(s => s.readout), touch = useCanvas(s => s.touch);
  if (!it) return null;
  const r = stageRoot()?.getBoundingClientRect() ?? new DOMRect(), x = it.x - r.left, y = it.y - r.top;
  const left = touch ? Math.max(48, Math.min(r.width - 48, x)) : Math.min(r.width - 96, x + 16), top = touch ? Math.max(8, y - 74) : Math.min(r.height - 34, y + 20);
  return <output className={`cv-readout${touch ? ' is-touch' : ''}`} style={{ transform: `translate(${left}px, ${top}px)${touch ? ' translateX(-50%)' : ''}` }}>{it.text}</output>;
}

/** Tells screen readers what is selected. */
function Announcer() {
  const text = useEditor(s => { const els = selectedElements(s); return els.length === 1 ? els[0].name : els.length ? t('{n} elements', '{n} ชิ้น', { n: els.length }) : ''; });
  return <div className="visually-hidden" aria-live="polite">{text && t('{x} selected', 'เลือก {x} แล้ว', { x: text })}</div>;
}
