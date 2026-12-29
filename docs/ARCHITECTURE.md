# Architecture and module contracts

`src/model/types.ts` is the document model. Everything reads and writes that shape. This page fixes the public functions of each module, so modules can be built and tested separately. Do not change a signature here without updating every caller.

## Ground rules

- TypeScript strict, ES modules, React 19 function components. No default exports except lazy route components.
- One file does one job. Prefer under 400 lines.
- Text is handled per grapheme cluster (`Intl.Segmenter`), never per code unit. Thai must stay intact.
- Colours in the model go through `resolveColor(theme, color)`.
- Matrices and element geometry come from `model/transform.ts`. Never re-derive the transform order.
- `structuredClone` fails on Immer drafts. Use `current(draft)` first.
- Anything read from a file or the network is untrusted and goes through `model/validate.ts`.
- Visible text goes through `t()` with both English and Thai. Sentence case, plain verbs.
- Tests sit in `tests/`, named `<module>.test.ts`, run with Vitest in Node, or happy-dom where a DOM is needed.

## Modules

```
src/model/      types, factories, colour, transforms, validation
src/engine/     timeline, effects, transitions: pure functions of time
src/render/     shapes, text layout, element and slide components
src/geometry/   path editing maths, boolean operations
src/fonts/      font list, loading, embedding
src/storage/    IndexedDB, assets, .kslide files, templates
src/importers/  pptx, pdf
src/exporters/  jpg, png, pdf
src/share/      client for the share API
src/ui/         buttons, fields, dialogs, colour picker, i18n
src/editor/     canvas, tools, inspector, timeline panel
src/player/     playback, presenter console, shared-link viewer
src/home/       home screen, built-in templates
src/ai/         slides from the answer of any AI assistant: the message for it, the reader, styles, layouts and photos
src/ai/skill/   the source of skills/koo-mean-slide, which teaches assistants the whole app; not part of the app itself
worker/         Cloudflare Worker: share API, session, static assets
```

## engine (pure, no React, no DOM except `apply.ts`)

