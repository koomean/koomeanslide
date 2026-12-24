import type { Geometry } from '../model/types';
import { toPathData } from './pathdata';
import { ARROWS } from './shapes/arrows';
import { BASIC } from './shapes/basic';
import { BUBBLES } from './shapes/bubbles';
import { clamp, inset, type Adj, type AdjDef, type Inset, type ShapeDef, type ShapeDetail, type ShapeGroup } from './shapes/build';
import { FLOW } from './shapes/flow';
import { STARS } from './shapes/stars';
import { SYMBOLS } from './shapes/symbols';

export { lineHeads, linePath, lineRoute, type LineHead } from './shapes/lines';
export type { AdjDef, Inset, ShapeDetail, ShapeGroup };

export interface ShapeInfo {
  id: string;
  label: { en: string; th: string };
  group: ShapeGroup;
  /** natural width / height when inserted; missing means any */
  aspect?: number;
  adj: AdjDef[];
}

const ALL: ShapeDef[] = [...BASIC, ...STARS, ...ARROWS, ...BUBBLES, ...FLOW, ...SYMBOLS];
const BY_ID = new Map(ALL.map(s => [s.id, s]));

export const SHAPES: ShapeInfo[] = ALL.map(({ id, label, group, aspect, adj }) => ({ id, label, group, ...(aspect ? { aspect } : {}), adj }));

const find = (preset: string): ShapeDef => BY_ID.get(preset) ?? BASIC[0];
const side = (v: number) => (Number.isFinite(v) ? Math.max(0.01, v) : 0.01);

/** Fills in defaults and keeps every value inside its range, so files with odd values still draw. */
export function shapeAdjust(preset: string, given: Record<string, number>): Adj {
  const out: Adj = {};
  for (const a of find(preset).adj) {
    const v = given[a.key];
    out[a.key] = typeof v === 'number' && Number.isFinite(v) ? clamp(v, a.min, a.max) : a.default;
  }
  return out;
}

export function presetPath(preset: string, w: number, h: number, adj: Record<string, number>): string {
  return find(preset).path(side(w), side(h), shapeAdjust(preset, adj));
}

/** Distance of the text area from each side of the box. */
export function presetInset(preset: string, w: number, h: number, adj: Record<string, number>): Inset {
  return find(preset).inset?.(side(w), side(h), shapeAdjust(preset, adj)) ?? inset(0);
}

/** Shaded faces and inner lines that sit on top of the fill, such as the sides of a cube. */
export function presetDetails(preset: string, w: number, h: number, adj: Record<string, number>): ShapeDetail[] {
  return find(preset).details?.(side(w), side(h), shapeAdjust(preset, adj)) ?? [];
}

export function geometryPath(geom: Geometry, w: number, h: number): string {
  if (geom.kind === 'preset') return presetPath(geom.preset, w, h, geom.adj);
  return toPathData(geom.subpaths, w / (geom.vw || 1), h / (geom.vh || 1));
}

export function geometryInset(geom: Geometry, w: number, h: number): Inset {
  return geom.kind === 'preset' ? presetInset(geom.preset, w, h, geom.adj) : inset(0);
}

export function geometryDetails(geom: Geometry, w: number, h: number): ShapeDetail[] {
  return geom.kind === 'preset' ? presetDetails(geom.preset, w, h, geom.adj) : [];
}
