/**
 * The deck document model. This file is the contract every module builds against.
 *
 * Units: slide pixels. A 16:9 slide is 1280 x 720, which equals PowerPoint's 13.333 x 7.5 in at 96 dpi.
 * Font sizes are stored in slide pixels; the UI shows points (px * 0.75).
 * Angles are degrees, clockwise. Times are milliseconds.
 */

export type Id = string;

/**
 * '#rrggbb', '#rrggbbaa', 'transparent', or a theme reference such as '@accent1'.
 * Resolve with resolveColor(theme, color) from model/color.ts before drawing.
 */
export type Color = string;

export type ThemeColorKey =
  | 'bg' | 'text' | 'bg2' | 'text2'
  | 'accent1' | 'accent2' | 'accent3' | 'accent4' | 'accent5' | 'accent6';

export interface Theme {
  name: string;
  colors: Record<ThemeColorKey, string>;
  fonts: { heading: string; body: string };
}

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/* ------------------------------------------------------------------ paint */

export interface GradientStop { at: number; color: Color }

export type Paint =
  | { type: 'none' }
  | { type: 'solid'; color: Color }
  /** angle 0 runs left to right, 90 runs top to bottom */
  | { type: 'linear'; angle: number; stops: GradientStop[] }
  /** cx, cy, r are fractions of the box */
  | { type: 'radial'; cx: number; cy: number; r: number; stops: GradientStop[] }
  | { type: 'image'; assetId: Id; fit: 'cover' | 'contain' | 'stretch' | 'tile'; opacity: number };

export type DashStyle = 'solid' | 'dash' | 'dot' | 'dashdot' | 'longdash';

export interface Stroke {
  paint: Paint;
  width: number;
  dash: DashStyle;
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
}

/* --------------------------------------------------------------- geometry */

/** Handles are absolute points in the same space as x, y. A missing handle means a straight side. */
export interface PathNode {
  x: number; y: number;
  hin?: Pt;
  hout?: Pt;
  /** smooth keeps both handles in line while editing */
  smooth?: boolean;
}
export interface SubPath { closed: boolean; nodes: PathNode[] }

export type Geometry =
  /** See render/shapes.ts for the preset list and the meaning of each adjustment. */
  | { kind: 'preset'; preset: string; adj: Record<string, number> }
  /** Nodes live in a vw x vh box that is scaled to the element's w x h. */
  | { kind: 'path'; vw: number; vh: number; subpaths: SubPath[]; evenOdd?: boolean };

/* ------------------------------------------------------------------- text */

export interface TextStyle {
  font: string;            // family name, or '@heading' / '@body' for theme fonts
  size: number;            // slide px
  weight: number;          // 100..900
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: Color;
  /** em units, for example 0.05 */
  letterSpacing: number;
  baseline: 'normal' | 'super' | 'sub';
  highlight?: Color;
}

/** A run overrides only the style fields that differ from TextBody.style. Text never contains '\n'; '\v' is a soft line break. */
export interface Run { text: string; style?: Partial<TextStyle> }

export type Bullet =
  | { type: 'none' }
  | { type: 'char'; char: string }
  | { type: 'number'; format: '1.' | '1)' | 'a.' | 'A.' | 'i.' | 'I.' };

export interface Paragraph {
  runs: Run[];
  align: 'left' | 'center' | 'right' | 'justify';
  /** multiple of font size, for example 1.3 */
  lineHeight: number;
  spaceBefore: number;
  spaceAfter: number;
  level: number;           // 0..8
  bullet: Bullet;
}

export interface TextEffects {
  /** gradient or image fill painted over the glyphs; overrides run colours */
  fill?: Paint;
  outline?: { color: Color; width: number; hollow: boolean };
  shadow?: { dx: number; dy: number; blur: number; color: Color };
  neon?: { color: Color; intensity: number };              // intensity 0..1
  glass?: { tint: Color; opacity: number; shine: number }; // 0..1
  echo?: { dx: number; dy: number; count: number; color: Color };
  extrude?: { depth: number; angle: number; color: Color };
  glitch?: { offset: number; colorA: Color; colorB: Color };
  background?: { color: Color; padding: number; radius: number };
}

export type TextCurve =
  /** amount -100..100: negative bends down (smile), positive bends up (arch), +-100 is a full circle */
  | { type: 'arc'; amount: number }
  | { type: 'wave'; amplitude: number; cycles: number }    // amplitude in em
  | { type: 'rise'; angle: number };                        // straight baseline, sheared

