import type { ImageElement, LineElement, Pt, ShapeElement, SlideElement, SubPath, TextElement } from '../model/types';
import { apply, decompose, elementMatrix, IDENTITY, multiply, type Mat } from '../model/transform';
import { linePath } from '../render/shapes';
import { parsePathData } from '../render/pathdata';
import { mapSubpaths } from './cubic';
import { toPathGeometry } from './edit';

export type LeafElement = TextElement | ShapeElement | ImageElement | LineElement;

/** Handle length of a quarter circle with radius 1. */
const K = 0.5522847498;

export function roundRectPath(w: number, h: number, radius: number): SubPath {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r < 0.01) return { closed: true, nodes: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] };
  const k = r * (1 - K);
  return {
    closed: true,
    nodes: [
      { x: r, y: 0, hin: { x: k, y: 0 } }, { x: w - r, y: 0, hout: { x: w - k, y: 0 } },
      { x: w, y: r, hin: { x: w, y: k } }, { x: w, y: h - r, hout: { x: w, y: h - k } },
      { x: w - r, y: h, hin: { x: w - k, y: h } }, { x: r, y: h, hout: { x: k, y: h } },
      { x: 0, y: h - r, hin: { x: 0, y: h - k } }, { x: 0, y: r, hout: { x: 0, y: k } },
    ],
  };
}

export function ellipsePath(cx: number, cy: number, rx: number, ry: number): SubPath {
  const kx = rx * K, ky = ry * K;
  return {
    closed: true,
    nodes: [
      { x: cx, y: cy - ry, hin: { x: cx - kx, y: cy - ry }, hout: { x: cx + kx, y: cy - ry }, smooth: true },
      { x: cx + rx, y: cy, hin: { x: cx + rx, y: cy - ky }, hout: { x: cx + rx, y: cy + ky }, smooth: true },
      { x: cx, y: cy + ry, hin: { x: cx + kx, y: cy + ry }, hout: { x: cx - kx, y: cy + ry }, smooth: true },
      { x: cx - rx, y: cy, hin: { x: cx - rx, y: cy + ky }, hout: { x: cx - rx, y: cy - ky }, smooth: true },
    ],
  };
}

/** Outline in the element's own box, and whether overlapping parts cut holes. */
export function localOutline(el: LeafElement): { subpaths: SubPath[]; evenOdd: boolean } {
  if (el.type === 'text') return { subpaths: [roundRectPath(el.w, el.h, el.radius ?? 0)], evenOdd: false };
  if (el.type === 'line') return { subpaths: parsePathData(linePath(el)), evenOdd: false };
  const geom = toPathGeometry(el.type === 'image' ? el.mask : el.geom, el.w, el.h);
  return { subpaths: geom.subpaths, evenOdd: !!geom.evenOdd };
}

export interface Leaf { el: LeafElement; matrix: Mat }

/**
 * Lists the drawable elements inside `el`. Children of groups come back as if they sat directly in the
 * group's parent: their box, opacity and matrix take in every group above them.
 */
export function flattenElement(el: SlideElement, parent: Mat = IDENTITY, opacity = 1): Leaf[] {
  const own = multiply(parent, elementMatrix(el));
  if (el.type === 'group') return el.children.filter(c => !c.hidden).flatMap(c => flattenElement(c, own, opacity * el.opacity));
  if (parent === IDENTITY) return [{ el, matrix: own }];
  const box = decompose(own, el.w, el.h);
  const kx = el.w ? box.w / el.w : 1, ky = el.h ? box.h / el.h : 1;
  const flat = { ...el, ...box, opacity: el.opacity * opacity } as LeafElement;
  if (flat.type === 'line') {
    const scale = (p: Pt): Pt => ({ x: p.x * kx, y: p.y * ky });
    flat.a = scale(flat.a); flat.b = scale(flat.b);
    if (flat.c1) flat.c1 = scale(flat.c1);
    if (flat.c2) flat.c2 = scale(flat.c2);
  }
  return [{ el: flat, matrix: elementMatrix(flat) }];
}

/** Outline of an element in its parent's space. A group gives the outlines of everything in it. */
export function elementOutline(el: SlideElement): SubPath[] {
  return flattenElement(el).flatMap(leaf => mapSubpaths(localOutline(leaf.el).subpaths, p => apply(leaf.matrix, p)));
}
