import { ChevronDown } from 'lucide-react';
import { Menu, t } from '../../../ui';
import { setView, useEditor } from '../../store';

const STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

export function ZoomControl() {
  const percent = useEditor(s => Math.round(s.view.zoom * 100)), fit = useEditor(s => s.view.fit);
  const near = (dir: 1 | -1) => {
    const now = useEditor.getState().view.zoom;
    const next = dir > 0 ? STEPS.find(z => z > now * 1.02) : [...STEPS].reverse().find(z => z < now * 0.98);
    if (next) setView({ zoom: next, fit: false });
  };
  return (
    <Menu align="end" trigger={<button type="button" className="ui-btn ui-btn-ghost ui-btn-m ed-zoom" aria-label={t('Zoom, {n}%', 'ซูม {n}%', { n: percent })}>{percent}%<ChevronDown size={13} aria-hidden /></button>}
      items={[
        { label: t('Fit the slide', 'พอดีหน้าจอ'), checked: fit, onSelect: () => setView({ fit: true }) },
        { type: 'separator' },
        { label: t('Zoom in', 'ขยาย'), onSelect: () => near(1) },
        { label: t('Zoom out', 'ย่อ'), onSelect: () => near(-1) },
        { type: 'separator' },
        ...STEPS.slice(1).map(z => ({ label: `${z * 100}%`, checked: !fit && percent === z * 100, onSelect: () => setView({ zoom: z, fit: false }) })),
      ]} />
  );
}