export interface TextBody {
  paragraphs: Paragraph[];
  style: TextStyle;
  vAlign: 'top' | 'middle' | 'bottom';
  /** top, right, bottom, left */
  padding: [number, number, number, number];
  wrap: boolean;
  /**
   * none: text may overflow. height: the box height follows the text.
   * shrink: font scales down to fit. stretch: glyphs are scaled freely in x and y to fill the box.
   */
  fit: 'none' | 'height' | 'shrink' | 'stretch';
  /** with fit height: the box is at least this tall, padding included. Set by pulling its top or bottom handle. */
  minHeight?: number;
  effects: TextEffects;
  curve?: TextCurve;
}

/* --------------------------------------------------------------- elements */

export interface Shadow { dx: number; dy: number; blur: number; spread: number; color: Color }
/** Frosted panel behind the element: blurs what is underneath. */
export interface Glass { blur: number; tint: Color; saturation: number; edge: number }

export interface ElementBase {
  id: Id;
  name: string;
  /** Top-left of the unrotated box, relative to the slide, or to the parent group's box. */
  x: number; y: number; w: number; h: number;
  rotation: number;
  skewX: number; skewY: number;
  flipX: boolean; flipY: boolean;
  opacity: number;         // 0..1
  locked: boolean;
  hidden: boolean;
  shadow?: Shadow;
  glass?: Glass;
  blur?: number;
  blend?: 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'soft-light';
  link?: { type: 'url'; url: string } | { type: 'slide'; slideId: Id } | { type: 'action'; action: 'next' | 'prev' | 'first' | 'last' };
  alt?: string;
  /** Elements with the same key on neighbouring slides are matched by the morph transition. */
  morphKey: string;
  /**
   * What a slide layout left to fill in. The first change of the words, or a picture, takes the mark away.
   * text: prompt words. picture: a box waiting for a picture. The audience sees neither, see isPrompt in placeholder.ts.
   * words: ready to use as they are, such as "Thank you", so the audience does see them. Typing replaces them.
   */
  placeholder?: 'text' | 'picture' | 'words';
}

export interface TextElement extends ElementBase { type: 'text'; text: TextBody; fill: Paint; stroke?: Stroke; radius?: number }
export interface ShapeElement extends ElementBase { type: 'shape'; geom: Geometry; fill: Paint; stroke?: Stroke; text?: TextBody }

export interface ImageFilters { brightness: number; contrast: number; saturation: number; hue: number; blur: number; grayscale: number; sepia: number }
export interface ImageElement extends ElementBase {
  type: 'image';
  assetId: Id;
  /** Part of the picture shown in the box, as fractions of the picture. {0,0,1,1} shows all of it. */
  crop: Rect;
  mask: Geometry;
  filters: ImageFilters;
  stroke?: Stroke;
}

export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'circle' | 'diamond' | 'bar';
/**
 * Points are relative to x, y. w, h are the bounds of the points.
 * straight uses a, b. curve is a cubic a, c1, c2, b. elbow routes at right angles between a and b.
 */
export interface LineElement extends ElementBase {
  type: 'line';
  kind: 'straight' | 'curve' | 'elbow';
  a: Pt; b: Pt; c1?: Pt; c2?: Pt;
  stroke: Stroke;
  startHead: ArrowHead; endHead: ArrowHead;
}

/** Children use coordinates relative to the group's top-left, at the group's current size. */
export interface GroupElement extends ElementBase { type: 'group'; children: SlideElement[] }

export type SlideElement = TextElement | ShapeElement | ImageElement | LineElement | GroupElement;
export type ElementType = SlideElement['type'];

/* -------------------------------------------------------------- animation */

/** ref omitted means the previous animation in the list. */
export type AnimStart =
  | { on: 'click' }
  | { on: 'with'; ref?: Id }
  | { on: 'after'; ref?: Id }
  /** starts a separate sequence each time that element is clicked */
  | { on: 'object'; elementId: Id };

export type EasingName =
  | 'linear' | 'ease' | 'easeIn' | 'easeOut' | 'easeInOut'
  | 'quadIn' | 'quadOut' | 'quadInOut' | 'cubicIn' | 'cubicOut' | 'cubicInOut'
  | 'expoIn' | 'expoOut' | 'expoInOut' | 'sineIn' | 'sineOut' | 'sineInOut'
  | 'backIn' | 'backOut' | 'backInOut' | 'elasticIn' | 'elasticOut' | 'elasticInOut'
  | 'bounceIn' | 'bounceOut' | 'bounceInOut';
export type Easing =
  | EasingName
  | { type: 'bezier'; p: [number, number, number, number] }
  | { type: 'steps'; count: number }
  | { type: 'spring'; bounce: number }; // 0..1

export type Repeat = { mode: 'count'; count: number } | { mode: 'until-next' } | { mode: 'until-slide-end' };

