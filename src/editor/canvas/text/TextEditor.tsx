/** Typing on the canvas: HTML text laid exactly over the drawn text, or a flat panel for curved and stretched text. */
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { EditorView, type MarkViewConstructor } from '@tiptap/pm/view';
import type { Id, Slide, SlideElement, TextBody, Theme } from '../../../model/types';
import { elementMatrix, matrixCss, multiply } from '../../../model/transform';
import { geometryInset } from '../../../render/shapes';
import { layoutText } from '../../../render/text/layout';
import { useFontsVersion } from '../../../render/live';
import { t } from '../../../ui';
import { pruneAnimations } from '../../actions';
import { currentSlide, editText, mutate, undo, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { stageRect, stageRoot } from '../onScreen';
import { redoAny, undoAny } from '../keyCommands';
import { applyParagraph, stepTextSize, toggleTextStyle } from '../textCommands';
import { boundsOn, elementAt, locate, type Located } from '../tree';
import { originOf, panBy, closeUp } from '../view';
import { effectCss, runCss, type TextLook } from './css';
import { textPlugins } from './plugins';
import { docFrom, isBlank, paragraphsFrom, runMark, type RunStyle } from './schema';
import { canHoldText, collapseHistory, dropHistory, IN_DECK, openText, sessionChanged, setSession, takeOptions, typingKey, writeParagraphs, type HistoryEntry, type Opened } from './session';
import { copyText, insertParagraphs, plainText, readText } from './textClipboard';

type Holder = Extract<SlideElement, { type: 'text' | 'shape' }>;

/** Curved and stretched letters have no matching HTML, so their text is typed on a panel beside them. */
export const editsFlat = (body: TextBody): boolean => body.fit === 'stretch' || !!body.curve;

export function TextEditor() {
  const id = useEditor(s => s.editingId);
  return id ? <OpenText key={id} id={id} /> : null;
}

function OpenText({ id }: { id: Id }) {
  const slide = useEditor(currentSlide), theme = useEditor(s => s.deck?.theme);
  const at = useMemo(() => (slide ? locate(slide, id) : null), [slide, id]), body = at && canHoldText(at.el) ? at.el.text : undefined;
  // Opened from a button elsewhere: a shape without text gets an empty one first.
  useEffect(() => { if (!body && !openText(id)) editText(null); }, [body, id]);
  return at && body && theme ? <Typing at={at as Located & { el: Holder }} body={body} theme={theme} /> : null;
}

const runView = (look: () => TextLook): MarkViewConstructor => mark => {
  const { outer, inner } = runCss(mark.attrs.style as RunStyle, look()), dom = document.createElement('span');
  dom.style.cssText = outer;
  if (!inner) return { dom, contentDOM: dom };
  const contentDOM = document.createElement('span');
  contentDOM.style.cssText = inner;
  dom.append(contentDOM);
  return { dom, contentDOM };
};

function Typing({ at, body, theme }: { at: Located & { el: Holder }; body: TextBody; theme: Theme }) {
  const { el, id } = at, flat = editsFlat(body), host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null);
  const look = useRef<TextLook>({ body, theme });
  look.current = { body, theme, ...(flat ? { flat: 22 } : {}) };
  useFontsVersion();

  useLayoutEffect(() => {
    const options = takeOptions(), was: Opened = { paragraphs: body.paragraphs, placeholder: el.placeholder }, hadText = !isBlank(body.paragraphs), { future } = useEditor.getState();
    const room = at.path.length === 1 && !el.rotation ? Math.max(160, (useEditor.getState().deck?.size.w ?? 1280) - el.x - 16) : undefined;
    const state = EditorState.create({
      doc: docFrom(was.paragraphs),
      plugins: textPlugins(() => look.current, {
        Escape: () => { editText(null); stageRoot()?.focus({ preventScroll: true }); return true; },
        'Mod-z': run(undoAny), 'Mod-y': run(redoAny), 'Mod-Shift-z': run(redoAny),
        'Mod-b': run(() => toggleTextStyle('bold')), 'Mod-i': run(() => toggleTextStyle('italic')), 'Mod-u': run(() => toggleTextStyle('underline')),
        'Mod-Shift-x': run(() => toggleTextStyle('strike')), 'Mod-.': run(() => toggleTextStyle('super')), 'Mod-,': run(() => toggleTextStyle('sub')),
        'Mod-Shift-.': run(() => stepTextSize(1)), 'Mod-Shift-,': run(() => stepTextSize(-1)), 'Mod-Shift->': run(() => stepTextSize(1)), 'Mod-Shift-<': run(() => stepTextSize(-1)),
        'Mod-Shift-l': run(() => applyParagraph({ align: 'left' })), 'Mod-Shift-e': run(() => applyParagraph({ align: 'center' })),
        'Mod-Shift-r': run(() => applyParagraph({ align: 'right' })), 'Mod-Shift-j': run(() => applyParagraph({ align: 'justify' })),
      }),
    });
    const v: EditorView = view.current = new EditorView(host.current!, {
      state, nodeViews: {}, markViews: { run: runView(() => look.current) },
      attributes: { class: 'cv-prose', 'aria-label': t('Text', 'ข้อความ'), 'aria-multiline': 'true', role: 'textbox', spellcheck: 'false', autocorrect: 'off', translate: 'no' },
      dispatchTransaction(tr) {
        const old = v.state, next = old.apply(tr);
        v.updateState(next);
        if (next.doc !== old.doc && !tr.getMeta(IN_DECK)) {
          const paragraphs = paragraphsFrom(next.doc);
          mutate(deck => {
            const s = deck.slides.find(x => x.id === slideId), to = s && locate(s as never, id);
            if (to) writeParagraphs(elementAt(s as never, to.path), paragraphs, look.current.theme, was, room);
          }, { key: typingKey(id) });
        }
        if (next.doc !== old.doc || !next.selection.eq(old.selection) || next.storedMarks !== old.storedMarks) sessionChanged();
      },
      clipboardTextSerializer: slice => plainText(paragraphsFrom(docFrom([]).copy(slice.content))),
      handlePaste(target, e) {
        const data = e.clipboardData, text = data && readText(data);
        if (text) insertParagraphs(target, text.paragraphs, text.own);
        return true;
      },
      handleDOMEvents: { copy: (target, e) => copyText(target, e, false), cut: (target, e) => copyText(target, e, true), dragstart: (_v, e) => { e.preventDefault(); return true; } },
      handleDrop: () => true,
      handleScrollToSelection: target => { requestAnimationFrame(() => { if (!target.isDestroyed) keepCaretVisible(target); }); return true; },
    });
    const slideId = useEditor.getState().slideId;
    setSession({ id, view: v });
    const start = placeCaret(v, options.caret ?? 'all');
    v.dispatch(v.state.tr.setSelection(start).setStoredMarks(v.state.doc.textContent ? null : [runMark(body.paragraphs[0]?.runs[0]?.style ?? {})]).setMeta('addToHistory', false));
    v.focus();
    const back = zoomIn(at, body);
    return () => {
      v.destroy();
      view.current = null;
      setSession(null);
      settle({ id, was, hadText, fresh: !!options.fresh, since: options.since === undefined ? null : options.since, undone: useEditor.getState().future !== future && useEditor.getState().future.length > 0 });
      back?.();
    };
    // The editor is made once for each element (see the key in TextEditor) and reads everything else from refs.
  }, []);

  // A new theme, base style or effect changes how every run looks, so the runs are drawn again.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    view.current?.setProps({ nodeViews: {}, markViews: { run: runView(() => look.current) } });
  }, [theme, body.style, body.effects, flat]);

  const zoom = useEditor(s => s.view.zoom), pan = useEditor(s => `${s.view.x},${s.view.y}`), canvas = useCanvas(s => s.size), size = useEditor(s => s.deck?.size);
  useEffect(() => { if (view.current?.hasFocus()) keepCaretVisible(view.current); }, [canvas]);
  if (!size) return null;
  const [x, y] = pan.split(',').map(Number), o = originOf({ zoom, x, y, fit: false }, canvas, size);

  /** A press beside the lines puts the caret at the nearest letter instead of leaving the text. */
  const onArea = (e: React.PointerEvent) => {
    const v = view.current;
    if (!v || v.dom.contains(e.target as Node)) return;
    e.preventDefault();
    const r = v.dom.getBoundingClientRect(), hit = v.posAtCoords({ left: clamp(e.clientX, r.left + 1, r.right - 1), top: clamp(e.clientY, r.top + 1, r.bottom - 1) });
    if (hit) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(hit.pos))));
    v.focus();
  };

  const inset = el.type === 'shape' ? geometryInset(el.geom, el.w, el.h) : { t: 0, r: 0, b: 0, l: 0 }, [pt, pr, pb, pl] = body.padding;
  const k = body.fit === 'shrink' ? layoutText(body, el.w - inset.l - inset.r, el.h - inset.t - inset.b, theme).fontScale : 1;
  const area: CSSProperties = {
    left: inset.l + pl, top: inset.t + pt, width: Math.max(1, el.w - inset.l - inset.r - pl - pr) / k, height: Math.max(1, el.h - inset.t - inset.b - pt - pb) / k,
    transform: k === 1 ? undefined : `scale(${k})`, justifyContent: body.vAlign === 'middle' ? 'center' : body.vAlign === 'bottom' ? 'flex-end' : 'flex-start', ...effectCss(look.current),
  };
  // One tree for both, so the open editor and its caret stay when the text turns into the other kind.
  return (
    <div className={flat ? 'cv-flat' : 'cv-text'} style={flat ? panelPlace(at, zoom, o, canvas) : { width: el.w, height: el.h, transform: `translate(${o.x}px, ${o.y}px) scale(${zoom}) ${matrixCss(multiply(at.parent, elementMatrix(el)))}` }} onPointerDown={onArea}>
      <div className={flat ? undefined : `cv-text-area${body.wrap ? '' : ' is-nowrap'}`} style={flat ? undefined : area}><div ref={host} className="cv-text-host" /></div>
    </div>
  );
}