```ts
// engine/easing.ts
ease(easing: Easing, t: number): number            // t clamped to 0..1; may overshoot
EASING_NAMES: EasingName[]

// engine/presets.ts
interface EffectOption { key: string; kind: 'direction' | 'number' | 'color' | 'choice' | 'toggle'; default: string | number | boolean;
  choices?: string[]; min?: number; max?: number; step?: number; px?: true /* a length on the slide */ }
interface EffectDef { id: string; cls: 'entrance' | 'emphasis' | 'exit'; label: { en: string; th: string };
  icon: string /* lucide icon name */; defaults: Partial<Animation>; options: EffectOption[];
  /** p is eased progress 0..1 (may overshoot). Entrance: 1 = at rest. Exit: 0 = at rest. Emphasis: 0 = at rest. */
  frame(p: number, ctx: EffectCtx): PartialFrame }
interface EffectCtx { options: Animation['options']; box: Rect; slide: { w: number; h: number }; color(c: Color): string;
  index: number; count: number /* text part position when split */ }
EFFECTS: Record<string, EffectDef>;  effectsFor(cls): EffectDef[];  createEffect(cls, effectId, target): Animation
PATH_PRESETS: { id: string; label: { en; th }; nodes: PathNode[]; closed: boolean }[]   // line, arc, turn, circle, loop, zigzag, wave, spiral...

// engine/scale.ts   even scaling for another slide size; the only list of the fields that are measured in px
scaledCopy(el, k): SlideElement;  scaleElement(el, k): void;  scaleAnimation(anim, k): void      // the last two mutate

// engine/frame.ts
interface Frame { visible: boolean; opacity: number; x: number; y: number; scaleX: number; scaleY: number; rotate: number;
  rotateX: number; rotateY: number; skewX: number; skewY: number; blur: number; brightness: number; saturate: number;
  clip?: string /* CSS clip-path in percentages */; draw?: number; fill?: string; stroke?: string; textColor?: string;
  letterSpacing?: number; origin?: Pt; parts?: { by: TextSplit['by']; frames: Frame[] } }
type PartialFrame = Partial<Omit<Frame, 'parts'>>
restFrame(): Frame;  combine(base: Frame, add: PartialFrame): void   // offsets add, factors multiply, clip and colours replace

// engine/timeline.ts
interface TimedAnim { anim: Animation; start: number; end: number; pass: number; infinite: false | 'until-next' | 'until-slide-end' }
  // start includes delay. pass = one cycle, doubled by autoReverse, plus split stagger. end is finite; an infinite one ends after one pass for scheduling.
interface Step { index: number; trigger: 'auto' | 'click'; items: TimedAnim[]; duration: number }
interface ObjectSequence { elementId: Id; steps: Step[] }
interface Timeline { steps: Step[] /* steps[0] is always the automatic one, possibly empty */; sequences: ObjectSequence[]; hidden: Set<Id> }
buildTimeline(slide: Slide, partCount?: (elementId: Id, by: TextSplit['by']) => number): Timeline
/** starts[i] is when step i began, ms on any clock. A missing entry has not begun. */
interface Playhead { now: number; starts: number[]; sequences: Record<Id, { step: number; starts: number[] }> }
evaluate(tl: Timeline, slide: Slide, deck: Pick<Deck, 'size' | 'theme' | 'settings'>, head: Playhead): Map<Id, Frame>  // only animated elements
isStepDone(tl, head, step): boolean
headAt(tl: Timeline, step: number, ms: number): Playhead   // editor scrubbing: earlier steps finished, `step` at ms
finalHead(tl): Playhead

// engine/path.ts
pathLength, pointAt(path: MotionPath, t: number): { x; y; angle }     // arc-length parameterised, cached per path object

// engine/transition.ts
interface SideFrame { frame: PartialFrame; z: number; perspective?: number }
transitionFrame(tr: Transition, p: number, size): { from: SideFrame | null; to: SideFrame; cover?: string /* black overlay opacity colour */ }
matchMorph(from: Slide, to: Slide): { pairs: [SlideElement, SlideElement][]; leaving: SlideElement[]; entering: SlideElement[] }
morphElement(a: SlideElement, b: SlideElement, p: number, theme: Theme): SlideElement   // interpolated element to draw

// engine/apply.ts   writes a Frame onto the DOM made by render/ElementView
applyFrame(node: HTMLElement, el: SlideElement, frame: Frame | undefined): void   // undefined clears back to rest
```

Scheduling rules:

- Animations are read in order. `click` opens a new step. `with` starts at the reference's start, `after` at its scheduled end. Each joins the step (or object sequence) of its reference. A reference that is missing, later in a cycle, or self falls back to the previous animation; with no previous animation it joins the automatic step at 0.
- Play order is the step, then the planned start inside it, then the place in the list. Effects on one element are combined in the order they began, and those a click cut short in play order, so a step ends the same however early the next click comes.
- An element is hidden before its first entrance starts, if that entrance comes before any exit in play order. Between the clicks of the slide and an object's own sequence, the place in the list decides.
- `with`/`after` without `ref` refer to the previous animation in the list.
- `until-next` loops stop at the end of the pass that is running when the next step begins. `until-slide-end` loops never stop.
- With `overlapClicks` false, starting a step puts every finite effect of earlier steps at its end state.
- The latest-started motion path sets the path offset. Everything else combines.

## render

