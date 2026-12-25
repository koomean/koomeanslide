import type { AssetMeta, Id, Paint, Theme } from '../../model/types';
import type { ImportNoteCode, NoteLog } from '../types';
import type { ColorReader } from './color';
import type { Package } from './package';
import type { ThemeData } from './theme';
import type { TextProps } from './textStyle';

/** Shared by every slide of one import. */
export interface Job {
  pkg: Package;
  log: NoteLog;
  /** slide px per EMU */
  scale: number;
  size: { w: number; h: number };
  theme: Theme;
  assets: Record<Id, AssetMeta>;
  /** Stores a picture part once, whatever number of slides use it. null means it cannot be shown. */
  picture(part: string, slide: number): Promise<AssetMeta | null>;
  /** slide part path to slide id */
  slideIds: Map<string, Id>;
  /** Text defaults of the whole presentation, by level. */
  defaults: TextProps[];
  /** table style id to its definition in tableStyles.xml */
  tableStyles: Map<string, Element>;
  morphKey(raw: string): Id;
  /** Awaited between pieces of work, see stepper */
  step(): Promise<void>;
}

/** What is needed to read the shapes of one part: a slide, layout, master or SmartArt drawing. */
export interface Ctx {
  job: Job;
  /** 1-based */
  slide: number;
  /** part whose relationships the ids in the XML refer to */
  part: string;
  theme: ThemeData;
  colors: ColorReader;
  layout?: Element;
  master?: Element;
  /** p:txStyles of the master */
  textStyles?: Element;
  /** 'slide' content is editable; the rest is locked decoration */
  origin: 'slide' | 'layout' | 'master';
  /** elements left before the slide is full */
  budget: { left: number };
  /** PowerPoint shape id to the element made from it, for animations and triggers */
  ids: Map<string, Id>;
  /** background of the slide, for shapes that let it show through */
  background?: Paint;
  /** fill of the enclosing group, for shapes that ask for it */
  groupFill?: Element;
  /** inside the drawing of a SmartArt */
  inDiagram?: boolean;
}

export const px = (ctx: Ctx, emu: number): number => emu * ctx.job.scale;
/** Hundredths of a point, as used for text, to slide px. */
export const ptPx = (ctx: Ctx, hundredths: number): number => hundredths * 127 * ctx.job.scale;
export const note = (ctx: Ctx, code: ImportNoteCode, detail?: string): void => ctx.job.log.add(ctx.slide, code, detail);