const run = (command: () => void) => () => { command(); return true; };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function placeCaret(v: EditorView, caret: { left: number; top: number } | 'end' | 'all'): TextSelection {
  const { doc } = v.state, end = TextSelection.near(doc.resolve(doc.content.size), -1) as TextSelection;
  if (caret === 'end') return end;
  if (caret === 'all') return TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size)) as TextSelection;
  if (!Number.isFinite(caret.left + caret.top)) return end;
  const r = v.dom.getBoundingClientRect(), hit = v.posAtCoords({ left: clamp(caret.left, r.left + 1, r.right - 1), top: clamp(caret.top, r.top + 1, r.bottom - 1) });
  return hit ? TextSelection.near(doc.resolve(hit.pos)) as TextSelection : end;
}

/** Below the element when there is room, above it otherwise. */
function panelPlace(at: Located, zoom: number, o: { x: number; y: number }, canvas: { w: number; h: number }): CSSProperties {
  const b = boundsOn(at), width = Math.min(460, canvas.w - 24), middle = o.x + (b.x + b.w / 2) * zoom, below = o.y + (b.y + b.h) * zoom + 16, above = o.y + b.y * zoom - 16;
  const left = clamp(middle - width / 2, 12, Math.max(12, canvas.w - width - 12));
  return below < canvas.h - 110 || above < 110 ? { left, width, top: Math.min(below, canvas.h - 110) } : { left, width, bottom: canvas.h - above };
}