```ts
// render/shapes.ts
SHAPES: { id: string; label: { en; th }; group: 'basic' | 'polygon' | 'star' | 'arrow' | 'bubble' | 'flow' | 'symbol'; aspect?: number;
  adj: { key: string; default: number; min: number; max: number; step: number; label: { en; th } }[] }[]
presetPath(preset: string, w: number, h: number, adj: Record<string, number>): string      // SVG path data, unknown preset -> rect
presetInset(preset, w, h, adj): { t; r; b; l }          // text area inside the shape
geometryPath(geom: Geometry, w: number, h: number): string
linePath(el: LineElement): string;  lineHeads(...)
// render/pathdata.ts
toPathData(subpaths: SubPath[], sx?: number, sy?: number): string
parsePathData(d: string): SubPath[]                      // full SVG grammar, arcs become cubics

// render/text/layout.ts   (pure given a Measurer)
interface GlyphRun { text: string; x: number; width: number; style: ResolvedStyle; cluster: number /* first cluster index */ }
interface Line { y: number /* baseline */; x: number; width: number; ascent: number; descent: number; runs: GlyphRun[]; bullet?: GlyphRun; paragraph: number }
interface TextLayout { lines: Line[]; width: number; height: number; scaleX: number; scaleY: number; fontScale: number; clusters: number }
layoutText(body: TextBody, w: number, h: number, theme: Theme): TextLayout      // cached; invalidated by fontsReady
textHeight(body, w, theme): number                       // for fit 'height'; at least body.minHeight, which the top and bottom handles set
countParts(body, by: 'paragraph' | 'word' | 'letter'): number
// render/text/TextView.tsx  <TextView body w h theme split?: 'paragraph'|'word'|'letter' id />   pure SVG

// render/ElementView.tsx
<ElementView el theme split? hideText? onRef? />
// render/SlideView.tsx
<SlideView slide deck mode="edit"|"play"|"static" hideTextId? splits?: Map<Id, TextSplit['by']> elementRef?: (id: Id, node: HTMLElement | null) => void />
                                                         // 'edit' alone draws hidden elements and untouched placeholders, both faintly
// render/assets.tsx
<AssetProvider value={(id: Id) => string | undefined}>;  useAssetUrl(id): string | undefined
```

Shape preset ids and adjustments (fractions unless noted), fixed so importers, templates and the picker agree:

| Group | Presets |
|---|---|
| basic | `rect`, `roundRect{r 0..0.5}`, `ellipse`, `triangle{apex}`, `rightTriangle`, `diamond`, `parallelogram{slant}`, `trapezoid{inset}`, `plus{thickness}`, `donut{hole}`, `frame{thickness}`, `halfCircle`, `pie{start,end deg}`, `chord{start,end deg}`, `arcBand{start,end deg,thickness}`, `lShape{x,y}`, `diagStripe{x}`, `snipRect{s}`, `roundTop{r}`, `teardrop`, `cube{depth}`, `can{depth}` |
| polygon | `polygon{sides 3..24}` |
| star | `star{points 3..40, inner 0.05..0.95}`, `burst{points,inner}` |
| arrow | `arrowRight{head,shaft}`, `arrowLeft`, `arrowUp`, `arrowDown`, `arrowLeftRight`, `arrowUpDown`, `arrowQuad`, `arrowNotched`, `arrowBent`, `arrowUTurn`, `arrowCurved`, `chevron{point}`, `pentagonArrow{point}` |
| bubble | `bubbleRect{tipX,tipY}`, `bubbleRound{tipX,tipY,r}`, `bubbleEllipse{tipX,tipY}`, `bubbleCloud{tipX,tipY}` |
| flow | `flowTerminator`, `flowDocument`, `flowManualInput`, `flowPredefined`, `flowDelay`, `flowDisplay` |
| symbol | `heart`, `cloud`, `lightning`, `moon{phase}`, `sun{rays}`, `gear{teeth}`, `drop`, `ribbon`, `wave{depth}`, `flag`, `check`, `cross{thickness}`, `smile`, `bracketLeft`, `bracketRight`, `braceLeft`, `braceRight` |

DOM contract, which `engine/apply.ts` relies on:

```html
<div class="ks-slide" style="width:1280px;height:720px">
  <div class="ks-bg">…</div>
  <div class="ks-el" data-id="ID" style="left;top;width;height">            <!-- applyFrame: transform, opacity, visibility, filter -->
    <div class="ks-anim">                                                   <!-- applyFrame: clip-path only -->
      <div class="ks-body" style="transform: rotate/skew/flip; opacity; filter; mix-blend-mode">
        <svg class="ks-svg" overflow="visible">…</svg>                     <!-- shapes, pictures, lines, text -->
        <!-- groups: nested .ks-el children instead of the svg -->
```

