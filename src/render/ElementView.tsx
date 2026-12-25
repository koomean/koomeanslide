import { memo, useCallback, useContext, type CSSProperties } from 'react';
import type { Id, SlideElement, Theme } from '../model/types';
import { isPrompt, isUnseen } from '../model/placeholder';
import { elementMatrix, matrixCss } from '../model/transform';
import { resolveColor } from '../model/color';
import { ElementArt, surfacePath } from './ElementArt';
import { LiveContext, useSafeId } from './live';
import type { PartBy } from './text/segment';

export type RenderMode = 'edit' | 'play' | 'static';

export interface ElementViewProps {
  el: SlideElement;
  theme: Theme;
  /** wraps the element's text into parts for a split animation */
  split?: PartBy;
  /** leaves the text out while an editor sits on top of it */
  hideText?: boolean;
  /** Called with the .ks-el node on mount and null on unmount, for children of groups as well. Pass a stable function. */
  onRef?: (id: Id, node: HTMLElement | null) => void;
  /** 'edit' shows hidden elements and untouched placeholders faintly; the other modes leave them out. */
  mode?: RenderMode;
  /** Only read by groups, which pass them down to their children. */
  splits?: Map<Id, PartBy>;
  hideTextId?: Id;
}

const HIDDEN_OPACITY = 0.3;
/** Prompt words are not on the slide yet, so they are lighter than words that are. */
const PROMPT_OPACITY = 0.5;

/** The element's rotation, skew and flip as one matrix about its own centre; undefined when there is none. */
export function bodyTransform(el: SlideElement): string | undefined {
  if (!el.rotation && !el.skewX && !el.skewY && !el.flipX && !el.flipY) return undefined;
  return matrixCss(elementMatrix({ ...el, x: 0, y: 0 }));
}

export const hasGlass = (el: SlideElement): boolean => !!el.glass && el.type !== 'line';

function bodyStyle(el: SlideElement, theme: Theme, opacity: number): CSSProperties {
  const filters: string[] = [];
  if (el.blur) filters.push(`blur(${el.blur}px)`);
  // Other elements draw their shadow inside the SVG. A group's shadow has to follow all of its children.
  if (el.type === 'group' && el.shadow) filters.push(`drop-shadow(${el.shadow.dx}px ${el.shadow.dy}px ${Math.max(0, el.shadow.blur) / 2}px ${resolveColor(theme, el.shadow.color)})`);
  return {
    transform: bodyTransform(el),
    // Opacity here would cut the frosted layer off from the slide behind it, so with glass the parts carry it instead.
    opacity: opacity < 1 && !hasGlass(el) ? opacity : undefined,
    filter: filters.join(' ') || undefined,
    mixBlendMode: el.blend && el.blend !== 'normal' ? el.blend : undefined,
  };
}

/** The frosted layer: blurs whatever is behind the element, clipped to its outline. */
function GlassLayer({ el, opacity }: { el: SlideElement; opacity: number }) {
  const surface = surfacePath(el), glass = el.glass;
  if (!surface || !glass) return null;
  const blur = `blur(${Math.max(0, glass.blur)}px) saturate(${Math.max(0, glass.saturation)})`;
  return (
    <div className="ks-glass" style={{
      clipPath: `path(${surface.evenOdd ? 'evenodd, ' : ''}"${surface.d}")`, backdropFilter: blur, WebkitBackdropFilter: blur, opacity: opacity < 1 ? opacity : undefined,
    }} />
  );
}

/**
 * One element as the DOM that engine/apply.ts animates. Memoised on the element object: Immer keeps untouched elements
 * identical, so editing one element does not redraw the others.
 */
export const ElementView = memo(function ElementView({ el, theme, split, hideText, onRef, mode = 'play', splits, hideTextId }: ElementViewProps) {
  const uid = useSafeId(), live = useContext(LiveContext), { id } = el;
  const ref = useCallback((node: HTMLDivElement | null) => onRef?.(id, node), [onRef, id]);
  if (isUnseen(el) && mode !== 'edit') return null;
  const opacity = el.opacity * (el.hidden ? HIDDEN_OPACITY : el.placeholder === 'text' ? PROMPT_OPACITY : 1), glass = hasGlass(el);
  const group = el.type === 'group', drawn = !group || !!el.glass;
  const blend = el.blend && el.blend !== 'normal' ? el.blend : undefined;
  return (
    <div className={`ks-el ks-${el.type}${el.hidden ? ' ks-hidden' : ''}${isPrompt(el) ? ' ks-prompt' : ''}${el.link ? ' ks-link' : ''}`} data-id={id} ref={ref}
      // Blending is repeated here: an animated transform isolates this box, and only its own blend mode then reaches the slide.
      style={{ left: el.x, top: el.y, width: el.w, height: el.h, mixBlendMode: blend }}>
      <div className="ks-anim">
        <div className="ks-body" style={bodyStyle(el, theme, opacity)}>
          {glass && <GlassLayer el={el} opacity={opacity} />}
          {drawn && (
            <svg className="ks-svg" width={Math.max(1, el.w)} height={Math.max(1, el.h)} overflow="visible" role={el.alt ? 'img' : undefined} aria-label={el.alt || undefined}
              style={glass && opacity < 1 ? { opacity } : undefined}>
              <ElementArt el={el} theme={theme} uid={uid} split={split} hideText={hideText} hit={live} />
            </svg>
          )}
          {group && el.children.map(child => (
            <ElementView key={child.id} el={child} theme={theme} onRef={onRef} mode={mode} split={splits?.get(child.id)} hideText={hideTextId === child.id || undefined}
              splits={child.type === 'group' ? splits : undefined} hideTextId={child.type === 'group' ? hideTextId : undefined} />
          ))}
        </div>
      </div>
    </div>
  );
});