function keepCaretVisible(v: EditorView): void {
  let c;
  try { c = v.coordsAtPos(v.state.selection.head); } catch { return; }
  const r = stageRect(), edge = 28;
  if (v.dom.closest('.cv-flat')) return;
  const dx = c.left < r.left + edge ? r.left + edge - c.left : c.right > r.right - edge ? r.right - edge - c.right : 0;
  const dy = c.top < r.top + edge ? r.top + edge - c.top : c.bottom > r.bottom - edge ? r.bottom - edge - c.bottom : 0;
  if (dx || dy) panBy(dx, dy);
}

/** On a phone the slide is too small to read while typing. Zooms to the box, and back again afterwards. */
function zoomIn(at: Located, body: TextBody): (() => void) | null {
  const { view } = useEditor.getState();
  if (!useCanvas.getState().touch || editsFlat(body) || body.style.size * view.zoom >= 13) return null;
  const b = boundsOn(at), wide = Math.max(b.w, 220);
  return closeUp({ x: b.x - 12, y: b.y - 40, w: wide + 24, h: b.h + 80 }, Math.min(3, 18 / body.style.size));
}

interface Ending { id: Id; was: Opened; hadText: boolean; fresh: boolean; since: HistoryEntry | null; undone: boolean }

/** After typing: one undo step for all of it, none when nothing changed, and no empty boxes left behind. */
function settle({ id, was, hadText, fresh, since, undone }: Ending): void {
  const { deck, selection } = useEditor.getState(), index = deck?.slides.findIndex(s => locate(s, id)) ?? -1, at = deck && index >= 0 ? locate(deck.slides[index], id) : null;
  const typed = (e: HistoryEntry) => fresh || e.key === typingKey(id);
  if (undone) {
    collapseHistory(since, typed);
    // Undo ended the edit. If it took back the first letters of a new box, it takes the box back as well.
    if (fresh && at && canHoldText(at.el) && isBlank(at.el.text?.paragraphs ?? []) && useEditor.getState().past.at(-1) !== since) queueMicrotask(undo);
    return;
  }
  if (!deck || !at || !canHoldText(at.el) || !at.el.text) { collapseHistory(since, typed); return; }
  const { el } = at, blank = isBlank(at.el.text.paragraphs), bare = el.type === 'text' && el.fill.type === 'none' && !el.stroke && !el.glass;
  if (blank && was.placeholder) {
    // Left empty, a layout's box asks for its words again.
    mutate(d => { const to = elementAt(d.slides[index] as never, at.path); if (canHoldText(to) && to.text) { to.text.paragraphs = was.paragraphs; to.placeholder = was.placeholder; } }, { key: typingKey(id) });
  } else if (blank && el.type === 'text' && (fresh || bare)) {
    if (fresh && dropFresh(id, since)) return;
    mutate(d => {
      const slide = d.slides[index], list = at.path.length > 1 ? (elementAt(slide as never, at.path.slice(0, -1)) as Extract<SlideElement, { type: 'group' }>).children : slide.elements;
      list.splice(at.path.at(-1)!, 1);
      pruneAnimations(slide as Slide);
    }, { key: typingKey(id), select: selection.filter(s => s !== id) });
  } else if (blank && el.type === 'shape' && !hadText) {
    mutate(d => { const to = elementAt(d.slides[index] as never, at.path); if (to.type === 'shape') delete to.text; }, { key: typingKey(id) });
  }
  const now = useEditor.getState().deck, after = now && index >= 0 ? locate(now.slides[index], id) : null;
  const unchanged = after && canHoldText(after.el) && (after.el.text ? JSON.stringify(after.el.text.paragraphs) === JSON.stringify(was.paragraphs) : !hadText);
  if (!(unchanged && dropHistory(since, typed))) collapseHistory(since, typed);
}

/** Takes an empty new box away together with its history, as if it had never been made. */
function dropFresh(id: Id, since: HistoryEntry | null): boolean {
  mutate(d => { for (const s of d.slides) { const i = s.elements.findIndex(e => e.id === id); if (i >= 0) s.elements.splice(i, 1); } },
    { key: typingKey(id), select: useEditor.getState().selection.filter(s => s !== id) });
  return dropHistory(since, () => true);
}