- Shape fill is `var(--ks-fill, X)`, stroke `var(--ks-stroke, X)`, text `var(--ks-text, X)`; `applyFrame` sets these on `.ks-el`.
- Outlines that can be drawn carry `class="ks-draw" pathLength="1"`.
- With `split`, each part is `<g class="ks-part" data-i="0">` in reading order, `transform-box: fill-box`.
- Transforms on `.ks-el` act about the box centre in the parent's axes, so a fly-in from the left goes left even when the shape is rotated.
- Content inside `.ks-svg` is pure SVG with inline attributes, so export can place it in one SVG document.

## fonts

```ts
// fonts/index.ts
FONTS: { family: string; category: 'sans' | 'serif' | 'display' | 'hand' | 'mono'; thai: boolean; weights: number[]; italic: boolean }[]
fontStack(family: string, theme: Theme): string          // resolves @heading / @body, quotes, adds a Thai fallback
ensureFonts(deck: Deck): Promise<void>                   // loads every family, weight and style the deck uses, including uploaded fonts; tries failed ones again
onFontsChanged(cb): () => void                           // layout caches listen to this
embedFontCss(deck, slideIndexes?): Promise<string>       // @font-face rules with data URLs, only the subsets that are used
```

All decks and previews on a page share one set of family names. A deck's font that is named like one of ours only adds what ours lacks, a weight or more characters. The interface has a family of its own in `ui/tokens.css`, whose name `safeFamily` can never return.

## geometry

```ts
// geometry/boolean.ts   (Paper.js, loaded on demand)
type BooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude' | 'fragment'
combineElements(op: BooleanOp, elements: SlideElement[], theme: Theme): Promise<SlideElement[]>   // back-to-front input; [] when nothing is left
elementOutline(el): SubPath[]                            // outline in the parent's space
// geometry/edit.ts      node editing helpers
insertNode, deleteNode, moveNode, moveHandle, toggleSmooth, nearestOnPath, freehandToNodes(points: Pt[], tolerance): PathNode[], normalizePath(subpaths): { geom, rect }
```

## storage

```ts
// storage/db.ts
listDecks(kind?: 'deck' | 'template', trashed?: boolean): Promise<DeckMeta[]>   // newest first
loadDeck(id): Promise<Deck | null>;  saveDeck(deck: Deck, opts?: { thumb?: Blob; kind?: 'deck' | 'template' }): Promise<void>
renameDeck, duplicateDeck(id): Promise<Id>, trashDeck, restoreDeck, deleteDeckForever, setShare(id, ShareInfo | undefined)
listVersions(id), restoreVersion(id, versionId)            // a snapshot at most every 10 minutes, newest 20 kept
saveAsTemplate(deck, name): Promise<Id>;  deckFromTemplate(id): Promise<Deck>
setThumb(id, thumb: Blob): Promise<void>                   // only the cover picture, only for a deck that is stored
requestPersistence(): Promise<boolean>
// storage/assets.ts
addImageAsset(file: Blob, name?: string): Promise<AssetMeta>       // hashes, measures, stores; downsizes pictures over 4096 px
addFontAsset(file: File): Promise<AssetMeta>
getAssetBlob(id): Promise<Blob | undefined>;  putAssetBlob(meta, blob)
class AssetUrls { url(id): string | undefined; preload(ids): Promise<void>; dispose() }
// storage/file.ts
packDeck(deck: Deck, getBlob, thumb?): Promise<Blob>               // only assets that are used, without private data
unpackDeck(data: Blob | ArrayBuffer): Promise<{ deck: Deck; blobs: Map<Id, Blob>; leftOut: string[] }>   // validates, checks hashes and sizes; leftOut: pictures too complex to draw
importDeckFile(data, onLeftOut?): Promise<Deck>                     // stores assets and the deck under a new id
// storage/drawing.ts
beginDrawing(id): () => void;  gotStuck(id): boolean                // a mark that stays behind when drawing a deck froze the page
// model/validate.ts
validateDeck(input: unknown): Deck                                  // rebuilds from known fields; throws DeckError with a code
usedAssets(deck): Set<Id>
```

Files come from strangers, so three rules hold for every way in (`.kslide`, pictures, pasted text, pptx, pdf):