/** Offsets in slide px from the element's own resting centre. The first node is usually 0,0. */
export interface MotionPath { nodes: PathNode[]; closed: boolean; orient: boolean }

/**
 * x, y: px offset. scale, scaleX, scaleY: factor. rotate, rotateX, rotateY, skewX, skewY: degrees.
 * opacity: factor 0..1. blur: px. brightness, saturate: factor. fill, stroke, textColor: Color.
 * draw: 0..1 part of the outline drawn. letterSpacing: em added.
 */
export type AnimProp =
  | 'x' | 'y' | 'scale' | 'scaleX' | 'scaleY' | 'rotate' | 'rotateX' | 'rotateY' | 'skewX' | 'skewY'
  | 'opacity' | 'blur' | 'brightness' | 'saturate' | 'fill' | 'stroke' | 'textColor' | 'draw' | 'letterSpacing';

/** at is 0..1 of the duration. easing shapes the segment that ends at this key. */
export interface Keyframe { at: number; value: number | string; easing?: Easing }
export interface Track { prop: AnimProp; keys: Keyframe[] }

export interface TextSplit {
  by: 'paragraph' | 'word' | 'letter';
  /** delay between neighbouring parts, ms */
  stagger: number;
  order: 'forward' | 'backward' | 'center' | 'random';
}

export type AnimClass = 'entrance' | 'emphasis' | 'exit' | 'path' | 'keyframes';

export interface Animation {
  id: Id;
  target: Id;
  cls: AnimClass;
  /** Preset id from engine/presets.ts. 'path' and 'keyframes' use the ids 'path' and 'keyframes'. */
  effect: string;
  /** Preset options, for example { direction: 'left', amount: 1.2, color: '@accent1' } */
  options: Record<string, string | number | boolean>;
  start: AnimStart;
  delay: number;
  duration: number;        // one pass, ms
  easing: Easing;
  repeat: Repeat;
  autoReverse: boolean;
  /** what stays after the last pass: hold keeps the end state, reset returns to normal, hide removes the element */
  after: 'hold' | 'reset' | 'hide';
  /** transform origin as fractions of the box; default centre */
  origin?: Pt;
  split?: TextSplit;
  path?: MotionPath;
  tracks?: Track[];
}

export type TransitionType =
  | 'none' | 'fade' | 'dissolve' | 'push' | 'cover' | 'uncover' | 'wipe' | 'split' | 'iris' | 'clock'
  | 'blinds' | 'zoom' | 'flip' | 'cube' | 'swing' | 'blur' | 'fadeBlack' | 'morph';
export interface Transition {
  type: TransitionType;
  duration: number;
  direction: 'left' | 'right' | 'up' | 'down' | 'in' | 'out';
  easing: Easing;
  /** ms after the slide's automatic animations end; null waits for a click */
  autoAdvance: number | null;
}

/* ------------------------------------------------------------------- deck */

export interface Slide {
  id: Id;
  name: string;
  background: Paint;
  elements: SlideElement[];   // back to front
  animations: Animation[];    // in play order
  transition: Transition;     // played when this slide appears
  notes: string;
  hidden: boolean;            // skipped when presenting
}

export interface AssetMeta {
  id: Id;                     // sha-256 of the bytes, hex
  kind: 'image' | 'font';
  mime: string;
  name: string;
  size: number;
  w?: number; h?: number;     // images
  family?: string; weight?: number; italic?: boolean; // fonts
}

export interface Guide { axis: 'x' | 'y'; at: number }

export interface DeckSettings {
  loop: boolean;
  /** true: a click starts the next step while earlier effects keep playing. false: earlier effects jump to their end. */
  overlapClicks: boolean;
  showSlideNumbers: boolean;
  guides: Guide[];
  grid: number;               // 0 turns the grid off
}

export interface Deck {
  format: 'kslide';
  version: 1;
  id: Id;
  title: string;
  createdAt: number;
  updatedAt: number;
  size: { w: number; h: number };
  theme: Theme;
  slides: Slide[];
  assets: Record<Id, AssetMeta>;
  settings: DeckSettings;
}

export interface DeckMeta {
  id: Id;
  title: string;
  createdAt: number;
  updatedAt: number;
  slideCount: number;
  size: { w: number; h: number };
  kind: 'deck' | 'template';
  thumb?: Blob;
  trashedAt?: number;
  share?: ShareInfo;
}

export interface ShareInfo {
  id: string;
  url: string;
  allowCopy: boolean;
  createdAt: number;
  updatedAt: number;
  /** deck.updatedAt at the time of the last upload */
  deckUpdatedAt: number;
}
