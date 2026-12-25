import type { CSSProperties, ReactNode } from 'react';
import type { Deck } from '../model/types';
import './mount.css';

/** Width of the window as a share of the card. Tall formats are held by the height instead, like a slide turned on its side. */
function windowWidth({ w, h }: Deck['size']): number {
  return Math.min(0.88, (0.58 * w) / h);
}

/**
 * A 35 mm slide mount lying on the light table: the picture in its window, a stamp above it and the title written on the
 * lower lip. The app shows every presentation this way.
 */
export function Mount({ size, stamp, stampEnd, title, children, className }: {
  size: Deck['size']; stamp?: ReactNode; stampEnd?: ReactNode; title: ReactNode; children?: ReactNode; className?: string;
}) {
  const style = { '--window': `${windowWidth(size) * 100}%`, '--format': `${size.w} / ${size.h}` } as CSSProperties;
  return (
    <div className={`hm-mount ui-motion${className ? ` ${className}` : ''}`} style={style}>
      <div className="hm-mount-top"><span>{stamp}</span><span>{stampEnd}</span></div>
      <div className="hm-mount-film"><div className="hm-mount-window">{children}</div></div>
      <div className="hm-mount-lip">{title}</div>
    </div>
  );
}