- Work is bounded by what costs time, not by bytes. `svgCost.ts` adds up what drawing an SVG picture takes, through `use`, patterns, masks, markers, clip paths and filters, and refuses one that is out of proportion (`AssetError('too-complex')`). `pptx/package.ts` counts tags, and counts a part again each time it is read or used again. Patterns that read such text take linear time.
- Pictures lose place, time, camera and other private data before they are hashed (`metadata.ts`), without being compressed again where the format allows it. The colour profile and the way up stay. `packDeck` does the same for pictures stored earlier.
- Whatever draws a deck nobody asked for, such as the covers on the home screen, wraps it in `beginDrawing` and leaves out decks that `gotStuck`. Then a deck that freezes the page does so once, and can still be deleted.

Slides are stored first and alone. The cover picture is optional and comes later: `drawCover(deck, id?)` in `home/cover.ts` draws it and writes it with `setThumb`, and nobody waits for it, because fonts may be slow or never come. The editor draws it a moment after a save, so that closing the page never starts one. Pass a `thumb` to `saveDeck` only when it is already there. A picture for a file or a link gets a few seconds through `inTime` in `exporters/images.ts`.

Autosave writes `settledDeck()`, the deck without a drag that may still be cancelled. Leaving the editor while another tab has changed the deck keeps the open version as a copy, unless the person chose the other one (`dropChanges`).

## importers and exporters

```ts
importPptx(file: Blob, onProgress?, deps?): Promise<{ deck: Deck; notes: ImportNote[] }>   // stores image assets through addImageAsset
importPdf(file: Blob, mode: 'editable' | 'pictures', onProgress?, deps?): Promise<{ deck; notes }>
                                                     // deps.signal stops either between two pieces of work, with an AbortError
interface ImportNote { slide: number; code: string; detail?: string }               // what was simplified; the UI translates codes
renderSlide(deck, index, { scale, format: 'png' | 'jpeg', quality?, background? }): Promise<Blob>
renderThumb(deck, index, width): Promise<Blob>
inTime(picture: Promise<Blob | undefined>, signal?): Promise<Blob | undefined>       // undefined when it takes too long
exportImages(deck, indexes, opts): Promise<Blob>     // one file, or a zip for several
exportPdf(deck, indexes, opts): Promise<Blob>        // JPEG pages by our own writer (pdf.ts), with the text over them, unseen but searchable (textLayer.ts). Words that something covers are left out (covered.ts)
// player/keySlide.ts
keySlide(deck, slide): Slide                         // the slide at the end of its show, for every still picture
```

## Placeholders

`ElementBase.placeholder` marks a box that a slide layout left to fill in: `text` for prompt words, `picture` for a shape that waits for a picture, `words` for words that can stay as they are ("Thank you"). The helpers are in `model/placeholder.ts`.

- `text` and `picture` are prompts. Only the editor canvas draws them. Shows, stills, exports, covers and the slide list skip them the way they skip hidden elements; pictures of a layout or a template go through `withPrompts` first.
- Opening a marked box selects all of its words. The first change of the words takes the mark away, undoing it or leaving the box empty brings both back, and styling leaves the mark alone.
- A picture added to the slide takes the place of the selected `picture` box, or of the only one there is. It keeps the box's id, so animations and links stay.
- Copies, imported slides and `.kslide` files keep the mark. Decks and templates without it work as before.

## share API (worker)

Every body is JSON unless noted. Errors are `{ error: code }`.

| Request | Who | Result |
|---|---|---|
| `GET /api/me` | anyone | `{ user: null \| { name, picture, canShare } , clientId }` |
| `POST /api/session` `{ idToken }` | anyone | sets the cookie, same body as `/api/me` |
| `DELETE /api/session` | signed in | clears it |
| `GET /api/shares` | canShare | `{ shares: ShareSummary[], usedBytes, limitBytes }` |
| `POST /api/shares?title=&allowCopy=1` body = `.kslide` | canShare | `{ share }` |
| `PUT /api/shares/:id?title=&allowCopy=1` body = `.kslide` | owner | `{ share }`; without `title` or `allowCopy` that one stays as it is |
| `PUT /api/shares/:id/thumb` body = JPEG, max 512 KB | owner | `204` |
| `DELETE /api/shares/:id` | owner | `204`, removes the files |
| `GET /api/public/:id` | anyone | `{ title, allowCopy, updatedAt, size, author }` |
| `GET /api/public/:id/file` | anyone | the `.kslide` bytes |
| `GET /api/public/:id/thumb` | anyone | the JPEG |

Pages: `/`, `/edit/:id`, `/play/:id`, `/console/:id`, `/s/:shareId`.

- The worker answers for everything that is not a file. Page addresses get the app. A missing file under `/assets/` or `/fonts/` is a 404 that nothing may cache, never the app's HTML, or a browser would keep that as the script.
- Watching (`/s` and `/api/public`) has its own, higher limit than signing in and uploading, because a whole class can sit behind one address. Over it, `/s/:shareId` is still a page, with a message and a button to try again.
- A link that does not allow copies has a file without speaker notes and hidden slides, apart from hidden slides that a visible one links to (`share/forViewers.ts`). The setting and the file change together in one `PUT`, so neither is ever ahead of the other.

## Slides from an AI assistant

An assistant writes content and layout names as JSON, never positions, so any of them can do it and the result still looks designed. The way through `src/ai`: `loose.ts` reads JSON with the mistakes chats make (curly quotes, comments, missing commas, cut off in the middle, several parts), `read.ts` turns other names for the same things into one form, `build.ts` moves what a layout cannot hold to a slide of its own, `layouts.ts` with `chart.ts`, `diagram.ts` and `free.ts` draws, `extras.ts` adds looks to what an assistant places itself, `motion.ts` puts its effects, movements and clicks in order, `colors.ts` reads colours, and `styles.ts` holds the ten looks.

- Nothing that was written may get lost. What does not fit is divided, what is unknown is reported as an `Issue`.
- Text sizes come from measuring (`Sheet.fit`), so fonts are loaded before the deck is built. A slide is drawn with letters of 17 px or more, and divided when its words do not fit (`divide` and `cut` in `build.ts`).
- Pictures are SVG drawings, `data:` addresses or words to search for. `photos.ts` looks those words up in Wikimedia Commons, `credits.ts` names the makers on a last slide, and `PhotoPicker.tsx` lets people swap one. Addresses on the web are never loaded. Everything that looks for pictures in groups goes through `allElements` or `partsOf` in `read.ts`, so a picture nobody wants is never searched for.
- Motion paths count from where an element rests, so `motion.ts` keeps track of where each part of `then` leaves it and begins the next one there. Keyframes add to that by themselves.
- Search for photos from a page only. Wikimedia turns requests from scripts away after a few.
- `guide.md` is the contract. A new layout, style or field is added there, in `read.ts` and in `tests/ai.test.ts`, which builds every layout in every style. It stays short, because free assistants read all of it each time. What only large ones need goes into `skill/`.
- `npm run skill` fills `skill/*.md` with the names of effects, shapes and fonts and writes `skills/koo-mean-slide`. `tests/ai-skill.test.ts` fails when that was forgotten, builds every example in it, and tries `finish.py`, the script an assistant checks its file with. `vite.config.ts` packs the folder for the site.
- `icons.json` is made from lucide-react by `npm run icons`.

## Interface modules

State lives in `editor/store.ts`. Every edit goes through `mutate`, `mutateSlide` or `mutateElements`, and commands shared by several places live in `editor/actions.ts`. Whoever changes the deck after waiting for a file, a font or the clipboard awaits `gestureOver()` first, because each step of a drag starts again from the deck as it was before the drag. Controls come from `src/ui`; feature styles are plain CSS files beside the component, with their own class prefix.

Elements that go or are copied never change when anything else plays: not the click, and not the time within it. A recipe that takes elements out or swaps them ends with `pruneAnimations(slide, heirs?)`; copies on a slide get their animations from `withCopies` in `editor/animate/moves.ts`. Do not filter or push `slide.animations` by hand, because "with previous" and "after previous" depend on the neighbours.

Every change also passes through `fitGroups` (`editor/groupFrames.ts`), so the frame of a group fits what it holds after an edit inside it. A group that is resized as a whole keeps the size it was given. What is copied from a group is stored as it looks on the slide (`leaveGroup`) and is brought into the open group when pasted there (`joinGroup`, both in `model/transform.ts`).

```ts
// editor/canvas (prefix cv-)
<Stage />                                    // fills its parent: slide, selection, tools, text editing, context menu. Loads pictures, not deck fonts: keep it inside DeckResources
SHORTCUTS                                     // every key with its label, for the help dialog. F5 and Shift+F5 are listed only; the page handles them
useShortcuts(): void                         // keyboard and clipboard for the whole editor page
insertPictures(files: Blob[], at?: Pt): Promise<Id[]>   // fills a waiting picture box if one is meant, on the slide that was open at the call
// editor/canvas/textCommands.ts   act on the open text selection when there is one, else on whole elements
applyTextStyle(patch: Partial<TextStyle>): void
applyParagraph(patch: Partial<Omit<Paragraph, 'runs'>>): void
setTextFit(fit: TextFit): void   setTextStretch(on: boolean): void   toggleTextStyle(…)   stepTextSize(…)   openText(id, { caret })
useTextFormat(): { style: Partial<TextStyle>; para: Partial<Omit<Paragraph, 'runs'>> } | null   // missing key = mixed values

// editor/animate (prefix an-)
<AnimatePanel />                             // inspector tab: add, list and tune animations, slide transition
<TimelinePanel />                            // bottom panel
<CanvasPreview />                            // no output; plays store.scrub on the canvas nodes. Stage mounts it
<MotionPathOverlay />                        // SVG in slide coordinates. Stage mounts it in its overlay
playPreview(from?: { step: number; ms: number }): void;  stopPreview(): void;  usePreviewSplits()
// Motion paths and keyframe offsets run along the slide's axes, also for elements inside a turned group.

// editor (prefix ed-)
EditorPage (default export, prop id)         // loads the deck and lays everything out
// share/ShareDialog.tsx, exporters/ExportDialog.tsx: <ShareDialog open onClose />, <ExportDialog open onClose />

// home (prefix hm-)
HomePage (default export)
home/templates: BUILTIN_TEMPLATES: { id: string; label: Label; group: Label; build(): Deck }[];  <TemplateGrid onPick(deck: Deck): void />
home/layouts:   SLIDE_LAYOUTS: { id: string; label: Label; build(deck: Pick<Deck, 'theme' | 'size'>): Slide }[]
                // their boxes carry `placeholder`, see below
home/open.ts:   openFile(file: File): Promise<Id | null>     // .kslide, .pptx, .pdf with progress and import notes; returns the new deck id

// ai (prefix ai-)
AiPage (default export)                      // the three steps at /ai
ai/index.ts:  deckFromAnswer(text: string, options?: AiOptions): Promise<AiResult>   // the deck, issues, and the places of photos; throws NoSlides or DeckError. Also reads text .kslide files
ai/prompt.ts: promptFor(wish: Wish): string  // guide.md with the names of layouts, styles, shapes and effects filled in

// player (prefix pl-)
PlayPage, ConsolePage, SharedPage (default exports, prop id)
player/present.ts: present(options: { deckId: Id; slide: number; console: boolean }): void   // call from a click
player/SlidePlayer.tsx: <SlidePlayer deck slide ... ref />    // one deck playing, driven by a controller
player/controller.ts: PlayController                          // holds the deck being shown. Draw controller.deck, never a deck from props:
                                                              // an edited copy arrives through setDeck, which finds the place to go on
player/link.ts: ShowLink                                      // one channel for each deck. A console sends its whole state after every change
                                                              // and answers every command; the audience window sends commands, and 'due' when
                                                              // a slide should move on by itself. Consoles hear each other: a new one asks
                                                              // first ('join') and takes over the state, and Newest settles messages that cross

// shared hooks
render/useDeck.ts: useDeckAssets(deck: Deck | null): (id: Id) => string | undefined;  useDeckFonts(deck: Deck | null): number
```
